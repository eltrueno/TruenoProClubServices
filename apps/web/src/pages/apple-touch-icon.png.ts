import type { APIRoute } from "astro"
import { renderIcon } from "@/lib/ogImage"

/** Icono de «Añadir a pantalla de inicio» en iOS (180 px, opaco), generado en el build */
export const GET: APIRoute = async () =>
    new Response(new Uint8Array(await renderIcon(180, true)), { headers: { "Content-Type": "image/png" } })
