import path from "node:path"
import sharp from "sharp"
import { CLUB } from "@/config/club"

/**
 * Imágenes para las vistas previas de enlaces (og:image / twitter:image), generadas en el build
 * con el escudo y los colores de config/club.ts, así que cada club tiene las suyas. El estilo es el
 * de la web (como la cabecera de la ficha): banda oscura con luces del color del club, las líneas de
 * un campo muy suaves, el escudo a la izquierda con un halo y el texto a la derecha.
 * - la general (/og.png): «Clubes Pro · EA SPORTS FC», el nombre del club en grande y «Web oficial»;
 * - la de una página (/og/<página>.png): el club arriba, el nombre de la página en grande y una línea
 *   que cuenta qué hay en ella.
 * Abajo, el dominio (y la ruta) y una franja del color del club.
 * PNG y no WebP: WhatsApp y LinkedIn no enseñan vistas previas con WebP.
 * Sin fuentes propias: el SVG lo pinta librsvg con las del sistema (Segoe UI en Windows, DejaVu Sans
 * en los runners Linux de GitHub, más ancha: los tamaños se calculan con su ancho).
 */

// Si cambian, actualizar og:image:width/height en SeoHead.astro
export const OG_WIDTH = 1200
export const OG_HEIGHT = 630

type Overlay = Parameters<ReturnType<typeof sharp>["composite"]>[0][number]

const MARGIN = 80
const LOGO_HEIGHT = 360
const GAP = 64
const FONT = "'Segoe UI', 'DejaVu Sans', Arial, sans-serif"
const BASE = "#0b0c10"

/**
 * El escudo (ruta de public/; el build corre en apps/web) a `height` px de alto. Si es de un solo
 * color (`logoMono`, el granate de United), en blanco: en su color se perdía sobre el halo del club
 */
const logo = async (height: number) => {
    const resized = sharp(path.join(process.cwd(), "public", CLUB.logo)).resize({ height, fit: "inside" }).ensureAlpha()
    if (!CLUB.logoMono) return resized.png().toBuffer({ resolveWithObject: true })
    const { data: alpha, info } = await resized.clone().extractChannel("alpha").raw().toBuffer({ resolveWithObject: true })
    return sharp({ create: { width: info.width, height: info.height, channels: 3, background: "#ffffff" } })
        .joinChannel(alpha, { raw: { width: info.width, height: info.height, channels: 1 } })
        .png()
        .toBuffer({ resolveWithObject: true })
}

const escapeXml = (text: string) => text.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`)

/** Ancho aproximado de un texto en negrita (~0,64 em por carácter con DejaVu Sans) */
const fitSize = (text: string, width: number, max: number, perChar = 0.64) =>
    Math.round(Math.min(max, width / (Math.max(text.length, 1) * perChar)))

/** Parte un nombre en dos líneas por el espacio más centrado si en una no cabe a `min` px */
const splitLines = (text: string, width: number, min: number): string[] => {
    if (fitSize(text, width, 999) >= min || !text.includes(" ")) return [text]
    const spaces = [...text.matchAll(/ /g)].map((m) => m.index!)
    const cut = spaces.reduce((best, i) => (Math.abs(i - text.length / 2) < Math.abs(best - text.length / 2) ? i : best))
    return [text.slice(0, cut), text.slice(cut + 1)]
}

/** Mezcla un color hex con blanco (librsvg no entiende color-mix) */
const mixWithWhite = (hex: string, amount: number) => {
    const n = parseInt(hex.replace("#", ""), 16)
    const ch = (shift: number) => Math.round(((n >> shift) & 255) * (1 - amount) + 255 * amount)
    return `rgb(${ch(16)}, ${ch(8)}, ${ch(0)})`
}

const host = () => CLUB.siteUrl.replace(/^https?:\/\//, "").replace(/\/+$/, "")

/** Fondo: base oscura, luces del color del club, líneas del campo y la franja de abajo */
const background = () => {
    const p = CLUB.colors.primary
    const W = OG_WIDTH, H = OG_HEIGHT
    return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
        <defs>
            <linearGradient id="base" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stop-color="${p}" stop-opacity="0.28"/>
                <stop offset="0.55" stop-color="${BASE}" stop-opacity="0"/>
            </linearGradient>
            <radialGradient id="glowA" cx="0.95" cy="0" r="0.75">
                <stop offset="0" stop-color="${p}" stop-opacity="0.75"/>
                <stop offset="1" stop-color="${p}" stop-opacity="0"/>
            </radialGradient>
            <radialGradient id="glowB" cx="0.05" cy="1" r="0.6">
                <stop offset="0" stop-color="${p}" stop-opacity="0.4"/>
                <stop offset="1" stop-color="${p}" stop-opacity="0"/>
            </radialGradient>
            <radialGradient id="halo" cx="0.5" cy="0.5" r="0.5">
                <stop offset="0" stop-color="${p}" stop-opacity="0.65"/>
                <stop offset="1" stop-color="${p}" stop-opacity="0"/>
            </radialGradient>
        </defs>
        <rect width="${W}" height="${H}" fill="${BASE}"/>
        <rect width="${W}" height="${H}" fill="url(#base)"/>
        <rect width="${W}" height="${H}" fill="url(#glowA)"/>
        <rect width="${W}" height="${H}" fill="url(#glowB)"/>
        <!-- Medio campo, muy suave, a la derecha -->
        <g fill="none" stroke="#fff" stroke-opacity="0.06" stroke-width="3">
            <line x1="${W - 230}" y1="0" x2="${W - 230}" y2="${H}"/>
            <circle cx="${W - 230}" cy="${H / 2}" r="150"/>
            <circle cx="${W - 230}" cy="${H / 2}" r="6" fill="#fff" fill-opacity="0.06"/>
            <rect x="24" y="24" width="${W - 48}" height="${H - 48}" rx="28"/>
        </g>
        <!-- Halo detrás del escudo -->
        <circle cx="${MARGIN + LOGO_HEIGHT * 0.37}" cy="${H / 2}" r="${LOGO_HEIGHT * 0.72}" fill="url(#halo)"/>
        <rect x="0" y="${H - 10}" width="${W}" height="10" fill="${p}"/>
    </svg>`)
}

/** Texto: antetítulo, título (una o dos líneas), subtítulo y el pie con el dominio */
const textLayer = (opts: { textX: number; kicker: string; title: string; subtitle: string; footer: string }) => {
    const { textX, kicker, title, subtitle, footer } = opts
    const width = OG_WIDTH - textX - MARGIN
    const lines = splitLines(title, width, 84)
    const size = Math.min(...lines.map((l) => fitSize(l, width, lines.length > 1 ? 104 : 116)))
    const lineHeight = Math.round(size * 0.98)
    const blockHeight = 34 + 26 + lines.length * lineHeight + 22 + 34
    let y = Math.round((OG_HEIGHT - blockHeight) / 2) + 24
    const kickerY = y
    y += 26 + size * 0.82
    const titleYs = lines.map((_, i) => Math.round(y + i * lineHeight))
    const subtitleY = titleYs[titleYs.length - 1] + 62
    const subtitleSize = fitSize(subtitle, width, 34, 0.55)
    // Antetítulo en el color del club aclarado, para que se lea sobre lo oscuro
    const accent = mixWithWhite(CLUB.colors.primary, 0.45)
    return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${OG_WIDTH}" height="${OG_HEIGHT}">
        <rect x="${textX}" y="${kickerY - 22}" width="44" height="6" rx="3" fill="${CLUB.colors.primary}"/>
        <text x="${textX + 60}" y="${kickerY - 12}" font-family="${FONT}" font-size="24" font-weight="800" letter-spacing="5" fill="${accent}" fill-opacity="0.95">${escapeXml(kicker.toUpperCase())}</text>
        ${lines.map((l, i) => `<text x="${textX - 4}" y="${titleYs[i]}" font-family="${FONT}" font-size="${size}" font-weight="900" letter-spacing="-2" fill="#fff">${escapeXml(l)}</text>`).join("")}
        <text x="${textX}" y="${subtitleY}" font-family="${FONT}" font-size="${subtitleSize}" font-weight="500" fill="#fff" fill-opacity="0.72">${escapeXml(subtitle)}</text>
        <text x="${OG_WIDTH - MARGIN}" y="${OG_HEIGHT - 52}" text-anchor="end" font-family="${FONT}" font-size="24" font-weight="700" fill="#fff" fill-opacity="0.55">${escapeXml(footer)}</text>
    </svg>`)
}

const render = async (opts: { kicker: string; title: string; subtitle: string; footer: string }) => {
    const { data, info } = await logo(LOGO_HEIGHT)
    const layers: Overlay[] = [
        { input: background(), left: 0, top: 0 },
        { input: data, left: MARGIN, top: Math.round((OG_HEIGHT - info.height) / 2) },
        { input: textLayer({ ...opts, textX: MARGIN + info.width + GAP }), left: 0, top: 0 },
    ]
    return sharp({ create: { width: OG_WIDTH, height: OG_HEIGHT, channels: 4, background: BASE } })
        .composite(layers)
        .png({ compressionLevel: 9 })
        .toBuffer()
}

/**
 * Iconos del escudo en PNG: el favicon (transparente, en su color) y el de iOS (180 px, opaco: iOS
 * pinta de negro lo transparente), sobre el fondo oscuro de las imágenes, y en blanco si es de un color
 */
export async function renderIcon(size: number, opaque: boolean): Promise<Buffer> {
    const pad = opaque ? Math.round(size * 0.14) : 0
    const inner = size - pad * 2
    const file = sharp(path.join(process.cwd(), "public", CLUB.logo)).resize({ width: inner, height: inner, fit: "inside" })
    if (!opaque) {
        return file.png().toBuffer().then((buf) =>
            sharp(buf).resize({ width: size, height: size, fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png({ compressionLevel: 9 }).toBuffer())
    }
    const { data } = await logo(inner)
    return sharp({ create: { width: size, height: size, channels: 4, background: BASE } })
        .composite([{ input: data, gravity: "center" }])
        .png({ compressionLevel: 9 })
        .toBuffer()
}

/** La general: el club en grande */
export const renderClubOgImage = () =>
    render({ kicker: "Clubes Pro · EA SPORTS FC", title: CLUB.name, subtitle: "Web oficial: partidos, plantilla y estadísticas", footer: host() })

/** La de una página: su nombre en grande y qué hay en ella */
export const renderPageOgImage = (page: string, title: string, subtitle: string) =>
    render({ kicker: CLUB.name, title, subtitle, footer: `${host()}/${page}` })
