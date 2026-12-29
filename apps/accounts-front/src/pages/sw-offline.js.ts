import type { APIRoute } from "astro"
import { offlineWorker } from "@trueno-proclub-services/ui/lib/offline"
import { BRAND } from "../config/site"

/** La página de «no conseguimos conectar», para el service worker de las notificaciones (public/sw.js, que lo importa) */
export const GET: APIRoute = () => new Response(
    offlineWorker({ name: "la web de Casemuro", site: "accounts", from: BRAND.from, to: BRAND.to }),
    { headers: { "content-type": "text/javascript; charset=utf-8" } },
)
