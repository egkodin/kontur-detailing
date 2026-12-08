import { randomUUID } from "node:crypto";
import type { Config } from "./config.ts";
import type { Database } from "./database.ts";
import { decrypt } from "./security.ts";
import { fileKey } from "./storage.ts";
import type { Storage } from "./storage.ts";

type TelegramJob = {
  id: string;
  studio_id: string;
  attempts: number;
  kind: "booking" | "test";
  telegram_enabled: boolean;
  telegram_chat: string;
  telegram_token: string;
};

export async function deliverTelegram(db: Database, config: Config, send = fetch) {
  const lease = randomUUID();
  const { rows: [job] } = await db.pool.query<TelegramJob>(
    `WITH next AS (
       SELECT id FROM telegram_jobs WHERE status = $$pending$$ AND next_at <= now()
       ORDER BY next_at LIMIT 1 FOR UPDATE SKIP LOCKED
     ), claimed AS (
       UPDATE telegram_jobs SET lease = $1, next_at = now() + interval $$2 minutes$$
       FROM next WHERE telegram_jobs.id = next.id RETURNING telegram_jobs.*
     )
     SELECT claimed.*, s.telegram_enabled, s.telegram_chat, s.telegram_token FROM claimed JOIN studios s ON s.id = claimed.studio_id`, [lease],
  );
  if (!job) return false;

  let status = "disabled";
  let seconds = 0;
  if (job.telegram_enabled && job.telegram_chat && job.telegram_token) {
    status = "pending";
    seconds = Math.min(3600, 30 * 2 ** job.attempts);
    try {
      const token = decrypt(config.APP_KEY, job.telegram_token, job.studio_id);
      const response = await send(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        redirect: "error",
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({
          chat_id: job.telegram_chat,
          text: job.kind === "test" ? "Проверка уведомлений. Бот подключён." : `Поступила новая заявка. Кабинет студии: ${config.APP_ORIGIN}/owner`,
          protect_content: true,
          link_preview_options: { is_disabled: true },
        }),
      });
      const result = await response.json() as { ok?: boolean; parameters?: { retry_after?: number } };
      if (response.ok && result.ok) status = "sent";
      else if (response.status === 429) seconds = Math.max(seconds, Math.min(86400, Number(result.parameters?.retry_after) || 0));
      else if (response.status >= 400 && response.status < 500) status = "failed";
    } catch {
      // The token is part of the upstream URL and must stay out of error logs.
    }
    if (status === "pending" && job.attempts >= 7) status = "failed";
  }
  await db.pool.query(
    "UPDATE telegram_jobs SET status = $2, attempts = attempts + 1, next_at = now() + $3 * interval $$1 second$$, lease = NULL WHERE id = $1 AND lease = $4",
    [job.id, status, seconds, lease],
  );
  return true;
}

export async function purgeExpired(db: Database, files: Storage) {
  await db.pool.query("DELETE FROM limits WHERE expires < now()");
  await db.pool.query("DELETE FROM sessions WHERE expires < now()");
  await db.pool.query("DELETE FROM telegram_jobs WHERE created_at < now() - interval $$14 days$$");
  const { rows: studios } = await db.pool.query<{ id: string }>("SELECT id FROM studios");
  for (const { id } of studios) {
    await db.transaction(async (client) => {
      const { rows } = await client.query<{ id: string; attachments: string[] }>(
        `DELETE FROM applications WHERE studio_id = $1 AND id IN (
          SELECT id FROM applications WHERE expires_at <= now() AND studio_id = $1 ORDER BY expires_at LIMIT 100 FOR UPDATE SKIP LOCKED
        ) RETURNING id, attachments`, [id],
      );
      const keys = rows.flatMap((application) => application.attachments.map((photo) => fileKey(id, application.id, photo)));
      if (keys.length) await client.query("INSERT INTO object_gc SELECT unnest($1::text[]), now() ON CONFLICT DO NOTHING", [keys]);
    }, id);
  }

  for (let i = 0; i < 30; i++) {
    const { rows: [file] } = await db.pool.query<{ key: string }>(`WITH next AS (
      SELECT key FROM object_gc WHERE next_at <= now() ORDER BY next_at LIMIT 1 FOR UPDATE SKIP LOCKED
    ) UPDATE object_gc SET next_at = now() + interval $$15 minutes$$ FROM next WHERE object_gc.key = next.key RETURNING object_gc.key`);
    if (!file) break;
    try {
      await files.remove(file.key);
      await db.pool.query("DELETE FROM object_gc WHERE key = $1", [file.key]);
    } catch {
      console.error("S3: не удалось удалить объект, запланирован повтор");
    }
  }
}

export function startWorker(db: Database, config: Config, files: Storage) {
  let stop = false;
  let nextPurge = 0;
  let running: Promise<void> = Promise.resolve();
  let timer: ReturnType<typeof setTimeout>;
  const tick = () => {
    running = (async () => {
      if (Date.now() >= nextPurge) {
        nextPurge = Date.now() + 60_000;
        await purgeExpired(db, files);
      }
      for (let i = 0; i < 5 && !stop; i++) if (!(await deliverTelegram(db, config))) break;
    })().catch(() => console.error("Фоновая обработка: повтор через 5 секунд"))
      .finally(() => { if (!stop) timer = setTimeout(tick, 5000); });
  };
  tick();
  return async () => {
    stop = true;
    clearTimeout(timer);
    await running;
  };
}
