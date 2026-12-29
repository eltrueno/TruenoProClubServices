import type { APIRoute } from "astro"
import { offlineWorker } from "@trueno-proclub-services/ui/lib/offline"
import { CLUB } from "@/config/club"

/** Service worker de la web: solo para la página de «no conseguimos conectar» (ver offline.ts). No guarda nada en caché */
export const GET: APIRoute = () => new Response(
    `self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
${offlineWorker({ name: `la web de ${CLUB.name}`, site: CLUB.id, from: CLUB.colors.primary, to: CLUB.colors.primary })}`,
    { headers: { "content-type": "text/javascript; charset=utf-8" } },
)
