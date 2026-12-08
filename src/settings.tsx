import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { brandingSchema, catalogSchema } from "../shared/catalog.ts";
import type { Catalog, Studio } from "../shared/catalog.ts";
import { api, errorText, photoData } from "./api.ts";
import { Tariffs } from "./tariffs.tsx";

type Telegram = { enabled: boolean; chat: string; hasToken: boolean; delivery: { status: string; attempts: number } | null };
type SettingsData = { studio: Studio; bookingEnabled: boolean; telegram: Telegram };
const deliveryLabels: Record<string, string> = { pending: "Ожидает отправки", sent: "Доставлено", failed: "Ошибка доставки", disabled: "Уведомления отключены" };

export function Settings() {
  const [data, setData] = useState<SettingsData | null>(null);
  const [failure, setFailure] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setFailure("");
    api<SettingsData>("/api/owner/settings", "GET", undefined, controller.signal).then(setData).catch((reason) => {
      if (!controller.signal.aborted) setFailure(errorText(reason));
    });
    return () => controller.abort();
  }, [refresh]);
  if (failure) return <p className="error" role="alert">{failure} <button type="button" className="outline" onClick={() => setRefresh(refresh + 1)}>Повторить загрузку</button></p>;
  if (!data) return <p role="status">Загружаем настройки…</p>;
  return <Editor data={data} onSaved={setData}/>;
}

function Editor({ data, onSaved }: { data: SettingsData; onSaved: (data: SettingsData) => void }) {
  const { studio } = data;
  const [brand, setBrand] = useState(studio.branding);
  const [catalog, setCatalog] = useState<Catalog>(studio.catalog);
  const [enabled, setEnabled] = useState(data.telegram.enabled);
  const [chat, setChat] = useState(data.telegram.chat);
  const [delivery, setDelivery] = useState(data.telegram.delivery);
  const [token, setToken] = useState("");
  const [logo, setLogo] = useState<{ file: File } | null | undefined>();
  const [section, setSection] = useState<"brand" | "prices" | "telegram">("brand");
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [errorsIn, setErrorsIn] = useState<typeof section | null>(null);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setStatus("");
    setErrorsIn(null);
    const branding = brandingSchema.safeParse(brand);
    const prices = catalogSchema.safeParse(catalog);
    try {
      if (!branding.success) { setErrorsIn("brand"); throw new Error(`Проверьте данные студии (${branding.error.issues[0].path.join(" → ")}).`); }
      if (!prices.success) {
        setErrorsIn("prices");
        throw new Error(prices.error.issues[0].code === "custom" ? prices.error.issues[0].message : `Проверьте тарифы (${prices.error.issues[0].path.join(" → ")}).`);
      }
      const result = await api<SettingsData>("/api/owner/settings", "PUT", {
        revision: studio.revision, branding: branding.data, catalog: prices.data,
        logo: logo ? await photoData(logo.file) : logo,
        telegram: { enabled, chat, ...(token.trim() ? { token: token.trim() } : {}) },
      });
      setBrand(result.studio.branding);
      setCatalog(result.studio.catalog);
      setLogo(undefined);
      setToken("");
      setDelivery(result.telegram.delivery);
      onSaved(result);
      try { localStorage.setItem("studio-revision:" + studio.slug, String(result.studio.revision)); } catch {}
      setStatus("Настройки сохранены. Новые тарифы уже доступны в калькуляторе.");
    } catch (reason) { setError(errorText(reason)); }
    finally { setBusy(false); }
  }

  async function testTelegram(sendTest: boolean) {
    setTesting(true);
    setError("");
    setStatus("");
    try {
      if (sendTest) { await api("/api/owner/telegram-test", "POST"); setStatus("Тестовое сообщение поставлено в очередь."); }
      const result = await api<SettingsData>("/api/owner/settings");
      setDelivery(result.telegram.delivery);
    } catch (reason) { setError(errorText(reason)); }
    finally { setTesting(false); }
  }

  const textFields = [
    ["name", "Название", 100, "text"], ["city", "Город", 100, "text"], ["address", "Адрес", 240, "text"],
    ["phone", "Телефон", 24, "tel"], ["email", "Электронная почта", 150, "email"], ["operator", "Оператор персональных данных", 250, "text"],
  ] as const;
  const colors = [["accent", "Акцент"], ["background", "Фон страницы"], ["surface", "Панели"]] as const;

  return <section className="admin-section">
    <div className="admin-row"><h2>Настройки {studio.branding.name}</h2><a href={`/studio/${studio.slug}`} className="outline">Открыть калькулятор</a></div>
    {!data.bookingEnabled && <p className="notice">Для приёма заявок укажите оператора, условия обработки, текст согласия и контакт студии.</p>}
    <nav className="service-nav cabinet-nav" aria-label="Группы настроек">
      <button type="button" aria-pressed={section === "brand"} onClick={() => setSection("brand")}>Студия и контакты</button>
      <button type="button" aria-pressed={section === "prices"} onClick={() => setSection("prices")}>Тарифы и услуги</button>
      <button type="button" aria-pressed={section === "telegram"} onClick={() => setSection("telegram")}>Telegram</button>
    </nav>
    <form className="form-flow" onSubmit={save} noValidate>
      <fieldset disabled={busy}>
        {section === "brand" && <div className="form-grid">
          {textFields.map(([key, label, maxLength, type]) => <label key={key}>{label}<input type={type} maxLength={maxLength} value={brand[key]}
            onChange={(event) => setBrand({ ...brand, [key]: event.target.value })}/></label>)}
          {colors.map(([key, label]) => <label key={key}>{label}<input type="color" value={brand[key]} onChange={(event) => setBrand({ ...brand, [key]: event.target.value })}/></label>)}
          <label>Срок хранения заявок, дни<input type="number" min={1} max={730} value={Number.isNaN(brand.retentionDays) ? "" : brand.retentionDays}
            onChange={(event) => setBrand({ ...brand, retentionDays: event.target.valueAsNumber })}/></label>
          <div className="wide logo-edit">
            {studio.hasLogo && logo !== null && <img src={`/api/studio/${studio.slug}/logo?v=${studio.revision}`} alt="Текущий логотип"/>}
            <label>Логотип (JPEG, PNG, WebP до 5 МБ)<input type="file" accept="image/jpeg,image/png,image/webp" key={String(studio.revision) + String(logo === null)}
              onChange={(event) => { if (event.target.files?.[0]) setLogo({ file: event.target.files[0] }); }}/></label>
            {(studio.hasLogo && logo !== null || logo) && <button className="outline" type="button" onClick={() => setLogo(null)}>Убрать логотип</button>}
            {logo && <span>К загрузке: {logo.file.name}</span>}
          </div>
          <label className="wide">Условия обработки данных<textarea rows={4} maxLength={12000} value={brand.policy} onChange={(event) => setBrand({ ...brand, policy: event.target.value })}/></label>
          <label className="wide">Текст согласия на обработку данных<textarea rows={3} maxLength={12000} value={brand.consent} onChange={(event) => setBrand({ ...brand, consent: event.target.value })}/></label>
        </div>}
        {section === "prices" && <Tariffs catalog={catalog} setCatalog={setCatalog}/>}
        {section === "telegram" && <div className="form-grid">
          <label className="check-label wide"><input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)}/>Уведомлять о новых заявках</label>
          <label>ID чата<input value={chat} onChange={(event) => setChat(event.target.value)} placeholder="Числовой ID" maxLength={21}/></label>
          <label>{data.telegram.hasToken ? "Новый токен бота (по желанию)" : "Токен бота"}<input type="password" autoComplete="off" maxLength={121} value={token}
            onChange={(event) => setToken(event.target.value)}/></label>
          <p className="muted wide">Telegram получит только уведомление. Контакты и фотографии доступны в кабинете.</p>
          <div className="admin-row wide">
            <button type="button" className="outline" disabled={!data.telegram.enabled || testing} onClick={() => testTelegram(true)}>Отправить тест</button>
            <button type="button" className="outline" disabled={testing} onClick={() => testTelegram(false)}>Проверить доставку</button>
            {delivery && <span role="status">{deliveryLabels[delivery.status]} · попыток {delivery.attempts}</span>}
          </div>
        </div>}
      </fieldset>
      {status && <p className="good" role="status">{status}</p>}
      {error && <p className="error" role="alert">{error} {errorsIn && errorsIn !== section &&
        <button type="button" className="text-button" onClick={() => setSection(errorsIn)}>Открыть нужный раздел</button>}</p>}
      <button type="submit" className="primary" disabled={busy}>{busy ? "Сохраняем…" : "Сохранить настройки"}</button>
    </form>
  </section>;
}
