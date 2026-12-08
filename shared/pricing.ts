import { bodyLabels, bodyZones, interiorLabels, interiorZones } from "./catalog.ts";
import type { Bundle, Catalog, Selection } from "./catalog.ts";

export type QuoteLine = { id: string; label: string; detail: string; amount: number };
export type Quote = { lines: QuoteLine[]; subtotal: number; discount: number; minimumAdjustment: number; total: number; offer?: string };

export function availableSelection(catalog: Catalog, selection: Selection): Selection {
  return {
    ...selection,
    interior: catalog.interior.enabled ? selection.interior : { ...selection.interior, mode: "none", zones: [] },
    polish: catalog.polish.enabled ? selection.polish : { ...selection.polish, mode: "none", zones: [] },
    ceramic: catalog.ceramics.some((item) => item.enabled && item.id === selection.ceramic) ? selection.ceramic : null,
    extras: selection.extras.filter((id) => catalog.extras.some((item) => item.enabled && item.id === id)),
  };
}

export function bundleAvailable(catalog: Catalog, bundle: Bundle) {
  return bundle.enabled && (!bundle.interior || catalog.interior.enabled) && (!bundle.polish || catalog.polish.enabled) &&
    (!bundle.ceramic || catalog.ceramics.some((item) => item.enabled && item.id === bundle.ceramic)) &&
    bundle.extras.every((id) => catalog.extras.some((item) => item.enabled && item.id === id));
}

export function applyBundle(selection: Selection, bundle: Bundle): Selection {
  return {
    ...selection,
    interior: bundle.interior ? { ...selection.interior, mode: "full", zones: [] } : selection.interior,
    polish: bundle.polish ? { ...selection.polish, mode: "full", zones: [] } : selection.polish,
    ceramic: bundle.ceramic ?? selection.ceramic,
    extras: [...new Set([...selection.extras, ...bundle.extras])],
  };
}

export function calculate(catalog: Catalog, input: Selection): Quote {
  const selection = availableSelection(catalog, input);
  const lines: QuoteLine[] = [];
  const classFactor = catalog.classFactors[selection.carClass];
  const scaled = (amount: number, factor = 100) => Math.round(amount * classFactor * factor / 10_000);
  const cost = (work: "interior" | "polish", base: number, level: Selection["interior"]["level"]) =>
    scaled(base, catalog[work].factors[level]) + catalog[work].surcharges[level];
  const coating = catalog.ceramics.find((x) => x.id === selection.ceramic);

  const interiorSelection = new Set(selection.interior.zones);
  const interior = interiorZones.filter((x) => interiorSelection.has(x));
  if (selection.interior.mode === "full" || (selection.interior.mode === "partial" && interior.length > 0)) {
    const full = selection.interior.mode === "full";
    const base = full ? catalog.interior.full : Math.min(catalog.interior.full, interior.reduce((sum, zone) => sum + catalog.interior.zones[zone], 0));
    lines.push({ id: "interior", label: "Химчистка салона", detail: full ? "Весь салон" : interior.map((x) => interiorLabels[x]).join(", "), amount: cost("interior", base, selection.interior.level) });
  }

  const bodySelection = new Set(selection.polish.zones);
  const body = bodyZones.filter((x) => bodySelection.has(x));
  if (selection.polish.mode === "full" || (selection.polish.mode === "partial" && body.length > 0)) {
    const full = selection.polish.mode === "full";
    const base = full ? catalog.polish.full : Math.min(catalog.polish.full, body.reduce((sum, zone) => sum + catalog.polish.zones[zone], 0));
    const total = cost("polish", base, selection.polish.level);
    const covered = coating?.includesPolish ? cost("polish", base, "light") : 0;
    lines.push({ id: "polish", label: "Полировка кузова", detail: covered ? (total > covered ? "Доплата за сложность" : "Включено в керамику") : full ? "Весь кузов" : body.map((x) => bodyLabels[x]).join(", "), amount: Math.max(0, total - covered) });
  }

  if (coating) lines.push({ id: "ceramic", label: coating.name, detail: "Керамическое покрытие", amount: scaled(coating.price) });
  const selected = new Set([...selection.extras, ...(coating?.includesExtras ?? [])]);
  const groups = new Set<string>();
  const extras = catalog.extras.filter((x) => x.enabled && selected.has(x.id));
  const included = extras.filter((x) => coating?.includesExtras.includes(x.id));
  for (const extra of [...included, ...extras.filter((x) => !included.includes(x))]) {
    const covered = included.includes(extra);
    if (!covered && extra.group && groups.has(extra.group)) continue;
    if (extra.group) groups.add(extra.group);
    lines.push({ id: `extra:${extra.id}`, label: extra.name, detail: covered ? "Включено в керамику" : "Дополнительная услуга", amount: covered ? 0 : scaled(extra.price) });
  }

  const subtotal = lines.reduce((sum, line) => sum + line.amount, 0);
  const paid = lines.filter((line) => line.amount > 0);
  const categories = new Set(paid.map((line) => line.id.startsWith("extra:") ? "extras" : line.id)).size;
  let discount = categories >= catalog.discount.minCategories ? Math.round(subtotal * catalog.discount.percent / 100) : 0;
  let offer: string | undefined;
  for (const bundle of catalog.bundles) {
    if (!bundleAvailable(catalog, bundle) || (bundle.interior && selection.interior.mode !== "full") ||
      (bundle.polish && selection.polish.mode !== "full") || (bundle.ceramic && selection.ceramic !== bundle.ceramic) ||
      bundle.extras.some((id) => !lines.some((line) => line.id === `extra:${id}`))) continue;
    const covered = [bundle.interior && "interior", bundle.polish && "polish", bundle.ceramic && "ceramic",
      ...bundle.extras.map((id) => `extra:${id}`)];
    const savings = Math.round(paid.filter((line) => covered.includes(line.id)).reduce((sum, line) => sum + line.amount, 0) * bundle.percent / 100);
    if (savings > discount) {
      discount = savings;
      offer = bundle.name;
    }
  }
  const minimumAdjustment = lines.length ? Math.max(0, catalog.minimum - subtotal + discount) : 0;
  return { lines, subtotal, discount, minimumAdjustment, total: subtotal - discount + minimumAdjustment, offer };
}

const formatter = new Intl.NumberFormat("ru-RU");
export const rub = (amount: number) => `${formatter.format(amount)} ₽`;
