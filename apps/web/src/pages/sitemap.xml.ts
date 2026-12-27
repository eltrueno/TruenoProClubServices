import type { APIRoute } from "astro";
import { CLUB } from "../config/club";
import { buildRoster } from "../lib/buildData";
import { playerPagePath } from "../lib/playerSlug";

const pages = [
    { path: "", priority: "1.00" },
    { path: "plantilla", priority: "0.80" },
    { path: "partidos", priority: "0.80" },
    { path: "totw", priority: "0.80" },
];

export const GET: APIRoute = async () => {
    const baseUrl = CLUB.siteUrl.replace(/\/+$/, "");

    // Y la página propia de cada jugador habitual
    const players = ((await buildRoster()) ?? []).flatMap((p) => (p.slug ? [{ path: playerPagePath(p.slug).slice(1), priority: "0.60" }] : []));

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[...pages, ...players]
    .map(
        (page) => `    <url>
        <loc>${baseUrl}${page.path ? `/${page.path}` : "/"}</loc>
        <priority>${page.priority}</priority>
    </url>`
    )
    .join("\n")}
</urlset>`;

    return new Response(xml, {
        headers: {
            "Content-Type": "application/xml; charset=utf-8",
        },
    });
};
