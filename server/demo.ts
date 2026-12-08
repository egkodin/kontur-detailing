import { fileURLToPath } from "node:url";
import Fastify from "fastify";
import { demoBranding, demoCatalog } from "../shared/catalog.ts";
import { calculate } from "../shared/pricing.ts";
import { orderSchema, uploadLimit } from "./application-input.ts";

export function createDemo() {
  const app = Fastify({ requestTimeout: 25000 });
  const studio = {
    slug: "kontur", revision: 1, hasLogo: false, demo: true, bookingEnabled: true, previewOnly: true,
    catalog: demoCatalog,
    branding: {
      ...demoBranding,
      policy: "Сервер проверяет тестовую заявку и удаляет данные после обработки. Используйте вымышленные контакты и тестовые фотографии.",
      consent: "Я использую вымышленные контакты и тестовые фотографии для проверки формы.",
    },
  };
  app.get("/", async () => ({ ok: true }));
  app.get("/api/health", async () => ({ ok: true, mode: "demo" }));
  app.get("/api/studio/kontur", async () => studio);
  app.post("/api/studio/kontur/applications", { bodyLimit: uploadLimit }, async (request, reply) => {
    const input = orderSchema.safeParse(request.body);
    if (!input.success) return reply.code(422).send({ message: "Проверьте поля заявки и формат файлов." });
    const quote = calculate(demoCatalog, input.data.selection);
    if (input.data.revision !== studio.revision || input.data.expectedTotal !== quote.total) {
      return reply.code(409).send({ message: "Проверьте обновлённый расчёт.", studio });
    }
    if (!quote.lines.length) return reply.code(422).send({ message: "Выберите хотя бы одну услугу." });
    return reply.code(200).send({ id: input.data.requestKey, quote });
  });
  return app;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await createDemo().listen({ host: "0.0.0.0", port: Number(process.env.PORT ?? 3000) });
}
