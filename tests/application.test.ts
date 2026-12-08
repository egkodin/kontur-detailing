import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { demoBranding, initialSelection } from "../shared/catalog.ts";
import { calculate } from "../shared/pricing.ts";
import type { PublicStudio } from "../src/api.ts";
import { createApp } from "../server/app.ts";
import { bootstrap } from "../server/accounts.ts";
import { readConfig } from "../server/config.ts";
import { database, migrate } from "../server/database.ts";
import { storage } from "../server/storage.ts";
import { deliverTelegram } from "../server/worker.ts";

const databaseUrl = process.env.TEST_DATABASE_URL;

test("five photos, quote revisions, owner access, studio isolation and Telegram queue", { skip: !databaseUrl }, async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "detailing-test-"));
  const origin = "http://127.0.0.1:8080";
  const config = readConfig({
    NODE_ENV: "test", DATABASE_URL: databaseUrl, APP_ORIGIN: origin, APP_KEY: randomBytes(32).toString("hex"),
    ENABLE_DEMO: "1", PHOTO_DIRECTORY: directory, BOOTSTRAP_ADMIN_EMAIL: "admin@integration.example",
    BOOTSTRAP_ADMIN_PASSWORD: randomBytes(18).toString("hex"),
    DEMO_OWNER_EMAIL: "owner@integration.example", DEMO_OWNER_PASSWORD: randomBytes(18).toString("hex"),
  });
  const db = database(config.DATABASE_URL);
  const files = storage(config);
  t.after(async () => { files.close(); await db.pool.end(); await rm(directory, { recursive: true, force: true }); });
  await migrate(db);
  await bootstrap(db, config);
  const app = await createApp(config, db, files);
  t.after(() => app.close());
  async function login(email: string, password: string) {
    const response = await app.inject({ method: "POST", url: "/api/auth/login", headers: { origin }, payload: { email, password } });
    assert.equal(response.statusCode, 200, response.payload);
    return response.cookies[0].name + "=" + response.cookies[0].value;
  }
  const cookie = await login(config.DEMO_OWNER_EMAIL!, config.DEMO_OWNER_PASSWORD!);
  const headers = { origin, cookie };
  const path = "/api/studio/kontur";
  const studio = (await app.inject(path)).json<PublicStudio>();
  assert.equal(studio.bookingEnabled, true);
  const settings = (await app.inject({ url: "/api/owner/settings", headers })).json();
  const catalog = structuredClone(studio.catalog);
  catalog.interior.zones.front = 3000;
  const chat = "123456789";
  const token = "1234567:" + randomBytes(24).toString("hex");
  const save = await app.inject({ method: "PUT", url: "/api/owner/settings", headers, payload: {
    branding: { ...studio.branding, address: "Тестовый район" }, catalog, revision: studio.revision,
    telegram: { enabled: true, chat, token },
  } });
  assert.equal(save.statusCode, 200, save.payload);
  assert.equal(save.json().studio.revision, settings.studio.revision + 1);
  assert.equal(save.payload.includes(token), false);

  const photo = (await sharp({ create: { width: 16, height: 16, channels: 3, background: "#dedede" } }).png().toBuffer()).toString("base64");
  const payload = {
    requestKey: randomUUID(), selection: initialSelection, revision: studio.revision,
    expectedTotal: calculate(studio.catalog, initialSelection).total, consent: true, photos: Array(5).fill(photo),
    customer: { name: "Тестовый клиент", make: "Volvo", model: "V60", phone: "+70000000000",
      date: new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Moscow" }).format(new Date()), comment: "Интеграционный тест" },
  };
  const send = () => app.inject({ method: "POST", url: path + "/applications", headers: { origin }, payload });
  assert.equal((await send()).statusCode, 409);
  payload.revision += 1;
  payload.expectedTotal = 5400;
  const response = await send();
  assert.equal(response.statusCode, 201, response.payload);
  const booking = response.json();
  assert.equal(booking.quote.total, 5400);
  assert.equal((await send()).json().id, booking.id);
  const { items } = (await app.inject({ url: "/api/owner/applications", headers })).json();
  assert.equal(items.length, 1);
  assert.equal(items[0].attachments.length, 5);
  for (const id of items[0].attachments) {
    const imagePath = `/api/owner/applications/${booking.id}/photos/${id}`;
    assert.equal((await app.inject(imagePath)).statusCode, 401);
    const image = await app.inject({ url: imagePath, headers });
    assert.equal(image.statusCode, 200);
    assert.equal((await sharp(image.rawPayload).metadata()).format, "jpeg");
  }
  assert.equal((await app.inject({ method: "PATCH", url: `/api/owner/applications/${booking.id}`, headers,
    payload: { status: "confirmed", confirmedTotal: 5600, confirmedDate: payload.customer.date } })).statusCode, 200);

  const admin = await login(config.BOOTSTRAP_ADMIN_EMAIL!, config.BOOTSTRAP_ADMIN_PASSWORD!);
  const password = randomBytes(18).toString("hex");
  const email = "other@integration.example";
  const second = await app.inject({ method: "POST", url: "/api/admin/studios", headers: { origin, cookie: admin },
    payload: { slug: "other", name: "Вторая студия", city: "", accent: demoBranding.accent, template: "demo", email, password } });
  assert.equal(second.statusCode, 201, second.payload);
  const secondCookie = await login(email, password);
  assert.deepEqual((await app.inject({ url: "/api/owner/applications", headers: { cookie: secondCookie } })).json().items, []);
  assert.equal((await app.inject({ url: `/api/owner/applications/${booking.id}/photos/${items[0].attachments[0]}`, headers: { cookie: secondCookie } })).statusCode, 404);
  assert.equal((await app.inject("/api/studio/other")).json().catalog.interior.zones.front, 2800);

  let notified = false;
  const upstream: typeof fetch = async (target, init) => {
    assert.equal(new URL(String(target)).hostname, "api.telegram.org");
    const body = JSON.parse(String(init?.body));
    assert.equal(body.chat_id, chat);
    assert.equal(body.protect_content, true);
    assert.match(body.text, /новая заявка/);
    assert.doesNotMatch(body.text, /Volvo|70000000000/);
    notified = true;
    return Response.json({ ok: true });
  };
  assert.equal(await deliverTelegram(db, config, upstream), true);
  assert.equal(notified, true);
  assert.equal((await app.inject({ url: "/api/owner/settings", headers })).json().telegram.delivery.status, "sent");
});
