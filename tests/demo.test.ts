import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { createDemo } from "../server/demo.ts";
import { initialSelection } from "../shared/catalog.ts";

test("demo validates the submission and returns the price without exposing contacts or photos", async (t) => {
  const app = createDemo();
  t.after(() => app.close());
  const image = (await readFile(new URL("../public/icon-192.png", import.meta.url))).toString("base64");
  const payload = {
    requestKey: randomUUID(), revision: 1, expectedTotal: 5200, selection: initialSelection,
    customer: { name: "Демо Клиент", phone: "+79990000000", make: "Демо", model: "Тест", date: "2026-12-20", comment: "" },
    consent: true, photos: Array(5).fill(image),
  };
  const submit = (body: object) => app.inject({ method: "POST", url: "/api/studio/kontur/applications", payload: body });
  assert.equal((await app.inject("/api/studio/kontur")).json().previewOnly, true);
  assert.equal((await submit({ ...payload, photos: Array(6).fill(image) })).statusCode, 422);
  assert.equal((await submit({ ...payload, expectedTotal: 10 })).statusCode, 409);
  const response = await submit(payload);
  assert.equal(response.statusCode, 200);
  assert.equal(response.json().quote.total, 5200);
  assert.doesNotMatch(response.payload, /79990000000|iVBORw0KGgo/);
  assert.equal((await app.inject("/api/owner/applications")).statusCode, 404);
});
