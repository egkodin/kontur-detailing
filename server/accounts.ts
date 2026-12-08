import { randomUUID } from "node:crypto";
import { z } from "zod";
import { demoBranding, demoCatalog } from "../shared/catalog.ts";
import type { Config } from "./config.ts";
import type { Database } from "./database.ts";
import { hashPassword } from "./security.ts";

export const emailSchema = z.email().max(150).transform((email) => email.toLowerCase());
export const passwordSchema = z.string().min(14).max(128);

export async function bootstrap(db: Database, config: Config) {
  const { BOOTSTRAP_ADMIN_EMAIL: email, BOOTSTRAP_ADMIN_PASSWORD: password } = config;
  if (email && password) {
    await db.pool.query("INSERT INTO accounts VALUES ($1, NULL, $2, $3, $$admin$$) ON CONFLICT (email) DO NOTHING",
      [randomUUID(), email.toLowerCase(), await hashPassword(password)]);
  }
  if (config.ENABLE_DEMO !== "1") return;
  await db.transaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(41792602)");
    await client.query("INSERT INTO studios (id, slug, branding, catalog, demo) VALUES ($1, $$kontur$$, $2, $3, true) ON CONFLICT (slug) DO NOTHING",
      [randomUUID(), demoBranding, demoCatalog]);
    if (config.DEMO_OWNER_EMAIL && config.DEMO_OWNER_PASSWORD) {
      await client.query(
        "INSERT INTO accounts SELECT $1, id, $2, $3, $$owner$$ FROM studios WHERE slug = $$kontur$$ AND demo ON CONFLICT (email) DO NOTHING",
        [randomUUID(), config.DEMO_OWNER_EMAIL.toLowerCase(), await hashPassword(config.DEMO_OWNER_PASSWORD)],
      );
    }
  });
}
