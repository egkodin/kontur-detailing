import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { classLabels, defaultPalette, statuses, statusLabels } from "../shared/catalog.ts";
import type { Selection, Status, Studio } from "../shared/catalog.ts";
import { rub } from "../shared/pricing.ts";
import type { Quote } from "../shared/pricing.ts";
import { api, ApiError, errorText } from "./api.ts";
import { Breakdown } from "./booking.tsx";
import type { Customer } from "./booking.tsx";
import { Mark } from "./icons.tsx";
import { Settings } from "./settings.tsx";

type Role = "admin" | "owner";
type Session = { email: string; role: Role };
type Order = {
  id: string; status: Status; customer: Customer; quote: Quote; selection: Selection; attachments: string[];
  created_at: string; confirmed_total: number | null; confirmed_date: string | null;
};
type StudioWithOwner = Studio & { owner: string; bookingEnabled: boolean };
const dateTime = new Intl.DateTimeFormat("ru", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Moscow" });

export function Cabinet({ role }: { role: Role }) {
  const [session, setSession] = useState<Session | null>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<"orders" | "settings" | "account">("orders");
  useEffect(() => {
    const controller = new AbortController();
    api<Session>("/api/auth/me", "GET", undefined, controller.signal).then(setSession).catch((reason) => {
      if (controller.signal.aborted) return;
      if (!(reason instanceof ApiError && reason.status === 401)) setError(errorText(reason));
      setSession(null);
    });
    return () => controller.abort();
  }, []);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    try { setSession(await api<Session>("/api/auth/login", "POST", form)); }
    catch (reason) { setError(errorText(reason)); }
    finally { setBusy(false); }
  }
  async function logout() {
    setError("");
    try { await api("/api/auth/logout", "POST"); setSession(null); }
    catch (reason) { setError(errorText(reason)); }
  }

  return <>
    <a className="skip" href="#cabinet">К содержанию</a>
    <header className="top"><div className="wrap header-inner"><a className="identity" href="/"><Mark/><span>Калькулятор</span></a>
      {session && <button className="outline" type="button" onClick={logout}>Выйти</button>}
    </div></header>
    <main id="cabinet" className="wrap cabinet">
      <h1>{role === "admin" ? "Студии" : "Кабинет владельца"}</h1>
      {error && <p className="error" role="alert">{error}</p>}
      {session === undefined && <p role="status">Проверяем вход…</p>}
      {session === null && <form className="form-flow login" onSubmit={login}>
        <label>Электронная почта<input type="email" name="email" autoComplete="username" required maxLength={150}/></label>
        <label>Пароль<input type="password" name="password" autoComplete="current-password" maxLength={128} required/></label>
        <button className="primary" type="submit" disabled={busy}>{busy ? "Входим…" : "Войти"}</button>
      </form>}
      {session && session.role !== role && <p>Вы вошли как {session.email}. <a href={session.role === "owner" ? "/owner" : "/admin"}>Открыть свой кабинет</a>.</p>}
      {session?.role === role && (role === "admin" ? <Studios/> : <>
        <nav className="service-nav cabinet-nav" aria-label="Разделы кабинета">
          <button type="button" aria-pressed={tab === "orders"} onClick={() => setTab("orders")}>Заявки</button>
          <button type="button" aria-pressed={tab === "settings"} onClick={() => setTab("settings")}>Настройки студии</button>
          <button type="button" aria-pressed={tab === "account"} onClick={() => setTab("account")}>Пароль</button>
        </nav>
        {tab === "orders" && <Orders/>}
        {tab === "settings" && <Settings/>}
        {tab === "account" && <Password onChanged={() => { setSession(null); setTab("orders"); }}/>}
      </>)}
    </main>
  </>;
}

function Password({ onChanged }: { onChanged: () => void }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try { await api("/api/auth/password", "POST", Object.fromEntries(new FormData(event.currentTarget))); onChanged(); }
    catch (reason) { setMessage(errorText(reason)); }
    finally { setBusy(false); }
  }
  return <form className="form-flow login" onSubmit={save}>
    <label>Текущий пароль<input name="current" type="password" required autoComplete="current-password" maxLength={128}/></label>
    <label>Новый пароль<input name="password" type="password" required autoComplete="new-password" minLength={14} maxLength={128}/></label>
    <p className="muted">Минимум 14 символов. После изменения понадобится снова войти.</p>
    {message && <p className="error" role="alert">{message}</p>}
    <button className="primary" disabled={busy}>Сменить пароль</button>
  </form>;
}

function Orders() {
  const [result, setResult] = useState<{ items: Order[]; hasNext: boolean } | null>(null);
  const [status, setStatus] = useState<Status | "">("");
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    api<{ items: Order[]; hasNext: boolean }>(`/api/owner/applications?page=${page}${status ? "&status=" + status : ""}`, "GET", undefined, controller.signal)
      .then(setResult).catch((reason) => { if (!controller.signal.aborted) { setResult(null); setError(errorText(reason)); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [page, status, version]);

  return <section className="admin-section">
    <div className="admin-row"><h2>Заявки клиентов</h2><label>Статус<select value={status} onChange={(event) => {
      setStatus(event.target.value as Status | ""); setPage(1);
    }}><option value="">Все заявки</option>{statuses.map((item) => <option value={item} key={item}>{statusLabels[item]}</option>)}</select></label>
      <button className="outline" type="button" disabled={loading} onClick={() => setVersion(version + 1)}>Обновить список</button></div>
    {error && <p className="error" role="alert">{error}</p>}
    {loading && <p role="status">Загружаем заявки…</p>}
    {!loading && result?.items.length === 0 && <p>Заявок пока нет.</p>}
    {!loading && result?.items.map((order) => <OrderDetails key={order.id} order={order}
      onSaved={() => { if (status) setVersion((value) => value + 1); }}/>)}
    {(page > 1 || result?.hasNext) && <div className="pagination">
      <button type="button" className="outline" disabled={page === 1 || loading} onClick={() => setPage(page - 1)}>Назад</button>
      <span>Страница {page}</span>
      <button type="button" className="outline" disabled={!result?.hasNext || loading} onClick={() => setPage(page + 1)}>Дальше</button>
    </div>}
  </section>;
}

function OrderDetails({ order, onSaved }: { order: Order; onSaved: () => void }) {
  const [status, setStatus] = useState(order.status);
  const [savedStatus, setSavedStatus] = useState(order.status);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);
  const [busy, setBusy] = useState(false);
  const customer = order.customer;
  const needsDate = status === "confirmed" || status === "completed";
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const total = form.get("total");
    setBusy(true);
    setMessage("");
    setSuccess(false);
    try {
      await api(`/api/owner/applications/${order.id}`, "PATCH", {
        status, confirmedDate: form.get("date") || null, confirmedTotal: total === "" ? null : Number(total),
      });
      setSuccess(true);
      setMessage("Изменения сохранены.");
      setSavedStatus(status);
      if (status !== savedStatus) onSaved();
    } catch (reason) { setMessage(errorText(reason)); }
    finally { setBusy(false); }
  }
  return <details className="admin-box order">
    <summary><span><b>{customer.make} {customer.model}</b><small>{customer.name} · {dateTime.format(new Date(order.created_at))}</small></span><strong>{rub(order.quote.total)}</strong><span>{statusLabels[savedStatus]}</span></summary>
    <div className="order-content">
      <p><a href={`tel:${customer.phone}`}>{customer.phone}</a> · {classLabels[order.selection.carClass]} · Желаемая дата {customer.date}</p>
      {customer.comment && <p className="preserve">{customer.comment}</p>}
      <Breakdown quote={order.quote}/>
      {!!order.attachments.length && <ul className="photo-strip">{order.attachments.map((photo, i) => {
        const url = `/api/owner/applications/${order.id}/photos/${photo}`;
        return <li key={photo}><a href={url} target="_blank" rel="noreferrer" aria-label={`Открыть фото ${i + 1} в новой вкладке`}><img loading="lazy" src={url} alt={`Фото автомобиля ${i + 1}`}/></a></li>;
      })}</ul>}
      <form className="form-flow" onSubmit={save}>
        <div className="form-grid">
          <label>Статус<select value={status} onChange={(event) => setStatus(event.target.value as Status)}>
            {statuses.map((item) => <option value={item} key={item}>{statusLabels[item]}</option>)}
          </select></label>
          <label>Итог, ₽<input name="total" type="number" min={0} step={1} max={25000000} required={needsDate} defaultValue={order.confirmed_total ?? order.quote.total}/></label>
          <label>Дата записи<input name="date" type="date" required={needsDate} defaultValue={order.confirmed_date ?? customer.date}/></label>
        </div>
        {message && <p role={success ? "status" : "alert"} className={success ? "good" : "error"}>{message}</p>}
        <button className="primary" disabled={busy}>Сохранить статус</button>
      </form>
    </div>
  </details>;
}

function Studios() {
  const [items, setItems] = useState<StudioWithOwner[]>([]);
  const [refresh, setRefresh] = useState(0);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    api<{ items: StudioWithOwner[] }>("/api/admin/studios", "GET", undefined, controller.signal)
      .then(({ items }) => setItems(items)).catch((reason) => { if (!controller.signal.aborted) setError(errorText(reason)); });
    return () => controller.abort();
  }, [refresh]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await api<{ slug: string }>("/api/admin/studios", "POST", Object.fromEntries(new FormData(form)));
      form.reset();
      setMessage(`Студия создана. Клиентская ссылка /studio/${result.slug}.`);
      setRefresh(refresh + 1);
    } catch (reason) { setError(errorText(reason)); }
    finally { setBusy(false); }
  }
  return <section className="admin-section">
    <h2>Добавить студию</h2>
    <form className="form-flow" onSubmit={save}><div className="form-grid">
      <label>Название<input name="name" required minLength={2} maxLength={100}/></label>
      <label>Часть ссылки после /studio/<input name="slug" required pattern="[a-z0-9](?:[a-z0-9\\-]{0,38}[a-z0-9])?" maxLength={40}/></label>
      <label>Город<input name="city" maxLength={100}/></label>
      <label>Цвет акцента<input name="accent" type="color" defaultValue={defaultPalette.accent}/></label>
      <label>Почта владельца<input type="email" name="email" required/></label>
      <label>Временный пароль<input type="password" name="password" required autoComplete="new-password" minLength={14} maxLength={128}/></label>
      <label>Тарифы<select name="template"><option value="demo">Типовые тарифы</option><option value="empty">С нуля</option></select></label>
    </div>
      {message && <p role="status" className="good">{message}</p>}
      {error && <p role="alert" className="error">{error}</p>}
      <button className="primary" disabled={busy}>Создать студию</button>
    </form>
    <h2>Список студий</h2>
    {items.map((item) => <div className="admin-row admin-box studio-row" key={item.slug}>
      <a href={`/studio/${item.slug}`}>{item.branding.name}</a><span>{item.owner}</span><span>{item.bookingEnabled ? "Принимает заявки" : "Требуются настройки"}</span>
    </div>)}
  </section>;
}
