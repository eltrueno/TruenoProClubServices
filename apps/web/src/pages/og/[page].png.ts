import type { APIRoute, GetStaticPaths } from "astro"
import { renderPageOgImage } from "@/lib/ogImage"

/**
 * Imagen para compartir de cada página indexable (/og/plantilla.png…; ver lib/ogImage.ts). La
 * página la usa con `ogImage="/og/<página>.png"` en el Layout.
 */
export const OG_PAGES = {
    plantilla: { title: "Plantilla", subtitle: "Todos los jugadores y sus números" },
    partidos: { title: "Partidos", subtitle: "Resultados, goleadores y estadísticas de cada partido" },
    ranking: { title: "Ranking", subtitle: "Pichichi, Mariscal, Zamora y más, del mes y de la temporada" },
    totm: { title: "TOTM del derbi", subtitle: "El once del mes, contando solo los derbis" },
} as const

export const getStaticPaths = (() =>
    Object.entries(OG_PAGES).map(([page, meta]) => ({ params: { page }, props: meta }))) satisfies GetStaticPaths

export const GET: APIRoute = async ({ params, props }) =>
    new Response(new Uint8Array(await renderPageOgImage(params.page as string, props.title as string, props.subtitle as string)), {
        headers: { "Content-Type": "image/png" },
    })
