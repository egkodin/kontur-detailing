import { z } from "zod";
import { maxPhotoBytes, maxPhotos, nameSchema, selectionSchema } from "../shared/catalog.ts";

export const photoSchema = z.string().max(Math.ceil(maxPhotoBytes / 3) * 4).regex(/^[A-Za-z0-9+/]+={0,2}$/);
export const revision = z.number().int().positive();
export const uuid = z.uuid();
export const uploadLimit = maxPhotos * Math.ceil(maxPhotoBytes / 3) * 4 + 128_000;
export const text = (max: number) => z.string().trim().max(max);
export const phone = z.string().trim().regex(/^\+?[\d\s()-]{7,24}$/).transform((value) => value.replace(/[^\d+]/g, "")).pipe(z.string().regex(/^\+?\d{10,15}$/));
export const orderSchema = z.strictObject({
  requestKey: uuid,
  revision,
  expectedTotal: z.number().int().min(0).max(25_000_000),
  selection: selectionSchema,
  customer: z.strictObject({
    make: text(50).min(1), model: text(80).min(1), name: nameSchema, phone,
    date: z.iso.date(), comment: text(1000),
  }),
  consent: z.literal(true),
  photos: z.array(photoSchema).max(maxPhotos),
});
