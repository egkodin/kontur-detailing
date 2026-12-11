import type { SVGProps } from "react";

const paths = {
  reset: "M3.5 10a8.6 8.6 0 1 1 1.4 7M3.5 4v6h6",
  more: "M5 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2Zm7 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2Zm7 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z",
  pin: "M20 10c0 5-8 10-8 10S4 15 4 10a8 8 0 1 1 16 0ZM12 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z",
  user: "M4 20v-1a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v1M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  seat: "M5 19h14M11 19v-4h5a3 3 0 0 0 3-3v-1H9L7 5a2 2 0 0 0-4 1l2 7a3 3 0 0 0 3 2h3",
  polish: "M10 3c1.4 6.7 2.3 7.6 9 9-6.7 1.4-7.6 2.3-9 9-1.4-6.7-2.3-7.6-9-9 6.7-1.4 7.6-2.3 9-9ZM19 2v6m-3-3h6m-2 12v4m-2-2h4",
  shield: "m12 22 3-2a11 11 0 0 0 5-9V6l-8-4-8 4v5a11 11 0 0 0 5 9l3 2Zm-4-10 3 3 5-6",
  extra: "M12 5v14M5 12h14",
  arrow: "M4 12h15m-6-6 6 6-6 6",
  close: "m6 6 12 12M18 6 6 18",
  check: "m5 12 4 4L19 6",
  photo: "M4 5h16v14H4zM4 16l5-5 5 5 2-2 4 4m-3-9h.01",
  info: "M12 10v6m0-9h.01m9 5a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
  download: "M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4",
  compact: "M2 16V12l3-1 3-5h7l4 4 3 2v4h-3M5 16H2m7 0h6M9 16a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm10 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z",
  sedan: "M2 16v-4l4-1 4-5h7l4 5 1 1v4h-3M5 16H2m7 0h6M9 16a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm10 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z",
  wagon: "M2 16v-4l4-1 4-5h9l3 5v5h-3M5 16H2m7 0h6m-2-9v4h8M9 16a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm10 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z",
  suv: "M2 16v-5l3-1 3-5h10l4 6v5h-3M5 16H2m7 0h6M9 16a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm10 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z",
  large: "M2 16v-6l3-1 2-4h11l4 4v7h-3M5 16H2m7 0h6M9 16a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm10 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z",
  van: "M2 16V9l3-4h14l3 3v8h-3M5 16H2m7 0h6m-6-9v4h12m-5-4v4M9 16a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm10 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z",
} as const;

export function Icon({ name, ...props }: SVGProps<SVGSVGElement> & { name: keyof typeof paths }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}><path d={paths[name]}/></svg>;
}

export function Mark() {
  return <svg className="brand-mark" width="38" height="38" viewBox="0 0 38 38" fill="currentColor" aria-hidden="true">
    <path d="M0 32 13 6h6L6 32zm10 0L23 6h6L16 32zm10 0 7-14h11l-2.5 5h-5L26 32z"/>
  </svg>;
}
