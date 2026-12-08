import { z } from "zod";

export function readConfig(env = process.env) {
  const schema = z.object({
    DATABASE_URL: z.string().min(1),
    APP_ORIGIN: z.url(),
    DEV_ORIGIN: z.url().optional(),
    DEFAULT_STUDIO: z.string().regex(/^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/).optional(),
    APP_KEY: z.string().regex(/^[0-9a-f]{64}$/i),
    NODE_ENV: z.enum(["production", "development", "test"]).default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(8080),
    HOST: z.string().default("127.0.0.1"),
    PHOTO_STORAGE: z.literal("postgres").optional(),
    PHOTO_DIRECTORY: z.string().min(1).optional(),
    S3_ENDPOINT: z.url().optional(),
    S3_REGION: z.string().default("ru-central-1"),
    S3_BUCKET: z.string().min(3).optional(),
    S3_ACCESS_KEY: z.string().min(1).optional(),
    S3_SECRET_KEY: z.string().min(1).optional(),
    BOOTSTRAP_ADMIN_EMAIL: z.email().optional(),
    BOOTSTRAP_ADMIN_PASSWORD: z.string().min(14).max(128).optional(),
    DEMO_OWNER_EMAIL: z.email().optional(),
    DEMO_OWNER_PASSWORD: z.string().min(14).max(128).optional(),
    ENABLE_DEMO: z.enum(["0", "1"]).default("0"),
  });
  const result = schema.safeParse({ ...env, DATABASE_URL: env.DATABASE_URL || env.LAYERO_DATABASE_URL });
  if (!result.success) throw new Error("Проверьте переменные: " + result.error.issues.map((x) => x.path.join(".")).join(", "));
  const config = result.data;
  if (!config.PHOTO_STORAGE && (!config.PHOTO_DIRECTORY || config.NODE_ENV === "production") &&
      !(config.S3_ENDPOINT && config.S3_BUCKET && config.S3_ACCESS_KEY && config.S3_SECRET_KEY)) {
    throw new Error("Укажите S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY и S3_SECRET_KEY");
  }
  if (config.NODE_ENV === "production" && config.PHOTO_DIRECTORY) throw new Error("PHOTO_DIRECTORY доступен только локально");
  if (config.APP_ORIGIN !== new URL(config.APP_ORIGIN).origin) throw new Error("APP_ORIGIN должен содержать только схему, домен и порт");
  if (config.NODE_ENV === "production" && (!config.APP_ORIGIN.startsWith("https://") || config.DEV_ORIGIN)) {
    throw new Error("Для production требуется HTTPS APP_ORIGIN, без DEV_ORIGIN");
  }
  if (config.NODE_ENV === "production" && config.ENABLE_DEMO === "1" && !config.DEMO_OWNER_EMAIL) {
    throw new Error("Для публичного демо укажите DEMO_OWNER_EMAIL и DEMO_OWNER_PASSWORD");
  }
  if (Boolean(config.BOOTSTRAP_ADMIN_EMAIL) !== Boolean(config.BOOTSTRAP_ADMIN_PASSWORD) ||
      Boolean(config.DEMO_OWNER_EMAIL) !== Boolean(config.DEMO_OWNER_PASSWORD)) throw new Error("Укажите пароль и почту вместе");
  return config;
}

export type Config = ReturnType<typeof readConfig>;
