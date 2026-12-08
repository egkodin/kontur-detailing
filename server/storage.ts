import { S3Client, HeadBucketCommand, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import sharp from "sharp";
import { z } from "zod";
import { maxPhotoBytes } from "../shared/catalog.ts";
import type { Config } from "./config.ts";
import type { Database } from "./database.ts";
import { RequestError } from "./security.ts";

const photoLimit = maxPhotoBytes;
export const photoSchema = z.string().max(Math.ceil(photoLimit / 3) * 4).regex(/^[A-Za-z0-9+/]+={0,2}$/);

export async function sanitizePhoto(encoded: string) {
  const input = Buffer.from(encoded, "base64");
  if (input.length > photoLimit || input.toString("base64") !== encoded) throw new RequestError(422, "Фотография превышает 5 МБ или повреждена");
  const jpeg = input[0] === 255 && input[1] === 216;
  const png = input.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const webp = input.toString("ascii", 0, 4) === "RIFF" && input.toString("ascii", 8, 12) === "WEBP";
  if (!jpeg && !png && !webp) throw new RequestError(422, "Выберите фотографии JPEG, PNG или WebP");
  try {
    const image = sharp(input, { limitInputPixels: 25_000_000, failOn: "error" });
    const metadata = await image.metadata();
    if ((metadata.pages ?? 1) > 1) throw new Error("animated");
    return await image.rotate().resize({ width: 2000, height: 2000, withoutEnlargement: true }).flatten({ background: "#ffffff" }).jpeg({ quality: 85 }).toBuffer();
  } catch {
    throw new RequestError(422, "Не удалось прочитать фотографию. Проверьте формат и размер изображения");
  }
}

export const fileKey = (studio: string, application: string, photo: string) => `requests/${studio}/${application}/${photo}.jpg`;

export type Storage = {
  ready(): Promise<unknown>;
  put(key: string, bytes: Buffer): Promise<unknown>;
  get(key: string): Promise<Uint8Array | undefined>;
  remove(key: string): Promise<unknown>;
  close(): void;
};

function localStorage(directory: string): Storage {
  const root = resolve(directory);
  const path = (key: string) => {
    const target = resolve(root, key);
    if (!target.startsWith(root + sep)) throw new Error("Некорректный ключ фотографии");
    return target;
  };
  return {
    ready: () => mkdir(root, { recursive: true, mode: 0o700 }),
    async put(key, bytes) {
      const target = path(key);
      await mkdir(dirname(target), { recursive: true, mode: 0o700 });
      await writeFile(target + ".tmp", bytes, { mode: 0o600 });
      await rename(target + ".tmp", target);
    },
    async get(key) {
      try { return await readFile(path(key)); }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
    },
    async remove(key) {
      const target = path(key);
      await rm(target, { force: true });
      await rm(target + ".tmp", { force: true });
    },
    close() {},
  };
}

export function storage(config: Config, db: Database): Storage {
  if (config.PHOTO_STORAGE === "postgres") return {
    ready: () => db.pool.query("SELECT 1 FROM application_photos LIMIT 1"),
    put: (key, jpeg) => db.pool.query("INSERT INTO application_photos VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET jpeg = EXCLUDED.jpeg", [key, jpeg]),
    async get(key) {
      const { rows } = await db.pool.query<{ jpeg: Buffer }>("SELECT jpeg FROM application_photos WHERE key = $1", [key]);
      return rows[0]?.jpeg;
    },
    remove: (key) => db.pool.query("DELETE FROM application_photos WHERE key = $1", [key]),
    close() {},
  };
  if (config.PHOTO_DIRECTORY) return localStorage(config.PHOTO_DIRECTORY);
  const client = new S3Client({
    endpoint: config.S3_ENDPOINT, region: config.S3_REGION, forcePathStyle: true, maxAttempts: 2,
    credentials: { accessKeyId: config.S3_ACCESS_KEY!, secretAccessKey: config.S3_SECRET_KEY! },
    requestChecksumCalculation: "WHEN_REQUIRED", responseChecksumValidation: "WHEN_REQUIRED",
  });
  const Bucket = config.S3_BUCKET;
  return {
    ready: () => client.send(new HeadBucketCommand({ Bucket }), { abortSignal: AbortSignal.timeout(6000) }),
    put: (Key: string, Body: Buffer) => client.send(new PutObjectCommand({ Bucket, Key, Body, ContentType: "image/jpeg" }), { abortSignal: AbortSignal.timeout(12000) }),
    async get(Key: string) {
      const file = await client.send(new GetObjectCommand({ Bucket, Key }), { abortSignal: AbortSignal.timeout(10000) });
      return file.Body?.transformToByteArray();
    },
    remove: (Key: string) => client.send(new DeleteObjectCommand({ Bucket, Key }), { abortSignal: AbortSignal.timeout(10000) }),
    close: () => client.destroy(),
  };
}
