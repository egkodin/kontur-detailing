import { bodyLabels, bodyZones, classes, classLabels, interiorLabels, interiorZones, levels } from "../shared/catalog.ts";
import type { Catalog } from "../shared/catalog.ts";

const levelLabel = { light: "Лёгкая", medium: "Средняя", heavy: "Высокая" };
const useLabel = { none: "Без рекомендации", interior: "После химчистки", polish: "После полировки", ceramic: "После выбора керамики" };
const newId = () => crypto.randomUUID().slice(0, 8);

function NumberField({ label, value, change, min = 0, max = 1000000 }: { label: string; value: number; change: (value: number) => void; min?: number; max?: number }) {
  return <label>{label}<input type="number" min={min} max={max} step={1} value={Number.isNaN(value) ? "" : value}
    onChange={(event) => change(event.target.valueAsNumber)}/></label>;
}

export function Tariffs({ catalog, setCatalog }: { catalog: Catalog; setCatalog: (value: Catalog) => void }) {
  const set = <K extends keyof Catalog>(key: K, value: Catalog[K]) => setCatalog({ ...catalog, [key]: value });
  return <div className="settings-panels">
    <details className="admin-box" open><summary>Коэффициенты и скидка</summary><div className="form-grid settings-content">
      <NumberField label="Минимальный заказ, ₽" value={catalog.minimum} change={(value) => set("minimum", value)}/>
      <NumberField label="Скидка за несколько категорий, %" value={catalog.discount.percent} max={80} change={(percent) => set("discount", { ...catalog.discount, percent })}/>
      <NumberField label="Число категорий для скидки" value={catalog.discount.minCategories} min={2} max={4} change={(minCategories) => set("discount", { ...catalog.discount, minCategories })}/>
      {classes.map((id) => <NumberField key={id} label={classLabels[id] + ", %"} value={catalog.classFactors[id]} min={50} max={400}
        change={(value) => set("classFactors", { ...catalog.classFactors, [id]: value })}/>)}
    </div></details>
    {(["interior", "polish"] as const).map((id) => {
      const item = catalog[id];
      return <details className="admin-box" key={id}><summary>{id === "interior" ? "Химчистка" : "Полировка"}</summary>
        <div className="form-grid settings-content">
          <label className="check-label wide"><input type="checkbox" checked={item.enabled} onChange={(event) => set(id, { ...item, enabled: event.target.checked })}/>Показывать услугу</label>
          <NumberField label="Полная обработка, ₽" value={item.full} change={(full) => set(id, { ...item, full })}/>
          {levels.map((level) => <NumberField key={level} label={`Сложность: ${levelLabel[level]}, %`}
            value={item.factors[level]} min={50} max={400} change={(value) => set(id, { ...item, factors: { ...item.factors, [level]: value } })}/>)}
          {levels.map((level) => <NumberField key={level} label={`Доплата при сложности «${levelLabel[level].toLowerCase()}», ₽`}
            value={item.surcharges[level]} change={(value) => set(id, { ...item, surcharges: { ...item.surcharges, [level]: value } })}/>)}
          {id === "interior" ? interiorZones.map((zone) => <NumberField key={zone} label={interiorLabels[zone] + ", ₽"} value={catalog.interior.zones[zone]}
            change={(value) => set("interior", { ...catalog.interior, zones: { ...catalog.interior.zones, [zone]: value } })}/>) :
            bodyZones.map((zone) => <NumberField key={zone} label={bodyLabels[zone] + ", ₽"} value={catalog.polish.zones[zone]}
              change={(value) => set("polish", { ...catalog.polish, zones: { ...catalog.polish.zones, [zone]: value } })}/>)}
        </div>
      </details>;
    })}
    <details className="admin-box"><summary>Дополнительные услуги</summary><div className="settings-content">
      {catalog.extras.map((item) => {
        const update = (patch: Partial<typeof item>) => set("extras", catalog.extras.map((row) => row.id === item.id ? { ...row, ...patch } : row));
        return <details className="admin-box" key={item.id}><summary>{item.name || "Новая услуга"}</summary><div className="form-grid settings-content">
          <label className="check-label wide"><input type="checkbox" checked={item.enabled} onChange={(event) => update({ enabled: event.target.checked })}/>Показывать услугу</label>
          <label>Название<input value={item.name} maxLength={100} onChange={(event) => update({ name: event.target.value })}/></label>
          <NumberField label="Цена, ₽" value={item.price} change={(price) => update({ price })}/>
          <label className="wide">Описание<input value={item.description} onChange={(event) => update({ description: event.target.value })}/></label>
          <label>Когда рекомендовать<select value={item.recommend} onChange={(event) => update({ recommend: event.target.value as typeof item.recommend })}>
            {Object.entries(useLabel).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
          </select></label>
        </div></details>;
      })}
      <button className="outline" type="button" disabled={catalog.extras.length >= 30} onClick={() => set("extras", [...catalog.extras,
        { id: newId(), name: "Новая услуга", description: "", price: 0, group: "", recommend: "none", enabled: false }])}>Добавить услугу</button>
    </div></details>
    <details className="admin-box"><summary>Пакеты керамики</summary><div className="settings-content">
      {catalog.ceramics.map((item) => {
        const update = (patch: Partial<typeof item>) => set("ceramics", catalog.ceramics.map((row) => row.id === item.id ? { ...row, ...patch } : row));
        return <details className="admin-box" key={item.id}><summary>{item.name || "Новый пакет"}</summary><div className="form-grid settings-content">
          <label className="check-label wide"><input type="checkbox" checked={item.enabled} onChange={(event) => update({ enabled: event.target.checked })}/>Показывать пакет</label>
          <label>Название<input value={item.name} maxLength={100} onChange={(event) => update({ name: event.target.value })}/></label>
          <NumberField label="Цена, ₽" value={item.price} change={(price) => update({ price })}/>
          <label className="wide">Описание<input value={item.description} maxLength={200} onChange={(event) => update({ description: event.target.value })}/></label>
          <label className="check-label wide"><input type="checkbox" checked={item.includesPolish}
            onChange={(event) => update({ includesPolish: event.target.checked })}/>Базовая полировка включена</label>
          <ExtraChoices catalog={catalog} selected={item.includesExtras} update={(includesExtras) => update({ includesExtras })}/>
        </div></details>;
      })}
      <button className="outline" type="button" disabled={catalog.ceramics.length >= 12} onClick={() => set("ceramics", [...catalog.ceramics,
        { id: newId(), name: "Новый пакет", description: "", price: 0, includesPolish: false, includesExtras: [], enabled: false }])}>Добавить пакет керамики</button>
    </div></details>
    <details className="admin-box"><summary>Комплексы услуг</summary><div className="settings-content">
      {catalog.bundles.map((item) => {
        const update = (patch: Partial<typeof item>) => set("bundles", catalog.bundles.map((row) => row.id === item.id ? { ...row, ...patch } : row));
        return <details className="admin-box" key={item.id}><summary>{item.name || "Новый комплекс"}</summary><div className="form-grid settings-content">
          <label className="check-label wide"><input type="checkbox" checked={item.enabled} onChange={(event) => update({ enabled: event.target.checked })}/>Показывать комплекс</label>
          <label>Название<input value={item.name} maxLength={100} onChange={(event) => update({ name: event.target.value })}/></label>
          <NumberField label="Скидка на комплекс, %" value={item.percent} max={80} change={(percent) => update({ percent })}/>
          <label className="wide">Описание<input value={item.description} maxLength={200} onChange={(event) => update({ description: event.target.value })}/></label>
          <label className="check-label"><input type="checkbox" checked={item.interior} onChange={(event) => update({ interior: event.target.checked })}/>Полная химчистка</label>
          <label className="check-label"><input type="checkbox" checked={item.polish} onChange={(event) => update({ polish: event.target.checked })}/>Полная полировка</label>
          <label>Керамика в комплексе<select value={item.ceramic ?? ""} onChange={(event) => update({ ceramic: event.target.value || null })}>
            <option value="">Без керамики</option>{catalog.ceramics.map((pack) => <option value={pack.id} key={pack.id}>{pack.name}</option>)}
          </select></label>
          <ExtraChoices catalog={catalog} selected={item.extras} update={(extras) => update({ extras })}/>
        </div></details>;
      })}
      <button className="outline" type="button" disabled={catalog.bundles.length >= 12} onClick={() => set("bundles", [...catalog.bundles,
        { id: newId(), name: "Новый комплекс", description: "", interior: true, polish: true, ceramic: null, extras: [], percent: 0, enabled: false }])}>Добавить комплекс</button>
    </div></details>
  </div>;
}

function ExtraChoices({ catalog, selected, update }: { catalog: Catalog; selected: string[]; update: (value: string[]) => void }) {
  return <fieldset className="wide extra-choices"><legend>Дополнительные услуги в составе</legend>
    {catalog.extras.map((extra) => <label className="check-label" key={extra.id}><input type="checkbox" checked={selected.includes(extra.id)}
      onChange={(event) => update(event.target.checked ? [...selected, extra.id] : selected.filter((id) => id !== extra.id))}/>{extra.name}</label>)}
  </fieldset>;
}
