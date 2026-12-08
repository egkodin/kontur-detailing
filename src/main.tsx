import { createRoot } from "react-dom/client";
import { Calculator } from "./calculator.tsx";
import { Cabinet } from "./cabinet.tsx";
import "./style.css";

const path = window.location.pathname.replace(/\/$/, "");
const publicDemo = import.meta.env.MODE === "pages";
if (!publicDemo && /^\/studio\/[a-z0-9-]+$/.test(path)) {
  document.querySelector<HTMLLinkElement>('link[rel="manifest"]')!.href = path + "/manifest.webmanifest";
}
createRoot(document.getElementById("root")!).render(
  publicDemo ? <Calculator slug="kontur" publicDemo/> :
  path === "/owner" || path === "/admin" ? <Cabinet role={path === "/admin" ? "admin" : "owner"}/> :
    <Calculator slug={path.startsWith("/studio/") ? path.split("/")[2] : "kontur"}/>,
);
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  const worker = publicDemo ? import.meta.env.BASE_URL + "demo-sw.js" : "/sw.js";
  navigator.serviceWorker.register(worker).catch((error) => console.warn("PWA: service worker unavailable", error.name));
}
