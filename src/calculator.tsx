import { useEffect, useState } from "react";
import { bodyLabels, bodyZones, classes, classLabels, demoBranding, demoCatalog, initialSelection, interiorLabels, interiorZones, levels } from "../shared/catalog.ts";
import type { Selection } from "../shared/catalog.ts";
import { applyBundle, availableSelection, bundleAvailable, calculate, rub } from "../shared/pricing.ts";
import { api, errorText } from "./api.ts";
import type { PublicStudio } from "./api.ts";
import { Booking, Breakdown } from "./booking.tsx";
import { BodyMap, InteriorMap } from "./car.tsx";
import { Icon, Mark } from "./icons.tsx";

const tabs = [
  ["interior", "Химчистка", "seat"], ["polish", "Полировка", "polish"],
  ["ceramic", "Керамика", "shield"], ["extras", "Доп. услуги", "extra"],
] as const;
type Tab = typeof tabs[number][0];
const levelLabels = {
  interior: { light: "Лёгкое", medium: "Среднее", heavy: "Сильное" },
  polish: { light: "Лёгкая", medium: "Средняя", heavy: "Глубокая" },
};
const emptySelection: Selection = { ...initialSelection, interior: { ...initialSelection.interior, mode: "none", zones: [] } };

function toggle<T>(values: T[], value: T): T[] {
  return values.includes(value) ? values.filter((item) => item !== value) : [...values, value];
}

function darkInk(hex: string) {
  const values = hex.slice(1).match(/.{2}/g)!.map((n) => parseInt(n, 16) / 255)
    .map((n) => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4);
  return values[0] * .2126 + values[1] * .7152 + values[2] * .0722 > .179;
}

export function Calculator({ slug, publicDemo = false }: { slug: string; publicDemo?: boolean }) {
  const [studio, setStudio] = useState<PublicStudio | null>(null);
  const [failure, setFailure] = useState("");
  const [selection, setSelection] = useState<Selection>(slug === "kontur" ? initialSelection : emptySelection);
  const [section, setSection] = useState<Tab>("interior");
  const [booking, setBooking] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    if (publicDemo) return;
    const controller = new AbortController();
    const update = () => setOnline(navigator.onLine);
    const reload = () => { if (!document.hidden) setRefresh((value) => value + 1); };
    const studioChanged = (event: StorageEvent) => { if (event.key === "studio-revision:" + slug) reload(); };
    api<PublicStudio>(`/api/studio/${slug}`, "GET", undefined, controller.signal).then((value) => {
      if (!controller.signal.aborted) {
        setStudio(value);
        setSelection((selected) => selected === initialSelection && !value.demo ? emptySelection : selected);
        setFailure("");
      }
    }).catch((error) => { if (!controller.signal.aborted) setFailure(errorText(error)); });
    addEventListener("online", update);
    addEventListener("offline", update);
    addEventListener("online", reload);
    addEventListener("storage", studioChanged);
    document.addEventListener("visibilitychange", reload);
    return () => {
      controller.abort();
      removeEventListener("online", update);
      removeEventListener("offline", update);
      removeEventListener("online", reload);
      removeEventListener("storage", studioChanged);
      document.removeEventListener("visibilitychange", reload);
    };
  }, [slug, publicDemo, refresh]);

  const brand = studio?.branding ?? demoBranding;
  const catalog = studio?.catalog ?? demoCatalog;
  const current = availableSelection(catalog, selection);
  const quote = calculate(catalog, current);
  const availableTabs = tabs.filter(([id]) => id === "interior" || id === "polish" ? catalog[id].enabled :
    (id === "ceramic" ? catalog.ceramics : catalog.extras).some((item) => item.enabled));
  const active = availableTabs.some(([id]) => id === section) ? section : availableTabs[0]?.[0];

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--accent", brand.accent);
    root.style.setProperty("--accent-ink", darkInk(brand.accent) ? "#101110" : "#ffffff");
    root.style.setProperty("--bg", brand.background);
    root.style.setProperty("--ink", darkInk(brand.background) ? "#181818" : "#f4f1eb");
    root.style.setProperty("--surface", brand.surface);
    root.style.setProperty("--panel-ink", darkInk(brand.surface) ? "#1b1b1b" : "#f4f1eb");
    root.style.colorScheme = darkInk(brand.surface) ? "light" : "dark";
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", brand.background);
    document.title = `Калькулятор детейлинга | ${brand.name}`;
  }, [brand]);

  function selectInterior(zone: typeof interiorZones[number]) {
    const zones = toggle(current.interior.mode === "full" ? [...interiorZones] : current.interior.zones, zone);
    setSelection({ ...current, interior: { ...current.interior, mode: zones.length ? "partial" : "none", zones } });
  }
  function selectBody(zone: typeof bodyZones[number]) {
    const zones = toggle(current.polish.mode === "full" ? [...bodyZones] : current.polish.zones, zone);
    setSelection({ ...current, polish: { ...current.polish, mode: zones.length ? "partial" : "none", zones } });
  }

  const recommendations = catalog.extras.filter((item) => item.enabled && item.recommend !== "none" &&
    quote.lines.some((line) => line.id === item.recommend) && !quote.lines.some((line) => line.id === `extra:${item.id}`) &&
    !current.extras.includes(item.id) && (!item.group || !catalog.extras.some((extra) => extra.group === item.group &&
      quote.lines.some((line) => line.id === `extra:${extra.id}`))));
  const offers = catalog.bundles.filter((item) => bundleAvailable(catalog, item)).map((item) => ({
    item,
    matches: Number(item.interior && current.interior.mode !== "none") +
      Number(item.polish && current.polish.mode !== "none") + Number(!!item.ceramic && item.ceramic === current.ceramic) +
      item.extras.filter((id) => current.extras.includes(id)).length,
  })).sort((a, b) => b.matches - a.matches);
  const canBook = !!studio?.bookingEnabled && quote.lines.length > 0 && online && !failure;
  const locationText = [brand.city, brand.address].filter(Boolean).join(" · ");

  return <>
    <a className="skip" href="#calculator">К калькулятору</a>
    <header className="top nav"><div className="wrap header-inner">
      <a className="identity" href={publicDemo ? import.meta.env.BASE_URL : slug === "kontur" ? "/" : `/studio/${slug}`} aria-label={brand.name}>
        {studio?.hasLogo ? <img src={`/api/studio/${slug}/logo?v=${studio.revision}`} alt="" width="42" height="42"/> : <Mark/>}
        <span className="brand-name">{brand.name}</span>
      </a>
      {!publicDemo && !studio?.previewOnly && <a className="owner-link" href="/owner"><Icon name="user"/><span>Кабинет</span></a>}
    </div></header>
    <main id="main">
      <section id="calculator" className="calculator" tabIndex={-1}><div className="wrap">
        <h1 className="sr-only">Калькулятор детейлинга</h1>
        {failure && <div className="notice" role="status">{failure} <button type="button" className="text-button" onClick={() => setRefresh(refresh + 1)}>Повторить загрузку</button></div>}
        {!online && <p className="notice" role="status">Вы офлайн. Для отправки заявки понадобится интернет.</p>}
        <fieldset className="class-selector">
          <legend>Класс автомобиля {(publicDemo || studio?.demo) && <small>Демо-тарифы</small>}
            {!publicDemo && !studio && !failure && <small role="status">Загружаем тарифы</small>}</legend>
          <div className="class-grid">{classes.map((id) => <button key={id} type="button" className="class-option" aria-pressed={current.carClass === id}
            onClick={() => setSelection({ ...current, carClass: id })}>
            <Icon name={id}/><span>{classLabels[id]}</span>
          </button>)}</div>
        </fieldset>
        <div className="workspace">
          <div className="service-panel">
            <nav className="service-nav" aria-label="Категории услуг">{availableTabs.map(([id, label, icon]) => <button type="button" key={id}
              aria-pressed={active === id} onClick={() => setSection(id)}><Icon name={icon}/><span>{label}</span></button>)}</nav>
            {(active === "interior" || active === "polish") && (() => {
              const interior = active === "interior";
              const work = current[active];
              return <div className="service-body" key={active}>
                <div className="section-lead"><div><h3>{interior ? "Химчистка салона" : "Полировка кузова"}</h3>
                  <p>Выберите зоны на схеме или в списке.</p></div>
                  <button className="outline" type="button" aria-pressed={work.mode === "full"} onClick={() => setSelection({
                    ...current, [active]: { ...work, mode: work.mode === "full" ? "none" : "full", zones: [] },
                  })}>{interior ? "Весь салон" : "Весь кузов"}</button>
                </div>
                <div className="map-frame">
                  {interior ? <InteriorMap selected={current.interior.mode === "full" ? [...interiorZones] : current.interior.zones} onSelect={selectInterior}/> :
                    <BodyMap selected={current.polish.mode === "full" ? [...bodyZones] : current.polish.zones} onSelect={selectBody}/>}
                </div>
                <div className="zone-grid">
                  {interior ? interiorZones.map((id, i) => <button key={id} type="button" aria-pressed={work.mode === "full" || current.interior.zones.includes(id)}
                    onClick={() => selectInterior(id)}><span className="zone-index" aria-hidden="true">{i + 1}</span>{interiorLabels[id]}</button>) :
                    bodyZones.map((id, i) => <button key={id} type="button" aria-pressed={work.mode === "full" || current.polish.zones.includes(id)}
                      onClick={() => selectBody(id)}><span className="zone-index" aria-hidden="true">{i + 1}</span>{bodyLabels[id]}</button>)}
                </div>
                <fieldset className="levels"><legend>{interior ? "Степень загрязнения" : "Сложность полировки"}</legend><div className="segmented">
                  {levels.map((id) => <button key={id} type="button" aria-pressed={work.level === id}
                    onClick={() => setSelection({ ...current, [active]: { ...work, level: id } })}>{levelLabels[active][id]}</button>)}
                </div></fieldset>
              </div>;
            })()}
            {active === "ceramic" && <div className="service-body">
              <div className="section-lead"><div><h3>Керамическое покрытие</h3><p>Выберите покрытие для кузова.</p></div></div>
              <div className="menu-list">{catalog.ceramics.filter((item) => item.enabled).map((item) => <button key={item.id} type="button"
                aria-pressed={current.ceramic === item.id} onClick={() => setSelection({ ...current, ceramic: current.ceramic === item.id ? null : item.id })}>
                <span><b>{item.name}</b><small>{[item.description, item.includesPolish && "Базовая полировка",
                  ...catalog.extras.filter((extra) => extra.enabled && item.includesExtras.includes(extra.id)).map((extra) => extra.name)].filter(Boolean).join(" · ")}</small></span>
                <strong>{rub(Math.round(item.price * catalog.classFactors[current.carClass] / 100))}</strong>
              </button>)}</div>
            </div>}
            {active === "extras" && <div className="service-body"><div className="section-lead"><div><h3>Дополнительные услуги</h3><p>Добавьте услуги к расчёту.</p></div></div>
              <div className="menu-list">{catalog.extras.filter((item) => item.enabled).map((item) => {
                const included = quote.lines.some((line) => line.id === `extra:${item.id}` && line.detail === "Включено в керамику");
                const alternative = !!item.group && catalog.extras.some((extra) => extra.id !== item.id && extra.group === item.group &&
                  quote.lines.some((line) => line.id === `extra:${extra.id}` && line.detail === "Включено в керамику"));
                return <button key={item.id} type="button" disabled={included || alternative} aria-pressed={included || current.extras.includes(item.id)}
                  onClick={() => setSelection({ ...current, extras: toggle(current.extras.filter((id) =>
                    id === item.id || !item.group || !catalog.extras.some((extra) => extra.id === id && extra.group === item.group)), item.id) })}>
                  <span><b>{item.name}</b><small>{item.description}</small></span>
                  <strong>{included ? "Включено" : alternative ? "Аналог в пакете" : rub(Math.round(item.price * catalog.classFactors[current.carClass] / 100))}</strong>
                </button>;
              })}</div>
            </div>}
            {!active && <p className="service-body">Студия пока не опубликовала услуги.</p>}
          </div>
          <aside className="quote" aria-label="Ваш расчёт">
            <div className="quote-body">
              <div className="quote-header"><h2>Ваш расчёт</h2><button className="text-button" type="button" onClick={() => setSelection({
                ...emptySelection, carClass: current.carClass,
              })} disabled={!quote.lines.length}>Сбросить</button></div>
              <p className="quote-car"><Icon name={current.carClass}/> {classLabels[current.carClass]}</p>
              {quote.lines.length ? <Breakdown quote={quote}/> : <p className="muted">Отметьте нужные услуги в калькуляторе.</p>}
            </div>
            <div className="quote-action">
              <div className="quote-amount"><span>Предварительно</span><strong aria-live="polite">{rub(quote.total)}</strong></div>
              {!publicDemo && <button type="button" className="primary" disabled={!canBook} onClick={() => setBooking(true)}>Оставить заявку</button>}
              <p>{publicDemo ? "Демо без отправки заявок." : studio?.previewOnly ? "Тестовая отправка без записи в студию." : studio && !studio.bookingEnabled ? "Приём заявок пока закрыт." : "Запись подтвердит мастер."}</p>
            </div>
            {recommendations.length > 0 && <div className="suggestions">
              <h3>К выбранным услугам</h3>{recommendations.map((item) => <button className="recommend" key={item.id} type="button"
                onClick={() => setSelection({ ...current, extras: [...current.extras, item.id] })}>
                <Icon name="extra"/><span>{item.name}</span><small>{rub(Math.round(item.price * catalog.classFactors[current.carClass] / 100))}</small>
              </button>)}</div>}
          </aside>
        </div>
      </div></section>
        {offers.length > 0 && <section className="bundle-area"><div className="wrap">
          <h2>Комплексы услуг</h2>
          <div className="bundle-grid">{offers.map(({ item }) => {
            const next = applyBundle(current, item);
            const estimate = calculate(catalog, next);
            const applied = JSON.stringify(next) === JSON.stringify(current);
            return <article className="bundle" key={item.id}>
              <div><h3>{item.name}</h3><p>{item.description}{estimate.offer === item.name && ` · скидка ${item.percent}%`}</p></div>
              <button className="outline" type="button" disabled={applied} title="Итог с комплексом" onClick={() => setSelection(next)}>
                {applied ? "Выбран" : `Выбрать · ${rub(estimate.total)}`}
              </button>
            </article>;
          })}</div>
        </div></section>}
    </main>
    <footer className="wrap footer">
      <span>{brand.name}{locationText && ` · ${locationText}`}</span>
      <div>{brand.phone && <a href={`tel:${brand.phone.replace(/[^+\d]/g, "")}`}>{brand.phone}</a>}
        {brand.email && <a href={`mailto:${brand.email}`}>{brand.email}</a>}
        {!publicDemo && brand.policy && <details><summary>Обработка данных</summary><p>{brand.policy}</p></details>}</div>
    </footer>
    {booking && studio && <Booking studio={studio} selection={current} quote={quote} onClose={() => setBooking(false)}
      onStudio={(value) => { setStudio(value); setSelection((selected) => availableSelection(value.catalog, selected)); }}/>}
  </>;
}
