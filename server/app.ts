import { randomBytes, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import Fastify from "fastify";
import type { FastifyReply, FastifyRequest } from "fastify";
import staticFiles from "@fastify/static";
import { z } from "zod";
import { brandingSchema, catalogSchema, demoCatalog, maxPhotoBytes, maxPhotos, nameSchema, selectionSchema, slugSchema, statuses } from "../shared/catalog.ts";
import { availableSelection, calculate } from "../shared/pricing.ts";
import type { Config } from "./config.ts";
import { publicStudio, studioColumns } from "./database.ts";
import type { Database, StudioRow } from "./database.ts";
import { digest, encrypt, hashPassword, keyedDigest, RequestError, verifyPassword } from "./security.ts";
import { fileKey, photoSchema, sanitizePhoto } from "./storage.ts";
import type { Storage } from "./storage.ts";
import { emailSchema, passwordSchema } from "./accounts.ts";

type Account = { id: string; studio_id: string | null; email: string; role: "owner" | "admin"; password?: string };
type Job = { id: string; studio_id: string };

const revision = z.number().int().positive();
const uuid = z.uuid();
const uploadLimit = maxPhotos * Math.ceil(maxPhotoBytes / 3) * 4 + 128_000;
const text = (max: number) => z.string().trim().max(max);
const phone = z.string().trim().regex(/^\+?[\d\s()-]{7,24}$/).transform((value) => value.replace(/[^\d+]/g, "")).pipe(z.string().regex(/^\+?\d{10,15}$/));
const orderSchema = z.strictObject({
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
const appPath = z.object({ id: uuid });
const bookingSchema = z.strictObject({
  status: z.enum(statuses),
  confirmedTotal: z.number().int().min(0).max(25_000_000).nullable(),
  confirmedDate: z.iso.date().nullable(),
}).refine((value) => !["confirmed", "completed"].includes(value.status) ||
  (value.confirmedTotal !== null && value.confirmedDate !== null), "Укажите подтверждённую сумму и дату");

const settingsSchema = z.strictObject({
  revision,
  branding: brandingSchema,
  catalog: catalogSchema,
  logo: z.union([photoSchema, z.null()]).optional(),
  telegram: z.strictObject({
    enabled: z.boolean(),
    chat: z.string().regex(/^-?\d{1,20}$/).or(z.literal("")),
    token: z.string().regex(/^\d{5,20}:[A-Za-z0-9_-]{20,100}$/).or(z.literal("")).optional(),
  }),
});

const dateFormat = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Moscow" });
const currentDate = () => dateFormat.format(new Date());
const lastBookingDate = () => dateFormat.format(new Date(Date.now() + 180 * 86400_000));
const readyForOrders = (row: StudioRow) =>
  Boolean(row.branding.operator && row.branding.policy && row.branding.consent && (row.demo || row.branding.email || row.branding.phone));

export async function createApp(config: Config, db: Database, files: Storage) {
  const production = config.NODE_ENV === "production";
  const cookie = production ? "__Host-detailing" : "detailing";
  const app = Fastify({ requestTimeout: 25000, connectionTimeout: 30000, bodyLimit: 256_000, trustProxy: production ? "loopback" : false });
  const sessionTime = 8 * 60 * 60;
  let activeUploads = 0;
  let activeLogins = 0;

  async function rate(key: string, maximum: number, seconds: number) {
    const { rows } = await db.pool.query<{ hits: number }>(
      `INSERT INTO limits VALUES ($1, now() + $2 * interval $$1 second$$, 1)
      ON CONFLICT (key) DO UPDATE SET hits = CASE WHEN limits.expires < now() THEN 1 ELSE least(limits.hits + 1, 1000000) END,
      expires = CASE WHEN limits.expires < now() THEN EXCLUDED.expires ELSE limits.expires END RETURNING hits`,
      [keyedDigest(config.APP_KEY, key), seconds],
    );
    if (rows[0].hits > maximum) throw new RequestError(429, "Слишком много попыток. Попробуйте позже");
  }

  function sessionToken(request: FastifyRequest) {
    const value = request.headers.cookie?.split(/;\s*/).find((part) => part.startsWith(cookie + "="))?.slice(cookie.length + 1);
    return value && /^[a-f0-9]{64}$/.test(value) ? digest(value) : null;
  }

  function setSession(reply: FastifyReply, value: string, age: number) {
    reply.header("Set-Cookie", `${cookie}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${production ? "; Secure" : ""}`);
  }

  async function account(request: FastifyRequest, role?: Account["role"]) {
    const token = sessionToken(request);
    if (!token) throw new RequestError(401, "Войдите в кабинет");
    const { rows } = await db.pool.query<Account>(
      "SELECT a.id, a.email, a.role, a.studio_id FROM sessions s JOIN accounts a ON a.id = s.account_id WHERE s.token = $1 AND s.expires > now()", [token],
    );
    if (!rows[0]) throw new RequestError(401, "Сессия истекла. Войдите в кабинет");
    if (role && rows[0].role !== role) throw new RequestError(403, "Недостаточно прав");
    return rows[0];
  }

  async function findStudio(slug: string) {
    const { rows } = await db.pool.query<StudioRow>(`SELECT ${studioColumns} FROM studios WHERE slug = $1`, [slug]);
    if (!rows[0]) throw new RequestError(404, "Студия не найдена");
    return rows[0];
  }

  app.addHook("onRequest", async (request, reply) => {
    reply.header("X-Content-Type-Options", "nosniff");
    reply.header("Referrer-Policy", "no-referrer");
    reply.header("X-Frame-Options", "DENY");
    reply.header("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    if (production) reply.header("Strict-Transport-Security", "max-age=31536000");
    reply.header("Content-Security-Policy", "default-src \x27self\x27; img-src \x27self\x27 blob:; style-src \x27self\x27; object-src \x27none\x27; base-uri \x27none\x27; frame-ancestors \x27none\x27; form-action \x27self\x27");
    if (request.url.startsWith("/api/")) reply.header("Cache-Control", "no-store");
    if (["POST", "PUT", "PATCH", "DELETE"].includes(request.method)) {
      const allow = [config.APP_ORIGIN, ...(config.DEV_ORIGIN ? [config.DEV_ORIGIN] : [])];
      if (!request.headers.origin || !allow.includes(request.headers.origin)) throw new RequestError(403, "Запрос отклонён");
    }
    if (request.method === "POST" && /^\/api\/studio\/[^/]+\/applications(?:\?|$)/.test(request.url)) {
      await rate("application:" + request.ip, 12, 3600);
    }
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof z.ZodError) {
      return reply.code(422).send({ message: "Проверьте поля формы", fields: error.issues.slice(0, 20).map((issue) => ({
        path: issue.path.join("."), message: issue.code === "custom" ? issue.message : "Проверьте значение",
      })) });
    }
    if (error instanceof RequestError) return reply.code(error.statusCode).send({ message: error.message });
    const status = (error as { statusCode?: number }).statusCode ?? 500;
    if (status >= 500) console.error("Сбой API", request.id, request.routeOptions.url, (error as { code?: string }).code ?? "internal");
    return reply.code(status >= 400 && status < 500 ? status : 500).send({
      message: status === 413 ? "Слишком большой объём фотографий" : status < 500 ? "Некорректный запрос" : "Сервис временно недоступен. Повторите попытку",
    });
  });

  app.get("/api/health", async () => {
    await db.pool.query("SELECT 1");
    return { ok: true };
  });

  app.get("/api/studio/:slug", async (request) => {
    const { slug } = z.object({ slug: slugSchema }).parse(request.params);
    const studio = await findStudio(slug);
    return { ...publicStudio(studio), bookingEnabled: readyForOrders(studio) };
  });

  app.get("/api/studio/:slug/logo", async (request, reply) => {
    const { slug } = z.object({ slug: slugSchema }).parse(request.params);
    const { rows } = await db.pool.query<{ logo: Buffer | null }>("SELECT logo FROM studios WHERE slug = $1", [slug]);
    if (!rows[0]?.logo) throw new RequestError(404, "Логотип не найден");
    return reply.type("image/jpeg").send(rows[0].logo);
  });

  app.post("/api/studio/:slug/applications", { bodyLimit: uploadLimit }, async (request, reply) => {
    const { slug } = z.object({ slug: slugSchema }).parse(request.params);
    const input = orderSchema.parse(request.body);
    const studio = await findStudio(slug);
    if (activeUploads >= 4) throw new RequestError(503, "Загрузка временно занята. Повторите попытку");
    activeUploads++;
    const id = randomUUID();
    try {
      const existing = await db.transaction(async (client) => (await client.query<{ id: string; quote: unknown }>(
        "SELECT id, quote FROM applications WHERE studio_id = $1 AND request_key = $2", [studio.id, input.requestKey],
      )).rows[0], studio.id);
      if (existing) return reply.send(existing);

      if (input.customer.date < currentDate() || input.customer.date > lastBookingDate()) throw new RequestError(422, "Выберите дату в ближайшие 180 дней");
      if (!readyForOrders(studio)) throw new RequestError(409, "Студия пока не принимает заявки");
      const { catalog } = publicStudio(studio);
      const selection = availableSelection(catalog, input.selection);
      const quote = calculate(catalog, selection);
      if (input.revision !== studio.revision || input.expectedTotal !== quote.total) return reply.code(409).send({
        message: "Тарифы обновились. Проверьте стоимость и отправьте заявку ещё раз",
        studio: { ...publicStudio(studio), bookingEnabled: readyForOrders(studio) },
      });
      if (!quote.lines.length) throw new RequestError(422, "Выберите хотя бы одну услугу");
      if (selection.ceramic !== input.selection.ceramic || selection.extras.length !== input.selection.extras.length ||
          selection.interior.mode !== input.selection.interior.mode || selection.polish.mode !== input.selection.polish.mode) {
        throw new RequestError(422, "Услуга недоступна");
      }

      const images: { key: string; id: string; bytes: Buffer }[] = [];
      for (const encoded of input.photos) {
        const photo = randomUUID();
        images.push({ key: fileKey(studio.id, id, photo), id: photo, bytes: await sanitizePhoto(encoded) });
      }
      const keys = images.map((image) => image.key);
      if (keys.length) await db.pool.query("INSERT INTO object_gc SELECT unnest($1::text[]), now() + interval $$1 hour$$", [keys]);
      const outcome = await db.transaction(async (client) => {
        const { rows: [current] } = await client.query<StudioRow>(`SELECT ${studioColumns}, telegram_enabled FROM studios WHERE id = $1 FOR SHARE`, [studio.id]);
        if (current.revision !== studio.revision) return { changed: current };
        const { rowCount } = await client.query(
          `INSERT INTO applications (id, studio_id, request_key, customer, selection, quote, attachments, consent, tariff_revision, expires_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9, now() + $10 * interval $$1 day$$)
           ON CONFLICT (studio_id, request_key) DO NOTHING`,
          [id, studio.id, input.requestKey, input.customer, input.selection, quote, images.map((photo) => photo.id),
            { acceptedAt: new Date().toISOString(), operator: studio.branding.operator, text: studio.branding.consent, policy: studio.branding.policy }, studio.revision, studio.branding.retentionDays],
        );
        if (!rowCount) return { result: (await client.query("SELECT id, quote FROM applications WHERE studio_id = $1 AND request_key = $2", [studio.id, input.requestKey])).rows[0] };
        for (const image of images) await files.put(image.key, image.bytes);
        if (keys.length) await client.query("DELETE FROM object_gc WHERE key = ANY($1::text[])", [keys]);
        if (current.telegram_enabled) await client.query<Job>("INSERT INTO telegram_jobs (id, studio_id) VALUES ($1, $2)", [randomUUID(), studio.id]);
        return { result: { id, quote }, created: true };
      }, studio.id);
      if (outcome.changed) return reply.code(409).send({
        message: "Тарифы обновились. Проверьте стоимость и отправьте заявку ещё раз",
        studio: { ...publicStudio(outcome.changed), bookingEnabled: readyForOrders(outcome.changed) },
      });
      return reply.code(outcome.created ? 201 : 200).send(outcome.result);
    } finally {
      activeUploads--;
    }
  });

  app.post("/api/auth/login", async (request, reply) => {
    const { email, password } = z.strictObject({ email: emailSchema, password: z.string().min(1).max(128) }).parse(request.body);
    await rate("login-ip:" + request.ip, 20, 900);
    await rate("login-account:" + email, 15, 900);
    if (activeLogins >= 4) throw new RequestError(503, "Вход временно занят. Повторите попытку");
    activeLogins++;
    try {
      const { rows: [user] } = await db.pool.query<Account>("SELECT * FROM accounts WHERE email = $1", [email]);
      if (!(await verifyPassword(password, user?.password))) throw new RequestError(401, "Неверная почта или пароль");
      const token = randomBytes(32).toString("hex");
      await db.transaction(async (client) => {
        const previous = sessionToken(request);
        if (previous) await client.query("DELETE FROM sessions WHERE token = $1", [previous]);
        await client.query("INSERT INTO sessions VALUES ($1, $2, now() + $3 * interval $$1 second$$)", [digest(token), user.id, sessionTime]);
      });
      setSession(reply, token, sessionTime);
      return { role: user.role, email: user.email };
    } finally {
      activeLogins--;
    }
  });

  app.get("/api/auth/me", async (request) => {
    const { role, email } = await account(request);
    return { role, email };
  });
  app.post("/api/auth/logout", async (request, reply) => {
    const token = sessionToken(request);
    if (token) await db.pool.query("DELETE FROM sessions WHERE token = $1", [token]);
    setSession(reply, "", 0);
    return { ok: true };
  });

  app.post("/api/auth/password", async (request, reply) => {
    const user = await account(request);
    await rate("password:" + user.id, 8, 900);
    const data = z.strictObject({ current: z.string().min(1).max(128), password: passwordSchema }).parse(request.body);
    const { rows } = await db.pool.query<{ password: string }>("SELECT password FROM accounts WHERE id = $1", [user.id]);
    if (!(await verifyPassword(data.current, rows[0]?.password))) throw new RequestError(422, "Текущий пароль неверен");
    const hash = await hashPassword(data.password);
    await db.transaction(async (client) => {
      const update = await client.query("UPDATE accounts SET password = $1 WHERE id = $2 AND password = $3", [hash, user.id, rows[0].password]);
      if (!update.rowCount) throw new RequestError(409, "Пароль уже изменился");
      await client.query("DELETE FROM sessions WHERE account_id = $1", [user.id]);
    });
    setSession(reply, "", 0);
    return { ok: true };
  });

  const settings = async (id: string) => {
    const { rows: [row] } = await db.pool.query<StudioRow>(`SELECT ${studioColumns}, telegram_enabled, telegram_chat, telegram_token FROM studios WHERE id = $1`, [id]);
    const { rows: [delivery] } = await db.pool.query("SELECT status, attempts FROM telegram_jobs WHERE studio_id = $1 ORDER BY created_at DESC LIMIT 1", [id]);
    return {
      studio: publicStudio(row), bookingEnabled: readyForOrders(row),
      telegram: { enabled: row.telegram_enabled, chat: row.telegram_chat ?? "", hasToken: Boolean(row.telegram_token), delivery: delivery ?? null },
    };
  };

  app.get("/api/owner/settings", async (request) => settings((await account(request, "owner")).studio_id!));

  app.put("/api/owner/settings", { bodyLimit: 8 * 1024 * 1024 }, async (request) => {
    const user = await account(request, "owner");
    const data = settingsSchema.parse(request.body);
    const id = user.studio_id!;
    const logo = typeof data.logo === "string" ? await sanitizePhoto(data.logo) : null;
    await db.transaction(async (client) => {
      const { rows: [row] } = await client.query<StudioRow>("SELECT revision, telegram_token FROM studios WHERE id = $1 FOR UPDATE", [id]);
      if (row.revision !== data.revision) throw new RequestError(409, "Настройки уже изменились. Обновите страницу");
      const token = data.telegram.token === undefined ? row.telegram_token
        : data.telegram.token ? encrypt(config.APP_KEY, data.telegram.token, id) : null;
      if (data.telegram.enabled && (!data.telegram.chat || !token)) throw new RequestError(422, "Для Telegram укажите ID чата и токен");
      await client.query(
        `UPDATE studios SET branding = $2, catalog = $3, revision = revision + 1, telegram_enabled = $4,
         telegram_chat = $5, telegram_token = $6, logo = CASE WHEN $7 THEN $8 ELSE logo END WHERE id = $1`,
        [id, data.branding, data.catalog, data.telegram.enabled, data.telegram.chat || null, token, data.logo !== undefined, logo],
      );
    });
    return settings(id);
  });

  app.post("/api/owner/telegram-test", async (request) => {
    const id = (await account(request, "owner")).studio_id!;
    await rate("telegram-test:" + id, 5, 3600);
    const { rowCount } = await db.pool.query(
      "INSERT INTO telegram_jobs (id, studio_id, kind) SELECT $1, id, $$test$$ FROM studios WHERE id = $2 AND telegram_enabled",
      [randomUUID(), id],
    );
    if (!rowCount) throw new RequestError(422, "Сохраните и включите Telegram-уведомления");
    return { ok: true };
  });

  app.get("/api/owner/applications", async (request) => {
    const id = (await account(request, "owner")).studio_id!;
    const { page, status } = z.object({
      page: z.coerce.number().int().min(1).max(10000).default(1), status: z.enum(statuses).optional(),
    }).parse(request.query);
    const { rows } = await db.transaction((client) => client.query(
      `SELECT id, status, customer, selection, quote, attachments, created_at, confirmed_total, confirmed_date::text
       FROM applications WHERE studio_id = $1 AND expires_at > now() AND ($2::text IS NULL OR status = $2)
       ORDER BY created_at DESC, id DESC LIMIT 26 OFFSET $3`, [id, status ?? null, (page - 1) * 25],
    ), id);
    return { items: rows.slice(0, 25), hasNext: rows.length > 25 };
  });

  app.patch("/api/owner/applications/:id", async (request) => {
    const studio = (await account(request, "owner")).studio_id!;
    const { id } = appPath.parse(request.params);
    const data = bookingSchema.parse(request.body);
    const { rowCount } = await db.transaction((client) => client.query(
      "UPDATE applications SET status = $3, confirmed_total = $4, confirmed_date = $5 WHERE id = $1 AND studio_id = $2 AND expires_at > now()",
      [id, studio, data.status, data.confirmedTotal, data.confirmedDate],
    ), studio);
    if (!rowCount) throw new RequestError(404, "Заявка не найдена");
    return { ok: true };
  });

  app.get("/api/owner/applications/:id/photos/:photo", async (request, reply) => {
    const studio = (await account(request, "owner")).studio_id!;
    const { id, photo } = appPath.extend({ photo: uuid }).parse(request.params);
    const { rowCount } = await db.transaction((client) => client.query(
      "SELECT id FROM applications WHERE id = $1 AND studio_id = $2 AND $3::uuid = ANY(attachments) AND expires_at > now()", [id, studio, photo],
    ), studio);
    if (!rowCount) throw new RequestError(404, "Фото не найдено");
    const image = await files.get(fileKey(studio, id, photo));
    if (!image) throw new RequestError(404, "Фото не найдено");
    return reply.type("image/jpeg").header("Content-Disposition", "inline; filename=photo.jpg").send(Buffer.from(image));
  });

  app.delete("/api/owner/applications/:id", async (request) => {
    const studio = (await account(request, "owner")).studio_id!;
    const { id } = appPath.parse(request.params);
    const removed = await db.transaction(async (client) => {
      const { rows: [row] } = await client.query<{ attachments: string[] }>(
        "DELETE FROM applications WHERE studio_id = $1 AND id = $2 RETURNING attachments", [studio, id],
      );
      if (!row) return false;
      const keys = row.attachments.map((photo) => fileKey(studio, id, photo));
      await client.query("INSERT INTO object_gc SELECT unnest($1::text[]), now() ON CONFLICT DO NOTHING", [keys]);
      return true;
    }, studio);
    if (!removed) throw new RequestError(404, "Заявка не найдена");
    return { ok: true };
  });

  app.get("/api/admin/studios", async (request) => {
    await account(request, "admin");
    const { rows } = await db.pool.query<StudioRow & { owner: string }>(
      `SELECT ${studioColumns}, (SELECT email FROM accounts WHERE studio_id = studios.id LIMIT 1) AS owner FROM studios ORDER BY slug`,
    );
    return { items: rows.map((row) => ({ ...publicStudio(row), owner: row.owner, bookingEnabled: readyForOrders(row) })) };
  });

  app.post("/api/admin/studios", async (request, reply) => {
    await account(request, "admin");
    const input = z.strictObject({
      slug: slugSchema, name: nameSchema, email: emailSchema, password: passwordSchema,
      city: text(100), accent: brandingSchema.shape.accent, template: z.enum(["demo", "empty"]),
    }).parse(request.body);
    const id = randomUUID();
    const branding = { name: input.name, city: input.city, accent: input.accent, operator: "", email: "", phone: "", policy: "", consent: "", retentionDays: 90 };
    const catalog = input.template === "demo" ? demoCatalog : {
      ...demoCatalog, minimum: 0, ceramics: [], extras: [], bundles: [], discount: { percent: 0, minCategories: 2 },
      interior: { ...demoCatalog.interior, enabled: false, full: 0, zones: Object.fromEntries(Object.keys(demoCatalog.interior.zones).map((key) => [key, 0])) },
      polish: { ...demoCatalog.polish, enabled: false, full: 0, zones: Object.fromEntries(Object.keys(demoCatalog.polish.zones).map((key) => [key, 0])) },
    };
    const hash = await hashPassword(input.password);
    try {
      await db.transaction(async (client) => {
        await client.query("INSERT INTO studios (id, slug, branding, catalog) VALUES ($1, $2, $3, $4)", [id, input.slug, branding, catalog]);
        await client.query("INSERT INTO accounts VALUES ($1, $2, $3, $4, $$owner$$)", [randomUUID(), id, input.email, hash]);
      });
    } catch (error) {
      if ((error as { code?: string }).code === "23505") throw new RequestError(409, "Такая ссылка или почта уже используется");
      throw error;
    }
    return reply.code(201).send({ slug: input.slug });
  });

  const assets = fileURLToPath(new URL("../dist", import.meta.url));
  if (existsSync(assets)) {
    await app.register(staticFiles, { root: assets, wildcard: false, index: false, cacheControl: false });
    app.get("/", async (_request, reply) => {
      if (config.DEFAULT_STUDIO) return reply.redirect(`/studio/${config.DEFAULT_STUDIO}`);
      if (config.ENABLE_DEMO !== "1") return reply.redirect("/owner");
      return reply.header("Cache-Control", "no-cache").sendFile("index.html");
    });
    for (const route of ["/studio/:slug", "/owner", "/admin"]) {
      app.get(route, async (_request, reply) => reply.header("Cache-Control", "no-cache").sendFile("index.html"));
    }
    app.get("/studio/:slug/manifest.webmanifest", async (request, reply) => {
      const { slug } = z.object({ slug: slugSchema }).parse(request.params);
      const { branding } = publicStudio(await findStudio(slug));
      const start = `/studio/${slug}`;
      return reply.header("Cache-Control", "no-cache").type("application/manifest+json").send({
        id: start, name: "Детейлинг | " + branding.name, short_name: branding.name, lang: "ru",
        start_url: start, scope: "/", display: "standalone",
        background_color: branding.background, theme_color: branding.background,
        icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" }],
      });
    });
    app.get("/offline", async (_request, reply) => reply.sendFile("offline.html"));
  }
  return app;
}
