import type { APIRoute } from "astro"
import { SITE_URL } from "../config/site"

/** Solo la portada: los anuncios caducan y son de personas, no van a los buscadores */
export const GET: APIRoute = () => new Response(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
    <url><loc>${SITE_URL}/</loc></url>
</urlset>
`, { headers: { "content-type": "application/xml; charset=utf-8" } })
