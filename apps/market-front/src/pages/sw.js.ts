import type { APIRoute } from "astro"
import { offlineWorker } from "@trueno-proclub-services/ui/lib/offline"
import { BRAND } from "../config/site"

/** Service worker: solo para la página de «no conseguimos conectar» (ver offline.ts). No guarda nada en caché */
export const GET: APIRoute = () => new Response(
    `self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
${offlineWorker({ name: "el mercado de Casemuro", site: "market", from: BRAND.from, to: BRAND.to })}`,
    { headers: { "content-type": "text/javascript; charset=utf-8" } },
)
