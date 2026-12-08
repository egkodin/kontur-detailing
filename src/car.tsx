import type { KeyboardEvent, ReactNode } from "react";
import { bodyLabels, bodyZones, interiorLabels, interiorZones } from "../shared/catalog.ts";

type InteriorZone = typeof interiorZones[number];
type BodyZone = typeof bodyZones[number];
type ZoneProps<T extends string> = { selected: T[]; onSelect: (id: T) => void };

function Hit({ label, checked, onSelect, children }: { label: string; checked: boolean; onSelect: () => void; children: ReactNode }) {
  function keyboard(event: KeyboardEvent<SVGGElement>) {
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      onSelect();
    }
  }
  return <g className={`svg-zone ${checked ? "on" : ""}`} role="button" aria-label={label} aria-pressed={checked}
    tabIndex={0} onClick={onSelect} onKeyDown={keyboard}>{children}</g>;
}

function Marker({ number, x, y }: { number: number; x: number; y: number }) {
  return <g className="map-marker" transform={`translate(${x} ${y})`} aria-hidden="true">
    <circle r="12"/><text y=".5" textAnchor="middle" dominantBaseline="central">{number}</text>
  </g>;
}

function PlanShell() {
  return <g className="plan-shell" aria-hidden="true">
    <path className="plan-tires" d="M89 47h57v22H89zm0 133h57v22H89zM399 47h57v22h-57zm0 133h57v22h-57z"/>
    <path className="plan-skin" d="M39 98q7-40 44-43l119-9 65-10h56l65 10 92 8q28 3 35 36l4 34-4 34q-7 33-35 36l-92 8-65 10h-56l-65-10-119-9q-37-3-44-43l-3-26Z"/>
    <path className="plan-skin" d="M212 52l-10-17-9-2-7 5 8 11 18 5m0 142-10 17-9 2-7-5 8-11 18-5"/>
  </g>;
}

function PlanLights() {
  return <path className="plan-lights" d="M61 79q8-10 30-12m-30 102q8 10 30 12m397-113q11 6 14 20m-14 92q11-6 14-20" aria-hidden="true"/>;
}

export function InteriorMap({ selected, onSelect }: ZoneProps<InteriorZone>) {
  const part = (id: InteriorZone, x: number, y: number, children: ReactNode) =>
    <Hit label={interiorLabels[id]} checked={selected.includes(id)} onSelect={() => onSelect(id)}>
      {children}<Marker number={interiorZones.indexOf(id) + 1} x={x} y={y}/>
    </Hit>;
  return <svg className="car-map" viewBox="0 20 552 254" aria-label="Интерактивная схема салона, вид сверху">
    <PlanShell/>
    <g className="plan-static" aria-hidden="true">
      <path d="M71 83q19-15 93-15l29 6q-18 50 0 100l-29 6q-74 0-93-15-17-13-17-41t17-41Z"/>
      <path d="m196 75 37 10q-11 39 0 78l-37 10q-17-49 0-98Z"/>
      <path d="M232 91l9 5m-10 18a11 11 0 1 0 0-22" className="plan-trim"/>
      <path d="M379 79q25 6 37 18v54q-12 12-37 18l7-21v-48Z"/>
    </g>
    {part("floor", 252, 123, <>
      <path d="M241 78h17v92h-17q-13-46 0-92Zm74 4h20v84h-20Zm-57 32h57v18h-57Z"/>
      <path className="part-seam" d="M247 91v17m0 33v17m77-66v15m0 36v15"/>
    </>)}
    {part("doors", 295, 59, <>
      <path d="m210 67 49-18h74l49 15-12 10-43-6h-63l-41 10Zm0 114 49 18h74l49-15-12-10-43 6h-63l-41-10Z"/>
      <path className="part-seam" d="M319 55h20m-20 138h20"/>
    </>)}
    {part("front", 286, 96, <>
      <path d="M268 78h25q12 0 12 11v17q0 11-12 11h-25l-5-7V85Zm0 55h25q12 0 12 11v17q0 11-12 11h-25l-5-7v-25Z"/>
      <path className="part-seam" d="M278 81v33m0 22v33m16-89q6 12 0 22m0 35q6 12 0 22"/>
    </>)}
    {part("rear", 358, 125, <>
      <path d="M344 83h18l15 9 4 16v32l-4 16-15 10h-18q-6 0-6-7V90q0-7 6-7Z"/>
      <path className="part-seam" d="M364 87v74m-23-52h36m-36 29h36"/>
    </>)}
    {part("trunk", 459, 124, <>
      <path d="M419 85h48l19 11 8 15v26l-8 15-19 11h-48Z"/>
      <path className="part-seam" d="M472 89v70m10-58 6 10v26l-6 10"/>
    </>)}
    <path className="plan-guide" d="M295 213v12" aria-hidden="true"/>
    {part("ceiling", 248, 246, <>
      <path d="M238 229h114l9 17-9 17H238l-9-17Z"/>
      <text className="roof-label" x="304" y="246" textAnchor="middle" dominantBaseline="central" aria-hidden="true">Потолок</text>
    </>)}
    <PlanLights/>
  </svg>;
}

export function BodyMap({ selected, onSelect }: ZoneProps<BodyZone>) {
  const part = (id: BodyZone, x: number, y: number, children: ReactNode) =>
    <Hit label={bodyLabels[id]} checked={selected.includes(id)} onSelect={() => onSelect(id)}>
      {children}<Marker number={bodyZones.indexOf(id) + 1} x={x} y={y}/>
    </Hit>;
  return <svg className="car-map" viewBox="0 20 552 208" aria-label="Интерактивная схема кузова, вид сверху">
    <PlanShell/>
    {part("bumpers", 55, 124, <path d="M45 99q5-29 28-37l11 9q-24 13-27 53 3 40 27 53l-11 9q-23-8-28-37l-4-25Zm448-37q18 9 20 31l4 31-4 31q-2 22-20 31l-11-9q14-10 16-31l3-22-3-22q-2-21-16-31Z"/>)}
    {part("hood", 132, 124, <>
      <path d="M85 76q18-8 44-8h58l25 9q-19 47 0 94l-25 9h-58q-26 0-44-8-24-14-24-48t24-48Z"/>
      <path className="part-seam" d="M89 86q27-10 95-9m-95 85q27 10 95 9"/>
    </>)}
    {part("sides", 307, 53, <>
      <path d="m106 58 99-8 65-10h52l66 10 78 7 13 9-9 10-62-4-74-11h-66l-60 12-24-9h-73Zm0 132 99 8 65 10h52l66-10 78-7 13-9-9-10-62 4-74 11h-66l-60-12-24 9h-73Z"/>
      <path className="part-seam" d="M226 59l14 7m-14 123 14-7m139-126-7 8m7 128-7-8"/>
    </>)}
    <path className="plan-static" d="m218 78 44-12q-16 58 0 116l-44-12q-18-46 0-92Zm158 4 28-8q28 50 0 100l-28-8q14-42 0-84Z"/>
    {part("roof", 311, 124, <>
      <path d="M267 67h64l42 15q14 42 0 84l-42 15h-64q-15-57 0-114Z"/>
      <path className="part-seam" d="M279 80h49l32 11m-81 77h49l32-11"/>
    </>)}
    {part("tail", 457, 124, <path d="m411 77 58 4 13 12 12 31-12 31-13 12-58 4q26-47 0-94Z"/>)}
    <PlanLights/>
  </svg>;
}
