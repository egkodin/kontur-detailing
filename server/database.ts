import { readFile } from "node:fs/promises";
import pg from "pg";
import type { PoolClient } from "pg";
import { brandingSchema, catalogSchema, defaultPalette } from "../shared/catalog.ts";
import type { Branding, Catalog, Studio } from "../shared/catalog.ts";

export type StudioRow = {
  id: string; slug: string; branding: Branding; catalog: Catalog; revision: number; has_logo: boolean;
  demo: boolean; telegram_enabled: boolean; telegram_chat: string | null; telegram_token: string | null;
};

export const studioColumns = "id, slug, branding, catalog, revision, logo IS NOT NULL AS has_logo, demo";

export function publicStudio(row: StudioRow): Studio {
  const branding = brandingSchema.parse(row.branding);
  const usesOldDemoPalette = row.demo &&
    branding.background === "#121313" && branding.surface === "#1b1c1c" && branding.accent === "#f6b85f";
  return {
    slug: row.slug, branding: usesOldDemoPalette ? { ...branding, ...defaultPalette } : branding,
    catalog: catalogSchema.parse(row.catalog), revision: row.revision,
    hasLogo: row.has_logo, demo: row.demo,
  };
}

export function database(connectionString: string) {
  const pool = new pg.Pool({ connectionString, max: 12, connectionTimeoutMillis: 5000, statement_timeout: 15000 });
  pool.on("error", () => console.error("PostgreSQL: потеряно соединение пула"));

  async function transaction<T>(work: (client: PoolClient) => Promise<T>, studioId?: string): Promise<T> {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      if (studioId) await client.query("SELECT set_config($$app.studio_id$$, $1, true)", [studioId]);
      const result = await work(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  return { pool, transaction };
}

export type Database = ReturnType<typeof database>;

export async function migrate(db: Database) {
  const schema = await readFile(new URL("./schema.sql", import.meta.url), "utf8");
  await db.transaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(41792601)");
    await client.query(schema);
  });
}
