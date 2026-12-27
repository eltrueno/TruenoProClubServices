import type { LevelKey } from "./levels.js"

/**
 * Los dibujos de cada nivel, en SVG: el marco de una carta (3:4), el aro de un avatar y el escudo. Cada
 * nivel gana piezas sobre el anterior, no solo color. Son texto para que los usen igual las webs (como
 * imagen, sin nodos en la página) y las imágenes para compartir.
 */
interface Metal { light: string; base: string; dark: string; glint: string; deep: string }
const METAL: Record<LevelKey, Metal> = {
    bronze: { light: "#f4cba4", base: "#bd7643", dark: "#6e3b1c", glint: "#e3a778", deep: "#2c160a" },
    silver: { light: "#ffffff", base: "#b4c0cf", dark: "#667489", glint: "#eef3f9", deep: "#1b222d" },
    gold: { light: "#fff4c2", base: "#f0b32e", dark: "#96590a", glint: "#ffe48a", deep: "#332003" },
    elite: { light: "#efe7ff", base: "#9a6bff", dark: "#4320a3", glint: "#cbb0ff", deep: "#170a3d" },
    legend: { light: "#ffe9ad", base: "#f0442e", dark: "#7c0b1b", glint: "#ffb64a", deep: "#2b0308" },
    myth: { light: "#d2fbff", base: "#6f7cff", dark: "#1a1838", glint: "#ff9fe9", deep: "#07060f" },
}
const TIER: Record<LevelKey, number> = { bronze: 0, silver: 1, gold: 2, elite: 3, legend: 4, myth: 5 }

/** Color del nivel para textos, barras y resplandores (sobre fondo oscuro, `light`) */
export const levelColor = (key: LevelKey): { base: string; light: string; dark: string } => METAL[key]

const defs = (m: Metal) => `<defs>
<linearGradient id="m" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${m.light}"/><stop offset=".22" stop-color="${m.base}"/><stop offset=".45" stop-color="${m.dark}"/><stop offset=".62" stop-color="${m.glint}"/><stop offset=".8" stop-color="${m.base}"/><stop offset="1" stop-color="${m.dark}"/></linearGradient>
<linearGradient id="v" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${m.light}"/><stop offset=".5" stop-color="${m.base}"/><stop offset="1" stop-color="${m.dark}"/></linearGradient>
<linearGradient id="d" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${m.dark}"/><stop offset="1" stop-color="${m.deep}"/></linearGradient>
</defs>`
const svg = (w: number, h: number, m: Metal, body: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${defs(m)}${body}</svg>`

const W = 300
const H = 400
/** La pieza dibujada en la esquina de arriba a la izquierda, repetida en las cuatro */
const corners = (piece: string, scale = 1) =>
    [`translate(0 0)`, `translate(${W} 0) scale(-1 1)`, `translate(0 ${H}) scale(1 -1)`, `translate(${W} ${H}) scale(-1 -1)`].map((t) => `<g transform="${t} scale(${scale})">${piece}</g>`).join("")
/** La pieza de la izquierda, y su reflejo */
const sides = (piece: string, w = W) => `${piece}<g transform="translate(${w} 0) scale(-1 1)">${piece}</g>`
/** Hueco redondeado: el borde de fuera es recto y lo recorta la propia carta */
const band = (t: number, r: number) =>
    `<path fill="url(#m)" fill-rule="evenodd" d="M0 0H${W}V${H}H0ZM${t + r} ${t}A${r} ${r} 0 0 0 ${t} ${t + r}V${H - t - r}A${r} ${r} 0 0 0 ${t + r} ${H - t}H${W - t - r}A${r} ${r} 0 0 0 ${W - t} ${H - t - r}V${t + r}A${r} ${r} 0 0 0 ${W - t - r} ${t}Z"/>`
const line = (inset: number, r: number, color: string, width: number, opacity = 1) =>
    `<rect x="${inset}" y="${inset}" width="${W - inset * 2}" height="${H - inset * 2}" rx="${r}" fill="none" stroke="${color}" stroke-width="${width}" opacity="${opacity}"/>`

/** Piezas de las esquinas (sin repetir), según el nivel: planas en plata, con voluta en oro y talladas de élite en adelante */
function cornerPieces(m: Metal, tier: number): [piece: string, scale: number][] {
    const out: [string, number][] = []
    if (tier === 1) out.push([`<path d="M0 0H70L56 13H34Q13 13 13 34V56L0 70Z" fill="url(#v)" stroke="${m.deep}" stroke-width="1.2"/><path d="M5 52V22Q5 5 22 5H52" fill="none" stroke="${m.light}" stroke-width="1.6" opacity=".9"/>`, 0.85])
    if (tier === 2) out.push([`<path d="M0 0H98C80 3 74 14 56 15H38Q15 15 15 38V56C14 74 3 80 0 98Z" fill="url(#v)" stroke="${m.deep}" stroke-width="1.2"/>
<path d="M19 66C18 40 24 24 40 20 52 17 60 24 55 30 51 35 44 31 46 26M66 19C40 18 24 24 20 40 17 52 24 60 30 55 35 51 31 44 26 46" fill="none" stroke="${m.glint}" stroke-width="2.4" stroke-linecap="round"/>
<path d="M6 60V24Q6 6 24 6H60" fill="none" stroke="${m.light}" stroke-width="1.8"/>`, 0.72])
    if (tier >= 3) out.push([`<path d="M0 0H122L84 13H46L36 24 24 36 13 46V84L0 122Z" fill="url(#v)" stroke="${m.deep}" stroke-width="1.2"/>
<path d="M0 0L46 13 13 46Z" fill="${m.light}" opacity=".55"/><path d="M0 0H122L84 13H46Z" fill="${m.glint}" opacity=".45"/><path d="M0 0V122L13 84V46Z" fill="${m.dark}" opacity=".5"/>
<path d="M30 17L45 30 30 45 17 30Z" fill="url(#m)" stroke="${m.deep}" stroke-width="1.2"/><path d="M30 17L45 30H17Z" fill="${m.light}" opacity=".7"/>`, 0.68])
    if (tier >= 4) out.push([`<path d="M52 16L112 13 66 26ZM16 52L13 112 26 66Z" fill="${m.glint}" stroke="${m.deep}" stroke-width=".9"/>`, 0.68])
    return out
}

/** Marco de una carta de 300×400. Va encima de la carta, sin tapar nada de dentro */
export function levelFrameSvg(key: LevelKey): string {
    const m = METAL[key]
    const tier = TIER[key]
    const t = 6 + Math.min(tier, 3)
    let s = band(t, 19) + line(t + 0.6, 19, m.deep, 1.6, 0.75) + line(1.2, 22, m.light, 1.4, 0.55)
    if (tier >= 1) s += line(t + 5, 15, m.glint, 1.1, 0.75)

    for (const [piece, scale] of cornerPieces(m, tier)) s += corners(piece, scale)

    // Lados: una punta de cristal
    if (tier >= 3) s += sides(`<path d="M0 164L14 186V214L0 236Z" fill="url(#v)" stroke="${m.deep}" stroke-width="1.2"/><path d="M0 164L14 186 0 200Z" fill="${m.light}" opacity=".6"/>`)
    if (tier >= 4) s += sides(`<path d="M9 200L17 190 25 200 17 210Z" fill="${m.glint}" stroke="${m.deep}" stroke-width="1"/>`)

    // Abajo en el centro
    if (tier >= 2) s += `<path d="M150 400L112 400 128 391 150 384 172 391 188 400Z" fill="url(#v)" stroke="${m.deep}" stroke-width="1.2"/><path d="M150 383L158 391 150 399 142 391Z" fill="${m.light}" stroke="${m.deep}" stroke-width="1"/>`

    // Arriba en el centro: rombo en oro, gema con alas en élite, corona en leyenda
    if (tier === 2) s += `<path d="M150 0H104L124 9 140 12 150 20 160 12 176 9 196 0Z" fill="url(#v)" stroke="${m.deep}" stroke-width="1.2"/><path d="M150 2L159 10 150 18 141 10Z" fill="${m.light}" stroke="${m.deep}" stroke-width="1"/>`
    if (tier === 3) s += sides(`<path d="M136 0H76L100 10 134 20Z" fill="url(#v)" stroke="${m.deep}" stroke-width="1.2"/><path d="M136 0H76L100 10Z" fill="${m.light}" opacity=".4"/>`) +
        `<path d="M136 0H164L168 13 150 33 132 13Z" fill="url(#m)" stroke="${m.deep}" stroke-width="1.4"/><path d="M136 0L143 13 150 33 132 13ZM143 13H157L150 0Z" fill="${m.light}" opacity=".6"/>`
    if (tier >= 4) s += sides(`<path d="M128 2H54L86 11 122 22Z" fill="url(#v)" stroke="${m.deep}" stroke-width="1.2"/><path d="M118 18L78 14 98 23 122 29Z" fill="${m.glint}" stroke="${m.deep}" stroke-width="1"/>`) +
        `<path d="M118 5L126 34H174L182 5 166 18 150 1 134 18Z" fill="url(#v)" stroke="${m.deep}" stroke-width="1.6" stroke-linejoin="round"/><path d="M126 34H174L172 40H128Z" fill="${m.glint}" stroke="${m.deep}" stroke-width="1.2"/><path d="M150 14L157 23 150 32 143 23Z" fill="${m.light}" stroke="${m.deep}" stroke-width="1"/><circle cx="132" cy="27" r="2.6" fill="${m.light}"/><circle cx="168" cy="27" r="2.6" fill="${m.light}"/>`
    return svg(W, H, m, s)
}

/** Aro de un avatar redondo, de 100×100: la foto ocupa el 76 % del centro (LEVEL_RING_PHOTO) */
export const LEVEL_RING_PHOTO = 0.76
export function levelRingSvg(key: LevelKey): string {
    const m = METAL[key]
    const tier = TIER[key]
    const spin = (n: number, from: number, piece: string) => Array.from({ length: n }, (_, i) => `<g transform="rotate(${from + (360 / n) * i} 50 50)">${piece}</g>`).join("")
    let s = `<circle cx="50" cy="50" r="41.5" fill="none" stroke="url(#m)" stroke-width="7"/><circle cx="50" cy="50" r="38.2" fill="none" stroke="${m.deep}" stroke-width="1" opacity=".8"/><circle cx="50" cy="50" r="44.6" fill="none" stroke="${m.light}" stroke-width=".8" opacity=".6"/>`
    if (tier >= 1) s += `<circle cx="50" cy="50" r="41.5" fill="none" stroke="${m.deep}" stroke-width=".9" opacity=".55"/>`
    if (tier >= 2) s += spin(4, 45, `<path d="M50 2L55 8.5 50 15 45 8.5Z" fill="url(#v)" stroke="${m.deep}" stroke-width=".9"/>`)
    if (tier >= 3) s += spin(2, 90, `<path d="M50 0L57 9 53 14H47L43 9Z" fill="url(#v)" stroke="${m.deep}" stroke-width=".9"/><path d="M50 0L43 9H50Z" fill="${m.light}" opacity=".7"/>`)
    if (tier === 3) s += `<path d="M42 1H58L61 8 50 19 39 8Z" fill="url(#m)" stroke="${m.deep}" stroke-width="1"/><path d="M42 1L46 8 50 19 39 8Z" fill="${m.light}" opacity=".6"/>`
    if (tier >= 4) s += `<path d="M32 1L37 17H63L68 1 59 8 50 -1 41 8Z" fill="url(#v)" stroke="${m.deep}" stroke-width="1.1" stroke-linejoin="round"/><path d="M50 6L54 11 50 16 46 11Z" fill="${m.light}" stroke="${m.deep}" stroke-width=".7"/>`
    return svg(100, 100, m, s)
}

const SYMBOL: Record<LevelKey, (m: Metal) => string> = {
    bronze: (m) => `<path d="M14 21L24 28 34 21V26L24 33 14 26Z" fill="${m.light}"/>`,
    silver: (m) => `<path d="M14 16L24 23 34 16V21L24 28 14 21ZM14 25L24 32 34 25V30L24 37 14 30Z" fill="${m.light}"/>`,
    gold: (m) => `<path d="M24 12L27.3 19.7 35.6 20.4 29.3 25.9 31.2 34 24 29.7 16.8 34 18.7 25.9 12.4 20.4 20.7 19.7Z" fill="${m.light}"/>`,
    elite: (m) => `<path d="M17 14H31L36 21 24 36 12 21Z" fill="${m.base}" stroke="${m.light}" stroke-width="1.5" stroke-linejoin="round"/><path d="M17 14L20 21 24 36 12 21ZM20 21H28L24 14Z" fill="${m.light}"/>`,
    legend: (m) => `<path d="M11 16L15 32H33L37 16 30 22 24 12 18 22Z" fill="${m.glint}" stroke="${m.light}" stroke-width="1.2" stroke-linejoin="round"/><path d="M15 34H33V37H15Z" fill="${m.light}"/>`,
    myth: (m) => `<path d="M24 9L27 20 38 23 27 26 24 38 21 26 10 23 21 20Z" fill="${m.light}"/><circle cx="24" cy="23" r="3.2" fill="${m.glint}"/>`,
}
/** Escudo del nivel, de 48×48: junto al nombre, o donde no cabe el marco */
export function levelBadgeSvg(key: LevelKey): string {
    const m = METAL[key]
    return svg(48, 48, m, `<path d="M24 1.5L43 8V25C43 36 34 43 24 47 14 43 5 36 5 25V8Z" fill="url(#m)" stroke="${m.deep}" stroke-width="1"/><path d="M24 6L39 11V25C39 33.5 32 39 24 42.5 16 39 9 33.5 9 25V11Z" fill="url(#d)" stroke="${m.light}" stroke-width=".7" stroke-opacity=".6"/>${SYMBOL[key](m)}`)
}

/**
 * Marco para una caja de cualquier proporción (la cabecera de la ficha…): va con `border-image`, que deja las
 * esquinas como son y estira solo los lados. LEVEL_EDGE_SLICE es lo que ocupa cada esquina de los 220.
 */
export const LEVEL_EDGE_SLICE = 90
export function levelEdgeSvg(key: LevelKey): string {
    const m = METAL[key]
    const tier = TIER[key]
    const S = 220
    const t = 6 + Math.min(tier, 3)
    const box = (inset: number, r: number, color: string, width: number, opacity: number) =>
        `<rect x="${inset}" y="${inset}" width="${S - inset * 2}" height="${S - inset * 2}" rx="${r}" fill="none" stroke="${color}" stroke-width="${width}" opacity="${opacity}"/>`
    // Sin degradado en diagonal: al estirar los lados se vería el corte con las esquinas
    let s = box(t / 2, 22, m.base, t, 1) + box(t * 0.72, 20, m.dark, t * 0.4, 0.8) + box(t + 0.6, 19, m.deep, 1.6, 0.75) + box(1.2, 22, m.light, 1.4, 0.7)
    if (tier >= 1) s += box(t + 5, 15, m.glint, 1.1, 0.75)
    const at = ["", `translate(${S} 0) scale(-1 1)`, `translate(0 ${S}) scale(1 -1)`, `translate(${S} ${S}) scale(-1 -1)`]
    for (const [piece, scale] of cornerPieces(m, tier)) s += at.map((a) => `<g transform="${a} scale(${scale})">${piece}</g>`).join("")
    return svg(S, S, m, s)
}

/** Marco de una foto pequeña casi cuadrada (100×117): más grueso, y solo con lo que se distingue a ese tamaño */
export function levelTileSvg(key: LevelKey): string {
    const m = METAL[key]
    const tier = TIER[key]
    const [w, h] = [100, 117]
    const four = (piece: string) => ["", `translate(${w} 0) scale(-1 1)`, `translate(0 ${h}) scale(1 -1)`, `translate(${w} ${h}) scale(-1 -1)`].map((t) => `<g transform="${t}">${piece}</g>`).join("")
    let s = `<path fill="url(#m)" fill-rule="evenodd" d="M0 0H${w}V${h}H0ZM18 7A11 11 0 0 0 7 18V${h - 18}A11 11 0 0 0 18 ${h - 7}H${w - 18}A11 11 0 0 0 ${w - 7} ${h - 18}V18A11 11 0 0 0 ${w - 18} 7Z"/>` +
        `<rect x="7" y="7" width="${w - 14}" height="${h - 14}" rx="11" fill="none" stroke="${m.deep}" stroke-width="1.6" opacity=".8"/>`
    if (tier >= 1) s += four(`<path d="M0 0H${tier >= 3 ? 44 : 32}L${tier >= 3 ? 26 : 22} 9H18Q9 9 9 18V${tier >= 3 ? 26 : 22}L0 ${tier >= 3 ? 44 : 32}Z" fill="url(#v)" stroke="${m.deep}" stroke-width="1.2"/>`)
    if (tier >= 2) s += four(`<path d="M12 4L20 12 12 20 4 12Z" fill="${m.light}" stroke="${m.deep}" stroke-width="1.2"/>`)
    if (tier === 3) s += `<path d="M38 0H62L66 8 50 21 34 8Z" fill="url(#m)" stroke="${m.deep}" stroke-width="1.4"/><path d="M38 0L44 8 50 21 34 8Z" fill="${m.light}" opacity=".6"/>`
    if (tier >= 4) s += `<path d="M30 1L35 21H65L70 1 59 10 50 -1 41 10Z" fill="url(#v)" stroke="${m.deep}" stroke-width="1.6" stroke-linejoin="round"/>`
    return svg(w, h, m, s).replace("<svg ", `<svg preserveAspectRatio="none" `)
}

const DRAW = { frame: levelFrameSvg, ring: levelRingSvg, badge: levelBadgeSvg, edge: levelEdgeSvg, tile: levelTileSvg }
export type LevelArtKind = keyof typeof DRAW
export const LEVEL_ART_KINDS = Object.keys(DRAW) as LevelArtKind[]
export const levelArtSvg = (kind: LevelArtKind, key: LevelKey): string => DRAW[kind](key)
const urls = new Map<string, string>()
/** El dibujo como imagen (`<img src>`): uno por nivel, y el navegador lo pinta una vez y lo reutiliza */
export function levelArtUrl(kind: LevelArtKind, key: LevelKey): string {
    const id = `${kind}-${key}`
    let url = urls.get(id)
    if (!url) urls.set(id, (url = `data:image/svg+xml,${encodeURIComponent(DRAW[kind](key))}`))
    return url
}
