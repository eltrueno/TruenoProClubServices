import { readFile } from "node:fs/promises"
import { resolve } from "node:path"
import type { APIRoute, GetStaticPaths } from "astro"

/** Las imágenes que comparte con accounts (de su `public/`): una sola copia de cada una */
const FILES: Record<string, string> = {
    "clubs/city.webp": "image/webp",
    "clubs/united.svg": "image/svg+xml",
}

export const getStaticPaths: GetStaticPaths = () => Object.keys(FILES).map((file) => ({ params: { file } }))

export const GET: APIRoute = async ({ params }) =>
    // Astro siempre corre desde la carpeta de la app
    new Response(new Uint8Array(await readFile(resolve("../accounts-front/public", params.file!))), { headers: { "content-type": FILES[params.file!] } })
