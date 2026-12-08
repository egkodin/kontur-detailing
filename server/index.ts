import { CreateBucketCommand, S3Client } from "@aws-sdk/client-s3";
import { bootstrap } from "./accounts.ts";
import { createApp } from "./app.ts";
import { readConfig } from "./config.ts";
import { database, migrate } from "./database.ts";
import { storage } from "./storage.ts";
import { startWorker } from "./worker.ts";

const config = readConfig();
const db = database(config.DATABASE_URL);
const files = storage(config, db);

try {
  if (!config.PHOTO_STORAGE && !config.PHOTO_DIRECTORY && process.argv.includes("--init-bucket")) {
    if (config.NODE_ENV === "production") throw new Error("Создайте приватный bucket средствами хранилища");
    try {
      await files.ready();
    } catch {
      const s3 = new S3Client({
        endpoint: config.S3_ENDPOINT, region: config.S3_REGION, forcePathStyle: true,
        credentials: { accessKeyId: config.S3_ACCESS_KEY!, secretAccessKey: config.S3_SECRET_KEY! }, maxAttempts: 2,
      });
      try {
        await s3.send(new CreateBucketCommand({ Bucket: config.S3_BUCKET }), { abortSignal: AbortSignal.timeout(8000) });
      } finally {
        s3.destroy();
      }
    }
  }
  const { rows: [role] } = await db.pool.query("SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user");
  if (role.rolsuper || role.rolbypassrls) throw new Error("Роль PostgreSQL должна быть без SUPERUSER и BYPASSRLS");
  await migrate(db);
  await bootstrap(db, config);
  await files.ready();
  const app = await createApp(config, db, files);
  await app.listen({ port: config.PORT, host: config.HOST });
  console.log(`Калькулятор доступен на ${config.APP_ORIGIN}`);

  const stop = startWorker(db, config, files);
  async function close() {
    await app.close();
    await stop();
    files.close();
    await db.pool.end();
  }
  process.once("SIGTERM", () => void close());
  process.once("SIGINT", () => void close());
} catch (error) {
  const code = error instanceof Error ? error.name : "internal";
  console.error("Запуск не удался. Проверьте конфигурацию, роль PostgreSQL и доступность S3.", code);
  files.close();
  await db.pool.end();
  process.exitCode = 1;
}
