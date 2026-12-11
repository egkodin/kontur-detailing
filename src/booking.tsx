import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { maxPhotos } from "../shared/catalog.ts";
import type { Selection } from "../shared/catalog.ts";
import { rub } from "../shared/pricing.ts";
import type { Quote } from "../shared/pricing.ts";
import { api, ApiError, errorText, photoData } from "./api.ts";
import type { PublicStudio } from "./api.ts";
import { Icon } from "./icons.tsx";
import { GlassButton } from "@/components/liquid-glass/glass-button";

export type Customer = { name: string; phone: string; make: string; model: string; date: string; comment: string };
const dateFormat = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Moscow" });

export function Breakdown({ quote }: { quote: Quote }) {
  return <dl className="breakdown">
    {quote.lines.map((line) => <div key={line.id}><dt>{line.label}<small>{line.detail}</small></dt><dd>{line.amount ? rub(line.amount) : line.detail === "Включено в керамику" ? "Включено" : rub(0)}</dd></div>)}
    {quote.discount > 0 && <div className="discount"><dt>{quote.offer ?? "Скидка на услуги"}</dt><dd>−{rub(quote.discount)}</dd></div>}
    {quote.minimumAdjustment > 0 && <div><dt>До минимальной стоимости</dt><dd>{rub(quote.minimumAdjustment)}</dd></div>}
  </dl>;
}

export function Booking({ studio, selection, quote, onStudio, onClose }: {
  studio: PublicStudio; selection: Selection; quote: Quote; onStudio: (value: PublicStudio) => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef<{ fingerprint: string; key: string } | null>(null);
  const currentPhotos = useRef<{ name: string; data: string; url: string }[]>([]);
  const [photos, setPhotos] = useState(currentPhotos.current);
  const [reading, setReading] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [sent, setSent] = useState<{ id: string; quote: Quote } | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    dialog.current?.showModal();
    return () => {
      mounted.current = false;
      currentPhotos.current.forEach((photo) => URL.revokeObjectURL(photo.url));
    };
  }, []);

  async function addPhotos(files: FileList | null) {
    const selected = Array.from(files ?? []);
    if (!selected.length) return;
    if (selected.length + photos.length > maxPhotos) {
      setPhotoError("Можно прикрепить до пяти фотографий.");
      return;
    }
    setPhotoError("");
    setReading(true);
    try {
      const prepared = await Promise.all(selected.map(photoData));
      if (!mounted.current) return;
      currentPhotos.current = [...currentPhotos.current, ...selected.map((file, i) => ({
        name: file.name, data: prepared[i], url: URL.createObjectURL(file),
      }))];
      setPhotos(currentPhotos.current);
    } catch (reason) { setPhotoError(errorText(reason)); }
    finally { setReading(false); }
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || reading) return;
    const data = new FormData(event.currentTarget);
    const customer = Object.fromEntries(["name", "phone", "make", "model", "date", "comment"].map((key) => [key, String(data.get(key) ?? "").trim()])) as Customer;
    if (!/^\+?\d{10,15}$/.test(customer.phone.replace(/[\s()-]/g, ""))) {
      setFieldErrors({ "customer.phone": "Укажите телефон с 10–15 цифрами." });
      event.currentTarget.querySelector<HTMLInputElement>('[name="phone"]')?.focus();
      return;
    }
    const payload = {
      revision: studio.revision, expectedTotal: quote.total, selection, customer, consent: data.get("consent") === "on",
      photos: photos.map((photo) => photo.data),
    };
    const fingerprint = JSON.stringify(payload);
    if (request.current?.fingerprint !== fingerprint) request.current = { fingerprint, key: crypto.randomUUID() };
    setBusy(true);
    setError("");
    setFieldErrors({});
    try {
      setSent(await api<{ id: string; quote: Quote }>(`/api/studio/${studio.slug}/applications`, "POST", { ...payload, requestKey: request.current.key }));
    } catch (reason) {
      if (reason instanceof ApiError) {
        setFieldErrors(Object.fromEntries(reason.payload.fields?.map((field) => [field.path, field.message]) ?? []));
        if (reason.payload.studio) onStudio(reason.payload.studio);
      }
      setError(errorText(reason));
    } finally { setBusy(false); }
  }

  const fields = [
    { key: "name", label: "Имя", autoComplete: "given-name", maxLength: 100, minLength: 2 },
    { key: "phone", label: "Телефон", type: "tel", autoComplete: "tel", maxLength: 24 },
    { key: "make", label: "Марка", maxLength: 50 },
    { key: "model", label: "Модель", maxLength: 80 },
    { key: "date", label: "Желаемая дата", type: "date", min: dateFormat.format(new Date()), max: dateFormat.format(new Date(Date.now() + 180 * 86400_000)) },
  ];

  return <dialog ref={dialog} className="sheet" aria-labelledby="booking-title" onCancel={(event) => {
    event.preventDefault();
    if (!busy) onClose();
  }}>
    <div className="dialog-head"><h2 id="booking-title">{sent ? "Заявка принята" : "Заявка"}</h2>
      <GlassButton size="lg" className="w-12 !px-0" aria-label="Закрыть" onClick={onClose} disabled={busy}><Icon name="close"/></GlassButton>
    </div>
    {sent ? <div className="success" role="status">
      <Icon name="check"/><p>Номер заявки <b>{sent.id.slice(0, 8).toUpperCase()}</b>.</p>
      <p>Предварительно {rub(sent.quote.total)}. {studio.previewOnly ? "Контакты и фото не сохранены." : "Мастер свяжется с вами для подтверждения записи."}</p>
      <GlassButton size="lg" material="tinted" className="booking-action" onClick={onClose}>Вернуться к расчёту</GlassButton>
    </div> : <form onSubmit={send} className="form-flow">
      <div className="booking-total"><span>Предварительно</span><strong aria-live="polite">{rub(quote.total)}</strong></div>
      {studio.demo && <p className="test-note">Демо. Используйте тестовые данные и фото.</p>}
      <fieldset className="form-grid" disabled={busy}>
        {fields.map(({ key, label, ...attributes }) => <label key={key}>{label}<input required name={key} {...attributes} aria-invalid={Boolean(fieldErrors["customer." + key])}/>
          {fieldErrors["customer." + key] && <small className="error">{fieldErrors["customer." + key]}</small>}</label>)}
        <label className="wide">Комментарий<textarea name="comment" rows={2} maxLength={1000}/></label>
        <div className="wide">
          <label className="upload"><Icon name="photo"/><span>Добавить фото <small>{photos.length} из {maxPhotos} · JPEG, PNG, WebP до 5 МБ</small></span>
            <input aria-label="Добавить фотографии" type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={reading || photos.length >= maxPhotos}
              onChange={(event) => { void addPhotos(event.currentTarget.files); event.currentTarget.value = ""; }}/>
          </label>
          {photoError && <p className="error" role="alert">{photoError}</p>}
          {photos.length > 0 && <ul className="photo-strip">{photos.map((photo) => <li key={photo.url}>
            <img src={photo.url} alt={photo.name}/>
            <button type="button" className="icon-btn" aria-label={`Убрать ${photo.name}`} disabled={reading} onClick={() => {
              URL.revokeObjectURL(photo.url);
              currentPhotos.current = currentPhotos.current.filter((item) => item.url !== photo.url);
              setPhotos(currentPhotos.current);
              setPhotoError("");
            }}><Icon name="close"/></button>
          </li>)}</ul>}
        </div>
        <label className="check-label wide"><input type="checkbox" name="consent" required
          key={studio.branding.consent + studio.branding.policy + studio.branding.operator}/><span>{studio.branding.consent}</span></label>
      </fieldset>
      <details className="legal"><summary>Условия обработки данных</summary><p>{studio.branding.policy}</p>{!studio.previewOnly && <p>{studio.branding.operator} · срок хранения {studio.branding.retentionDays} дн.</p>}</details>
      {!studio.previewOnly && <p className="muted">Мастер уточнит стоимость и подтвердит запись по телефону.</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <GlassButton size="lg" material="tinted" type="submit" className="booking-action" disabled={busy || reading || !quote.lines.length || !studio.bookingEnabled}>
        {busy ? "Отправляем…" : "Отправить заявку"}
      </GlassButton>
    </form>}
  </dialog>;
}
