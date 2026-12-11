import { z } from "zod";

export const classes = ["compact", "sedan", "wagon", "suv", "large", "van"] as const;
export const interiorZones = ["front", "rear", "floor", "doors", "ceiling", "trunk"] as const;
export const bodyZones = ["hood", "roof", "sides", "bumpers", "tail"] as const;
export const levels = ["light", "medium", "heavy"] as const;
export const statuses = ["new", "contacted", "confirmed", "completed", "cancelled"] as const;

export const classLabels = { compact: "Компакт", sedan: "Седан", wagon: "Универсал", suv: "Кроссовер", large: "Внедорожник", van: "Минивэн" };
export const interiorLabels = {
  front: "Передние сиденья", rear: "Задний ряд", floor: "Пол и коврики",
  doors: "Дверные карты", ceiling: "Потолок", trunk: "Багажник",
};
export const bodyLabels = {
  hood: "Капот", roof: "Крыша", sides: "Двери и крылья", bumpers: "Бамперы", tail: "Крышка багажника",
};
export const statusLabels = {
  new: "Новая", contacted: "На связи", confirmed: "Подтверждена", completed: "Выполнена", cancelled: "Отменена",
};

export const amount = z.number().int().min(0).max(1_000_000);
const coefficient = z.number().int().min(50).max(400);
const workSurcharges = z.record(z.enum(levels), amount).default({ light: 0, medium: 0, heavy: 0 });
const id = z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/);
export const slugSchema = z.string().regex(/^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/);
export const nameSchema = z.string().trim().min(2).max(100);

const addon = z.strictObject({
  id, name: nameSchema, description: z.string().trim().max(200), price: amount,
  group: z.union([id, z.literal("")]), recommend: z.enum(["none", "interior", "polish", "ceramic"]),
  enabled: z.boolean().default(true),
});
const coating = z.strictObject({
  id, name: nameSchema, description: z.string().trim().max(200), price: amount,
  includesPolish: z.boolean(), includesExtras: z.array(id).max(20),
  enabled: z.boolean().default(true),
});
const percent = z.number().int().min(0).max(80);
const bundle = z.strictObject({
  id, name: nameSchema, description: z.string().trim().max(200), enabled: z.boolean(),
  interior: z.boolean(), polish: z.boolean(), ceramic: id.nullable(), extras: z.array(id).max(20), percent,
}).refine((item) => Number(item.interior) + Number(item.polish) + Number(!!item.ceramic) + new Set(item.extras).size >= 2,
  "Выберите для комплекса минимум две услуги");

export const catalogSchema = z.strictObject({
  classFactors: z.strictObject({ compact: coefficient, sedan: coefficient, wagon: coefficient.default(110),
    suv: coefficient, large: coefficient, van: coefficient.default(150) }),
  interior: z.strictObject({
    full: amount, zones: z.record(z.enum(interiorZones), amount),
    factors: z.record(z.enum(levels), coefficient), surcharges: workSurcharges, enabled: z.boolean().default(true),
  }),
  polish: z.strictObject({
    full: amount, zones: z.record(z.enum(bodyZones), amount),
    factors: z.record(z.enum(levels), coefficient), surcharges: workSurcharges, enabled: z.boolean().default(true),
  }),
  ceramics: z.array(coating).max(12),
  extras: z.array(addon).max(30),
  bundles: z.array(bundle).max(12).default([]),
  discount: z.strictObject({ percent, minCategories: z.number().int().min(2).max(4) }),
  minimum: amount,
}).refine((catalog) =>
  new Set(catalog.extras.map((x) => x.id)).size === catalog.extras.length &&
  new Set(catalog.ceramics.map((x) => x.id)).size === catalog.ceramics.length &&
  new Set(catalog.bundles.map((x) => x.id)).size === catalog.bundles.length &&
  catalog.ceramics.every((x) => x.includesExtras.every((key) => catalog.extras.some((extra) => extra.id === key))) &&
  catalog.bundles.every((x) => (!x.ceramic || catalog.ceramics.some((item) => item.id === x.ceramic)) &&
    x.extras.every((key) => catalog.extras.some((extra) => extra.id === key))),
  "Проверьте уникальность кодов и состав пакетов");

export const selectionSchema = z.strictObject({
  carClass: z.enum(classes),
  interior: z.strictObject({ mode: z.enum(["none", "partial", "full"]), zones: z.array(z.enum(interiorZones)).max(12), level: z.enum(levels) }),
  polish: z.strictObject({ mode: z.enum(["none", "partial", "full"]), zones: z.array(z.enum(bodyZones)).max(10), level: z.enum(levels) }),
  ceramic: id.nullable(),
  extras: z.array(id).max(30),
});

export const defaultPalette = { background: "#070708", surface: "#101113", accent: "#dbb58b" };

export const brandingSchema = z.strictObject({
  name: nameSchema,
  accent: z.string().regex(/^#[0-9a-f]{6}$/i),
  city: z.string().trim().max(100),
  address: z.string().trim().max(240).default(""),
  background: z.string().regex(/^#[0-9a-f]{6}$/i).default(defaultPalette.background),
  surface: z.string().regex(/^#[0-9a-f]{6}$/i).default(defaultPalette.surface),
  phone: z.union([z.literal(""), z.string().regex(/^\+?[\d\s()-]{7,24}$/)]),
  email: z.union([z.literal(""), z.email().max(150)]),
  operator: z.string().trim().max(250),
  policy: z.string().trim().max(12000),
  consent: z.string().trim().max(12000),
  retentionDays: z.number().int().min(1).max(730),
});

export type Catalog = z.infer<typeof catalogSchema>;
export type Selection = z.infer<typeof selectionSchema>;
export type Branding = z.infer<typeof brandingSchema>;
export type Status = typeof statuses[number];
export type Studio = { slug: string; branding: Branding; catalog: Catalog; revision: number; hasLogo: boolean; demo: boolean };

export const demoCatalog = catalogSchema.parse({
  classFactors: { compact: 90, sedan: 100, wagon: 110, suv: 120, large: 140, van: 155 },
  interior: { full: 11900, zones: { front: 2800, rear: 2400, floor: 2900, doors: 2100, ceiling: 2600, trunk: 1900 }, factors: { light: 100, medium: 120, heavy: 145 } },
  polish: { full: 17900, zones: { hood: 3700, roof: 3900, sides: 8500, bumpers: 3800, tail: 2900 }, factors: { light: 100, medium: 135, heavy: 170 } },
  ceramics: [
    { id: "one", name: "Quartz", description: "Один слой на кузов · до 12 месяцев", price: 22900, includesPolish: true, includesExtras: [] },
    { id: "two", name: "Quartz Pro", description: "Два слоя на кузов · до 24 месяцев", price: 35900, includesPolish: true, includesExtras: ["rain"] },
  ],
  extras: [
    { id: "ozone", name: "Озонирование салона", description: "Помогает убрать запахи после чистки", price: 1900, group: "", recommend: "interior" },
    { id: "rain", name: "Антидождь для стёкол", description: "Вода быстрее уходит со стекла", price: 2900, group: "", recommend: "polish" },
    { id: "leather", name: "Защита кожи", description: "Защитная обработка кожаных сидений", price: 3500, group: "", recommend: "interior" },
    { id: "headlights", name: "Полировка фар", description: "Обработка двух передних фар", price: 3200, group: "", recommend: "polish" },
    { id: "pet-hair", name: "Удаление шерсти", description: "Дополнительная очистка обивки и ковролина", price: 2400, group: "", recommend: "none" },
    { id: "wheels", name: "Защита дисков", description: "Керамический состав на четыре диска", price: 4900, group: "", recommend: "ceramic" },
  ],
  bundles: [
    { id: "renewal", name: "Салон и кузов", description: "Полная химчистка и полировка кузова", enabled: true, interior: true, polish: true, ceramic: null, extras: [], percent: 12 },
    { id: "protection", name: "Защита кузова и дисков", description: "Керамика Quartz Pro и защита четырёх дисков", enabled: true, interior: false, polish: false, ceramic: "two", extras: ["wheels"], percent: 10 },
  ],
  discount: { percent: 5, minCategories: 2 },
  minimum: 2500,
});

export const demoBranding = brandingSchema.parse({
  background: "#080a0f", surface: "#141b27", accent: "#a9d1ff", name: "Контур", city: "Москва", phone: "", email: "",
  operator: "Демонстрационная студия «Контур»",
  policy: "В демостудии используйте вымышленные контакты. Заявки и фотографии сохраняются в тестовом хранилище и автоматически удаляются по истечении срока хранения.",
  consent: "Я соглашаюсь на обработку указанных мной данных и фотографий для рассмотрения демонстрационной заявки. Использую вымышленные контактные данные.",
  retentionDays: 7,
});

export const maxPhotos = 5;
export const maxPhotoBytes = 5 * 1024 * 1024;
export type Bundle = Catalog["bundles"][number];

export const initialSelection: Selection = {
  carClass: "sedan", interior: { mode: "partial", zones: ["front", "rear"], level: "light" },
  polish: { mode: "none", zones: [], level: "light" }, ceramic: null, extras: [],
};
