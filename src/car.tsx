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
    <circle r="15"/><text y=".5" textAnchor="middle" dominantBaseline="central">{number}</text>
  </g>;
}

function PlanShell() {
  return <g className="plan-shell" aria-hidden="true">
    <defs>
      <linearGradient id="metal" x2="0" y2="1">
        <stop stopColor="#def1ff"/><stop offset=".055" stopColor="#74899f"/><stop offset=".13" stopColor="#364559"/>
        <stop offset=".32" stopColor="#182235"/><stop offset=".65" stopColor="#0f1724"/>
        <stop offset=".88" stopColor="#334458"/><stop offset=".96" stopColor="#829bb6"/><stop offset="1" stopColor="#374761"/>
      </linearGradient>
      <linearGradient id="window" x2=".35" y2="1">
        <stop stopColor="#55708a"/><stop offset=".28" stopColor="#172330"/><stop offset=".65" stopColor="#050a13"/><stop offset="1" stopColor="#253951"/>
      </linearGradient>
      <linearGradient id="hood" x2=".08" y2="1">
        <stop stopColor="#89a0b7"/><stop offset=".14" stopColor="#34475e"/><stop offset=".32" stopColor="#53677e"/>
        <stop offset=".61" stopColor="#2c3d53"/><stop offset=".85" stopColor="#1a2434"/><stop offset="1" stopColor="#718ba6"/>
      </linearGradient>
      <linearGradient id="selected" x2=".2" y2="1">
        <stop stopColor="var(--map-active)"/><stop offset=".5" stopColor="var(--accent)"/><stop offset="1" stopColor="var(--map-shade)"/>
      </linearGradient>
      <path id="mirror" d="M210 50l-7-17q-7-13-15-9-5 6 6 20l10 8Z"/>
    </defs>
    <path className="plan-skin" d="M38 99Q43 61 78 54Q104 49 139 49L204 46Q289 38 390 45Q424 40 458 45L485 52Q511 58 515 91Q524 124 515 157Q511 190 485 196L458 203Q424 208 390 203Q289 210 204 202L139 199Q104 199 78 194Q43 187 38 149Q32 124 38 99Z"/>
    <g className="plan-skin"><use href="#mirror"/><use href="#mirror" transform="translate(0 248) scale(1 -1)"/></g>
    <path className="plan-trim" d="M50 95q-9 29 0 58m457-63q9 34 0 68M96 60l107-7 66-6h65l70 5 63 5M96 188l107 7 66 6h65l70-5 63-5"/>
  </g>;
}

function PlanLights() {
  return <g className="plan-lights" aria-hidden="true">
    <path fill="#d5f4ff" d="M49 89Q56 62 95 60L74 68 64 79ZM49 159Q56 186 95 188L74 180 64 169Z"/>
    <path stroke="#fff" strokeWidth="2.5" d="M49 89Q56 63 95 60M49 159Q56 185 95 188"/>
    <path stroke="#ff7b74" strokeWidth="3" d="M477 55q25 5 30 29m-30 109q25-5 30-29"/>
  </g>;
}

function Seat({ y }: { y: number }) {
  return <g transform={`translate(260 ${y})`}>
    <rect x="0" y="0" width="48" height="42" rx="10"/>
    <path className="part-seam" d="M3 9Q22 5 33 11v20Q22 37 3 33m7-22v20m19-20v20"/>
    <rect x="33" y="1" width="15" height="40" rx="7"/>
    <rect x="37" y="10" width="13" height="22" rx="5"/>
  </g>;
}

export function InteriorMap({ selected, onSelect }: ZoneProps<InteriorZone>) {
  const part = (id: InteriorZone, x: number, y: number, children: ReactNode) =>
    <Hit label={interiorLabels[id]} checked={selected.includes(id)} onSelect={() => onSelect(id)}>
      {children}<Marker number={interiorZones.indexOf(id) + 1} x={x} y={y}/>
    </Hit>;
  return <svg className="car-map" viewBox="18 12 520 254" aria-label="Интерактивная схема салона, вид сверху">
    <PlanShell/>
    <g className="plan-static" aria-hidden="true">
      <path fill="url(#hood)" d="M71 83q19-15 93-15l29 6q-18 50 0 100l-29 6q-74 0-93-15-17-13-17-41t17-41Z"/>
      <path className="plan-trim" d="M76 90L175 79M76 158l99 11M57 105v38"/>
      <path d="m196 70 35 11q-15 43 0 86l-35 11q-20-54 0-108Z"/>
      <path fill="#101824" d="M238 76Q220 124 238 172H380V76Z"/>
      <path className="plan-trim" d="M229 118h10v12h-10m4 8a11 11 0 1 0 .1 0m-9 7 9 5 9-5m-9 5v9"/>
      <path d="M379 79q25 6 37 18v54q-12 12-37 18l7-21v-48Z"/>
    </g>
    {part("floor", 252, 124, <>
      <path d="M241 78h17v92h-17q-13-46 0-92Zm74 4h20v84h-20Zm-57 32h57v18h-57Z"/>
      <path className="part-seam" d="M247 91v17m0 33v17m77-66v15m0 36v15"/>
    </>)}
    {part("doors", 295, 59, <>
      <path d="m210 67 49-18h74l49 15-12 10-43-6h-63l-41 10Zm0 114 49 18h74l49-15-12-10-43 6h-63l-41-10Z"/>
      <path className="part-seam" d="M319 55h20m-20 138h20"/>
    </>)}
    {part("front", 279, 96, <><Seat y={76}/><Seat y={130}/></>)}
    {part("rear", 358, 125, <>
      <path d="M344 83h18l15 9 4 16v32l-4 16-15 10h-18q-6 0-6-7V90q0-7 6-7Z"/>
      <path className="part-seam" d="M364 87v74m-23-52h36m-36 29h36"/>
      <rect x="364" y="90" width="13" height="17" rx="4"/><rect x="364" y="141" width="13" height="17" rx="4"/>
    </>)}
    {part("trunk", 459, 124, <>
      <path d="M419 85h48l19 11 8 15v26l-8 15-19 11h-48Z"/>
      <path className="part-seam" d="M472 89v70m10-58 6 10v26l-6 10"/>
    </>)}
    <path className="plan-guide" d="M295 208v15" aria-hidden="true"/>
    {part("ceiling", 250, 242, <>
      <rect x="231" y="223" width="128" height="38" rx="19"/>
      <text className="roof-label" x="309" y="242" textAnchor="middle" dominantBaseline="central" aria-hidden="true">Потолок</text>
    </>)}
    <PlanLights/>
  </svg>;
}

export function BodyMap({ selected, onSelect }: ZoneProps<BodyZone>) {
  const part = (id: BodyZone, x: number, y: number, children: ReactNode) =>
    <Hit label={bodyLabels[id]} checked={selected.includes(id)} onSelect={() => onSelect(id)}>
      {children}<Marker number={bodyZones.indexOf(id) + 1} x={x} y={y}/>
    </Hit>;
  return <svg className="car-map" viewBox="18 -3 520 254" aria-label="Интерактивная схема кузова, вид сверху">
    <PlanShell/>
    {part("bumpers", 55, 124, <path d="M45 99q5-29 28-37l11 9q-24 13-27 53 3 40 27 53l-11 9q-23-8-28-37l-4-25Zm448-37q18 9 20 31l4 31-4 31q-2 22-20 31l-11-9q14-10 16-31l3-22-3-22q-2-21-16-31Z"/>)}
    {part("hood", 132, 124, <>
      <path d="M85 76q18-8 44-8h58l25 9q-19 47 0 94l-25 9h-58q-26 0-44-8-24-14-24-48t24-48Z"/>
      <path className="part-seam" d="M89 86q27-10 95-9m-95 85q27 10 95 9"/>
    </>)}
    {part("sides", 307, 54, <>
      <path d="m106 58 99-8 65-4h52l66 4 78 7 13 9-9 10-62-4-74-11h-66l-60 12-24-9h-73Zm0 132 99 8 65 4h52l66-4 78-7 13-9-9-10-62 4-74 11h-66l-60-12-24 9h-73Z"/>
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
