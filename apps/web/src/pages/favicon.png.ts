import type { APIRoute } from "astro"
import { renderIcon } from "@/lib/ogImage"

/** Favicon en PNG (Google no enseña los SVG ni siempre los WebP), generado en el build */
export const GET: APIRoute = async () =>
    new Response(new Uint8Array(await renderIcon(96, false)), { headers: { "Content-Type": "image/png" } })
