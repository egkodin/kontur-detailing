import { useEffect, useState } from "react";
import { bodyLabels, bodyZones, classes, classLabels, demoBranding, demoCatalog, initialSelection, interiorLabels, interiorZones, levels } from "../shared/catalog.ts";
import type { Selection } from "../shared/catalog.ts";
import { applyBundle, availableSelection, bundleAvailable, calculate, rub } from "../shared/pricing.ts";
import { api, errorText } from "./api.ts";
import type { PublicStudio } from "./api.ts";
import { Booking, Breakdown } from "./booking.tsx";
import { BodyMap, InteriorMap } from "./car.tsx";
import { Icon, Mark } from "./icons.tsx";
import { GlassButton } from "@/components/liquid-glass/glass-button";
import { GlassCounter } from "@/components/liquid-glass/glass-counter";
import { GlassLens } from "@/components/liquid-glass/glass-lens";
import { GlassSelect } from "@/components/liquid-glass/glass-select";
import { GlassTabs } from "@/components/liquid-glass/glass-tabs";
import { SegmentedControl, SegmentedControlItem } from "@ui-sdk/react/segmented-control";

const tabs = [
  ["interior", "Химчистка", "seat"], ["polish", "Полировка", "polish"],
  ["ceramic", "Керамика", "shield"], ["extras", "Ещё", "more"],
] as const;
const carOptions = classes.map((value) => ({
  value, label: <span className="car-option"><Icon name={value}/>{classLabels[value]}</span>,
}));
const headings = { interior: "Химчистка", polish: "Полировка", ceramic: "Керамика", extras: "Доп. услуги" };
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
    const lightSurface = darkInk(brand.surface);
    root.style.setProperty("--accent", brand.accent);
    root.style.setProperty("--accent-ink", darkInk(brand.accent) ? "#101110" : "#ffffff");
    root.style.setProperty("--bg", brand.background);
    root.style.setProperty("--ink", darkInk(brand.background) ? "#181818" : "#f2f5fb");
    root.style.setProperty("--surface", brand.surface);
    root.style.setProperty("--panel-ink", lightSurface ? "#101110" : "#f2f5fb");
    if (lightSurface) root.style.setProperty("--glass-base", brand.surface);
    else root.style.removeProperty("--glass-base");
    root.style.colorScheme = lightSurface ? "light" : "dark";
    root.classList.toggle("dark", !lightSurface);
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
      <div className="header-actions">
        <GlassSelect label={<span className="sr-only">Класс автомобиля</span>} className="vehicle-select" tempo="quick"
          value={current.carClass} options={carOptions} onValueChange={(value) => {
            const carClass = classes.find((id) => id === value);
            if (carClass) setSelection({ ...current, carClass });
          }}/>
        <GlassButton size="lg" className="w-12 !px-0" aria-label="Сбросить" title="Сбросить расчёт"
          onClick={() => setSelection({ ...emptySelection, carClass: current.carClass })} disabled={!quote.lines.length}>
          <Icon name="reset"/>
        </GlassButton>
      </div>
    </div></header>
    <main id="main">
      <section id="calculator" className="calculator" tabIndex={-1}><div className="wrap">
        <h1 className="sr-only">Калькулятор детейлинга</h1>
        {failure && <div className="notice" role="status">{failure} <button type="button" className="text-button" onClick={() => setRefresh(refresh + 1)}>Повторить загрузку</button></div>}
        {!online && <p className="notice" role="status">Вы офлайн. Для отправки заявки понадобится интернет.</p>}
        {!publicDemo && !studio && !failure && <span className="sr-only" role="status">Загружаем тарифы</span>}
        <div className="workspace">
          <div className="service-panel">
            {availableTabs.length > 1 && <SegmentedControl<Tab> className="categories" aria-label="Категории услуг" data-glass-host=""
              value={active} onValueChange={(value) => { if (value) setSection(value); }}>
              <GlassLens value={active}/>
              {availableTabs.map(([id, label, icon]) => <SegmentedControlItem value={id} key={id} aria-label={headings[id]}>
                {active === id && <span data-glass-highlight="" aria-hidden="true"/>}
                <Icon name={icon}/><span>{label}</span>
              </SegmentedControlItem>)}
            </SegmentedControl>}
            {(active === "interior" || active === "polish") && (() => {
              const interior = active === "interior";
              const work = current[active];
              return <div className="service-body" key={active}>
                <div className="section-lead"><h2>{interior ? "Зоны салона" : "Детали кузова"}</h2>
                  <GlassButton size="lg" className="!px-4" icon={<Icon name={work.mode === "full" ? "check" : "extra"}/>} iconPosition="start"
                    aria-pressed={work.mode === "full"} onClick={() => setSelection({
                    ...current, [active]: { ...work, mode: work.mode === "full" ? "none" : "full", zones: [] },
                  })}>{interior ? "Весь салон" : "Весь кузов"}</GlassButton>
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
                <div className="levels"><h3>{interior ? "Загрязнение" : "Сложность"}</h3>
                  <GlassTabs aria-label={interior ? "Степень загрязнения" : "Сложность полировки"} size="lg"
                    className="level-tabs" highlightClassName="level-highlight" value={work.level}
                    onValueChange={(level) => setSelection({ ...current, [active]: { ...work, level } })}
                    options={levels.map((value) => ({ value, label: levelLabels[active][value] }))}/>
                </div>
              </div>;
            })()}
            {active === "ceramic" && <div className="service-body">
              <h2>Керамика</h2>
              <div className="menu-list">{catalog.ceramics.filter((item) => item.enabled).map((item) => <button key={item.id} type="button"
                aria-pressed={current.ceramic === item.id} onClick={() => setSelection({ ...current, ceramic: current.ceramic === item.id ? null : item.id })}>
                <span><b>{item.name}</b><small>{[item.description, item.includesPolish && "Базовая полировка",
                  ...catalog.extras.filter((extra) => extra.enabled && item.includesExtras.includes(extra.id)).map((extra) => extra.name)].filter(Boolean).join(" · ")}</small></span>
                <strong>{rub(Math.round(item.price * catalog.classFactors[current.carClass] / 100))}</strong>
              </button>)}</div>
            </div>}
            {active === "extras" && <div className="service-body">
              <h2>Доп. услуги</h2>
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
          <aside className="quote" aria-labelledby="quote-heading">
            <div className="quote-body">
              <div className="quote-header"><h2 id="quote-heading">Расчёт</h2></div>
              {quote.lines.length ? <Breakdown quote={quote}/> : <p className="muted">Выберите услуги.</p>}
              {(publicDemo || (studio && !studio.bookingEnabled)) && <p className="muted quote-note">{publicDemo ? "Демо без отправки заявок." : "Приём заявок закрыт."}</p>}
            </div>
            <div className="quote-action">
              <div className="quote-amount"><span>Предварительно</span><strong aria-live="polite" aria-atomic="true">
                <GlassCounter locales="ru-RU" follow value={quote.total}/> ₽
              </strong></div>
              {!publicDemo && <GlassButton size="lg" material="tinted" className="booking-action" disabled={!canBook}
                onClick={() => setBooking(true)}>Оставить заявку</GlassButton>}
            </div>
            {recommendations.length > 0 && <div className="suggestions">
              <h3>Рекомендуем</h3>{recommendations.map((item) => <button className="recommend" key={item.id} type="button"
                onClick={() => setSelection({ ...current, extras: [...current.extras, item.id] })}>
                <Icon name="extra"/><span>{item.name}</span><small>{rub(Math.round(item.price * catalog.classFactors[current.carClass] / 100))}</small>
              </button>)}</div>}
          </aside>
        </div>
      </div></section>
        {offers.length > 0 && <section className="bundle-area"><div className="wrap">
          <h2>Комплексы</h2>
          <div className="bundle-grid">{offers.map(({ item }) => {
            const next = applyBundle(current, item);
            const estimate = calculate(catalog, next);
            const applied = JSON.stringify(next) === JSON.stringify(current);
            return <article className="bundle" key={item.id}>
              <div><h3>{item.name}</h3><p>{item.description}{estimate.offer === item.name && ` · скидка ${item.percent}%`}</p></div>
              <button type="button" className="bundle-choice" disabled={applied} title="Итог с комплексом" onClick={() => setSelection(next)}>
                {applied ? "Выбран" : `Выбрать · ${rub(estimate.total)}`}<Icon name={applied ? "check" : "arrow"}/>
              </button>
            </article>;
          })}</div>
        </div></section>}
    </main>
    {!publicDemo && <footer className="wrap footer">
      {!studio?.previewOnly && <span>{brand.name}{locationText && ` · ${locationText}`}</span>}
      <div>{brand.phone && <a href={`tel:${brand.phone.replace(/[^+\d]/g, "")}`}>{brand.phone}</a>}
        {studio && !studio.previewOnly && <a className="owner-link" href="/owner"><Icon name="user"/>Кабинет</a>}
        {brand.email && <a href={`mailto:${brand.email}`}>{brand.email}</a>}
        {brand.policy && <details><summary>Обработка данных</summary><p>{brand.policy}</p></details>}</div>
    </footer>}
    {booking && studio && <Booking studio={studio} selection={current} quote={quote} onClose={() => setBooking(false)}
      onStudio={(value) => { setStudio(value); setSelection((selected) => availableSelection(value.catalog, selected)); }}/>}
  </>;
}
