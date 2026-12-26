import type { APIRoute } from "astro"
import { CLUB, OTHER_CLUBS } from "@/config/club"

/**
 * Lo público del club para otros servicios, generado en el build desde config/club.ts (una sola
 * fuente): el api lo lee para las vistas previas de fichas y partidos (/share/…, /og/…) y así no
 * repite nombre, colores ni escudos. Las rutas de los escudos van absolutas.
 */
const absolute = (base: string, file: string) => (file.startsWith("http") ? file : `${base.replace(/\/+$/, "")}${file}`)

export const GET: APIRoute = () =>
    new Response(
        JSON.stringify({
            id: CLUB.id,
            name: CLUB.name,
            siteUrl: CLUB.siteUrl,
            primary: CLUB.colors.primary,
            logo: absolute(CLUB.siteUrl, CLUB.logo),
            logoMono: Boolean(CLUB.logoMono),
            // Los demás clubes de la comunidad: el escudo del rival en el derbi
            otherClubs: OTHER_CLUBS.map((c) => ({
                id: c.id,
                name: c.name,
                primary: c.colors.primary,
                logo: absolute(c.webUrl, c.logo),
                logoMono: Boolean(c.logoMono),
            })),
        }),
        { headers: { "Content-Type": "application/json; charset=utf-8" } }
    )
