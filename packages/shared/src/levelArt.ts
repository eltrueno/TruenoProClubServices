import { YEAR_DIGITS } from "./backgroundKit.js"
import { SPECIAL_FRAME_KEYS, type FrameKey, type LevelKey, type SpecialFrameKey } from "./levels.js"

/**
 * Los dibujos de cada nivel, en SVG: el marco de una carta (3:4), el aro de un avatar y el escudo. Cada
 * nivel gana piezas sobre el anterior, no solo color. Son texto para que los usen igual las webs (como
 * imagen, sin nodos en la página) y las imágenes para compartir. Al final, los marcos que no van con el nivel.
 */
interface Metal { light: string; base: string; dark: string; glint: string; deep: string }
const METAL: Record<FrameKey, Metal> = {
    bronze: { light: "#f4cba4", base: "#bd7643", dark: "#6e3b1c", glint: "#e3a778", deep: "#2c160a" },
    silver: { light: "#ffffff", base: "#b4c0cf", dark: "#667489", glint: "#eef3f9", deep: "#1b222d" },
    gold: { light: "#fff4c2", base: "#f0b32e", dark: "#96590a", glint: "#ffe48a", deep: "#332003" },
    elite: { light: "#efe7ff", base: "#9a6bff", dark: "#4320a3", glint: "#cbb0ff", deep: "#170a3d" },
    legend: { light: "#ffe9ad", base: "#f0442e", dark: "#7c0b1b", glint: "#ffb64a", deep: "#2b0308" },
    myth: { light: "#d2fbff", base: "#6f7cff", dark: "#1a1838", glint: "#ff9fe9", deep: "#07060f" },
    wreath: { light: "#fff0b8", base: "#d9a22f", dark: "#7a4c08", glint: "#ffe08a", deep: "#2f1d02" },
    ice: { light: "#f2feff", base: "#8fdcf5", dark: "#2a7fb0", glint: "#c9f3ff", deep: "#06283d" },
    barbedWire: { light: "#f3f5f8", base: "#a9b2be", dark: "#4a1013", glint: "#d6dbe2", deep: "#1d0507" },
    year2026: { light: "#ffeebc", base: "#e2ab3d", dark: "#0f5358", glint: "#ffd77a", deep: "#04191e" },
    monthPlayer: { light: "#e6efff", base: "#2f74ff", dark: "#0a2a80", glint: "#8fb8ff", deep: "#070b16" },
    derbyEleven: { light: "#fff2bf", base: "#dca02a", dark: "#6a4006", glint: "#ffd566", deep: "#0a090b" },
}
const TIER: Record<LevelKey, number> = { bronze: 0, silver: 1, gold: 2, elite: 3, legend: 4, myth: 5 }

/** Color del nivel o del marco para textos, barras y resplandores (sobre fondo oscuro, `light`) */
export const levelColor = (key: FrameKey): { base: string; light: string; dark: string } => METAL[key]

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
export function levelFrameSvg(key: FrameKey): string {
    if (isSpecial(key)) return SPECIAL[key].frame(METAL[key])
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
const spin = (n: number, from: number, piece: string) => Array.from({ length: n }, (_, i) => `<g transform="rotate(${from + (360 / n) * i} 50 50)">${piece}</g>`).join("")
export function levelRingSvg(key: FrameKey): string {
    if (isSpecial(key)) return SPECIAL[key].ring(METAL[key])
    const m = METAL[key]
    const tier = TIER[key]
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
export function levelEdgeSvg(key: FrameKey): string {
    if (isSpecial(key)) return SPECIAL[key].edge(METAL[key])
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

const stretch = (s: string) => s.replace("<svg ", `<svg preserveAspectRatio="none" `)
/** Marco de una foto pequeña casi cuadrada (100×117): más grueso, y solo con lo que se distingue a ese tamaño */
export function levelTileSvg(key: FrameKey): string {
    if (isSpecial(key)) return stretch(SPECIAL[key].tile(METAL[key]))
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
    return stretch(svg(w, h, m, s))
}

// ── Los que no van con el nivel: laurel, hielo, alambrada, el del año y el del jugador del mes ──
const isSpecial = (key: FrameKey): key is SpecialFrameKey => (SPECIAL_FRAME_KEYS as readonly string[]).includes(key)

/** Una pieza de esquina repetida en las cuatro de una caja de w×h */
const four = (w: number, h: number, piece: string) =>
    ["", `translate(${w} 0) scale(-1 1)`, `translate(0 ${h}) scale(1 -1)`, `translate(${w} ${h}) scale(-1 -1)`].map((t) => `<g transform="${t}">${piece}</g>`).join("")
/** La misma pieza en los dos lados de la esquina: hacia abajo y hacia la derecha */
const both = (piece: string) => `${piece}<g transform="matrix(0 1 1 0 0 0)">${piece}</g>`
const boxed = (w: number, h: number, t: number, r: number, m: Metal) =>
    `<path fill="${m.base}" fill-rule="evenodd" d="M0 0H${w}V${h}H0ZM${t + r} ${t}A${r} ${r} 0 0 0 ${t} ${t + r}V${h - t - r}A${r} ${r} 0 0 0 ${t + r} ${h - t}H${w - t - r}A${r} ${r} 0 0 0 ${w - t} ${h - t - r}V${t + r}A${r} ${r} 0 0 0 ${w - t - r} ${t}Z"/>` +
    [[t, r, m.deep, 1.4], [1, r + t / 2, m.light, 1.4]].map(([i, rx, c, sw]) => `<rect x="${i}" y="${i}" width="${w - Number(i) * 2}" height="${h - Number(i) * 2}" rx="${rx}" fill="none" stroke="${c}" stroke-width="${sw}" opacity=".8"/>`).join("")

/** Hojas a lo largo de un lado, hasta `reach` */
function leaves(m: Metal, reach: number, size: number, from = size * 0.9): string {
    let out = ""
    for (let y = from; y + size * 0.6 <= reach; y += size * 0.78)
        for (const tilt of [38, -14]) out += `<path transform="translate(${size * 0.24} ${y.toFixed(1)}) rotate(${tilt}) scale(${(size / 24).toFixed(2)})" d="M0 -3C8 -1 9 11 0 21-9 11-8 -1 0 -3Z" fill="url(#v)" stroke="${m.deep}" stroke-width="1.3"/>`
    return out
}
const iceShards = (m: Metal) =>
    `<path d="M0 0H84L58 12 40 11 30 27 13 34 11 54 0 90Z" fill="url(#v)" stroke="${m.deep}" stroke-width="1"/><path d="M0 0H84L40 11Z" fill="${m.light}" opacity=".75"/><path d="M0 0L30 27 13 34Z" fill="#fff" opacity=".55"/><path d="M0 0L13 34 11 54 0 90Z" fill="${m.dark}" opacity=".35"/>`
/** Alambre recto con su trenza y púas cada `every`, hacia abajo */
function wire(m: Metal, x: number, to: number, every: number, k = 1): string {
    let twist = ""
    for (let y = 0; y < to; y += 7 * k) twist += `M${x - 2.4 * k} ${y}l${4.8 * k} ${3.5 * k}`
    let barbs = ""
    for (let y = every * 0.8; y < to - 4 * k; y += every) barbs += `M${x - 9 * k} ${y - 5 * k}L${x + 9 * k} ${y + 5 * k}M${x - 9 * k} ${y + 5 * k}L${x + 9 * k} ${y - 5 * k}M${x - 4 * k} ${y}H${x + 4 * k}`
    const line = (color: string, extra: number) => `<g fill="none" stroke="${color}" stroke-linecap="round"><path d="M${x} 0V${to}" stroke-width="${(3.4 + extra) * k}"/><path d="${barbs}" stroke-width="${(2.4 + extra) * k}"/></g>`
    return line(m.deep, 2) + line(m.base, 0) + `<path d="${twist}" stroke="${m.light}" stroke-width="${1.2 * k}"/>`
}

const star = (m: Metal, cx: number, cy: number, r: number, width = 1.4) =>
    `<path d="M${Array.from({ length: 10 }, (_, i) => {
        const a = (Math.PI / 5) * i - Math.PI / 2, k = i % 2 ? r * 0.45 : r
        return `${(cx + k * Math.cos(a)).toFixed(1)} ${(cy + k * Math.sin(a)).toFixed(1)}`
    }).join("L")}Z" fill="${m.light}" stroke="${m.deep}" stroke-width="${width}" stroke-linejoin="round"/>`
/** Corte en ángulo de la esquina, con su filo claro y una raya paralela */
const slash = (m: Metal) =>
    `<path d="M0 0H104L90 13H44L13 44V90L0 104Z" fill="${m.base}" stroke="${m.deep}" stroke-width="1.2"/><path d="M0 0H104L99.5 4H42L4 42V99.5L0 104Z" fill="${m.glint}"/><path d="M44 13L13 44V90L4 99.5V42L42 4H56Z" fill="${m.dark}" opacity=".45"/><path d="M53 19H78L72 25H56L25 56V72L19 78V53Z" fill="${m.base}" stroke="${m.deep}" stroke-width="1"/>`
/** Banda negra con una línea de luz por dentro */
const onyx = (w: number, h: number, t: number, r: number, m: Metal) =>
    `<rect x="${t / 2}" y="${t / 2}" width="${w - t}" height="${h - t}" rx="${r}" fill="none" stroke="${m.deep}" stroke-width="${t}"/><path d="M0 0H${r}L0 ${r}ZM${w} 0V${r}L${w - r} 0ZM0 ${h}V${h - r}L${r} ${h}ZM${w} ${h}H${w - r}L${w} ${h - r}Z" fill="${m.deep}"/><rect x="${t}" y="${t}" width="${w - t * 2}" height="${h - t * 2}" rx="${r - t / 2}" fill="none" stroke="${m.base}" stroke-width="2.4"/><rect x="${t}" y="${t}" width="${w - t * 2}" height="${h - t * 2}" rx="${r - t / 2}" fill="none" stroke="${m.light}" stroke-width=".9"/>`

/** Abanico de esquina, como el de una entrada de gala: varillas y dos arcos */
const fan = (m: Metal) => {
    const at = (deg: number, r: number) => `${(Math.cos((deg * Math.PI) / 180) * r).toFixed(1)} ${(Math.sin((deg * Math.PI) / 180) * r).toFixed(1)}`
    let ribs = ""
    for (let i = 1; i < 6; i++) ribs += `M${at(i * 15, 18)}L${at(i * 15, 46)}`
    return `<path d="M0 0H58A58 58 0 0 1 0 58Z" fill="${m.dark}" stroke="${m.base}" stroke-width="2.2"/><path d="M0 0H18A18 18 0 0 1 0 18Z" fill="url(#v)"/><path d="${ribs}M48 0A48 48 0 0 1 0 48" fill="none" stroke="${m.glint}" stroke-width="1.6"/>`
}
/** El año, escrito con las cifras de backgroundKit; `cx` y `cy` son su centro */
const year = (m: Metal, digits: (keyof typeof YEAR_DIGITS)[], cx: number, cy: number, k: number) =>
    `<g transform="translate(${cx - ((digits.length * 13 - 3) * k) / 2} ${cy - 8 * k}) scale(${k})" fill="none" stroke="${m.light}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${digits.map((d, i) => `<path transform="translate(${i * 13} 0)" d="${YEAR_DIGITS[d]}"/>`).join("")}</g>`

/** «XI», de dos trazos */
const eleven = (m: Metal, cx: number, cy: number, k: number) =>
    `<g transform="translate(${cx} ${cy}) scale(${k})" fill="none" stroke-width="3.6" stroke-linecap="square"><path d="M-10.5 -7L-.5 7M-.5 -7L-10.5 7" stroke="${m.glint}"/><path d="M8 -7V7" stroke="${m.light}"/></g>`
/** Esquina de oro tallado sobre una placa negra, con otro filo suelto por dentro */
const facets = (m: Metal) =>
    `<path d="M0 0H122L94 15H43L15 43V94L0 122Z" fill="${m.deep}" stroke="${m.base}" stroke-width="1.8" stroke-linejoin="round"/>` +
    `<path d="M0 0H92L58 9H30Z" fill="${m.glint}"/><path d="M0 0V92L9 58V30Z" fill="${m.base}"/><path d="M0 0L30 9 9 30Z" fill="${m.light}"/><path d="M30 9H58L42 20 20 42 9 58V30Z" fill="${m.dark}"/><path d="M30 9L42 20 20 42 9 30Z" fill="${m.base}"/><path d="M30 9L42 20 31 31 20 20Z" fill="${m.glint}"/>` +
    `<path d="M52 22H84L75 29H56L29 56V75L22 84V52Z" fill="url(#v)" stroke="${m.deep}" stroke-width="1.2"/>`
/** Placa negra de arriba con el filo de oro y el «XI» */
const crest = (m: Metal, cx: number, top: number, bottom: number, h: number, width: number) =>
    `<path d="M${cx - top} 0H${cx + top}L${cx + bottom} ${h * 0.62} ${cx} ${h} ${cx - bottom} ${h * 0.62}Z" fill="${m.deep}" stroke="${m.base}" stroke-width="${width}" stroke-linejoin="round"/>`
/** Tres cortes de oro en mitad del lateral, cada vez más finos */
const cuts = (m: Metal) => [[0, 15, m.base], [22, 9, m.glint], [37, 4, m.light]].map(([y, h, c]) => `<path d="M1 ${170 + Number(y)}L11 ${178 + Number(y)}V${178 + Number(y) + Number(h)}L1 ${170 + Number(y) + Number(h)}Z" fill="${c}"/>`).join("")

interface SpecialArt { frame(m: Metal): string; ring(m: Metal): string; edge(m: Metal): string; tile(m: Metal): string }
/** En `edge`, los adornos solo en la esquina (90 de 220): lo del medio se estira */
const SPECIAL: Record<SpecialFrameKey, SpecialArt> = {
    wreath: {
        frame: (m) => svg(W, H, m, boxed(W, H, 8, 18, m) + four(W, H, both(leaves(m, 148, 25)))),
        ring: (m) => svg(100, 100, m, `<circle cx="50" cy="50" r="41.5" fill="none" stroke="${m.dark}" stroke-width="5"/>` +
            spin(14, 0, `<path transform="translate(50 8.5) rotate(68) scale(.52)" d="M0 -14C9 -8 9 8 0 16-9 8-9 -8 0 -14Z" fill="url(#v)" stroke="${m.deep}" stroke-width="1.8"/>`) +
            `<path d="M50 2L55.5 9 50 16 44.5 9Z" fill="${m.light}" stroke="${m.deep}" stroke-width="1"/>`),
        edge: (m) => svg(220, 220, m, boxed(220, 220, 8, 18, m) + four(220, 220, both(leaves(m, 90, 25)))),
        tile: (m) => svg(100, 117, m, boxed(100, 117, 7, 11, m) + four(100, 117, both(leaves(m, 46, 21)))),
    },
    ice: {
        frame: (m) => svg(W, H, m, boxed(W, H, 8, 8, m) + four(W, H, iceShards(m)) +
            sides(`<path d="M0 150L17 178 9 196 19 214 0 246Z" fill="url(#v)" stroke="${m.deep}" stroke-width="1"/><path d="M0 150L17 178 0 196Z" fill="#fff" opacity=".6"/>`) +
            `<path d="M104 0H196L176 10 164 9 152 24 140 9 126 11Z" fill="url(#v)" stroke="${m.deep}" stroke-width="1"/><path d="M104 0H196L140 9Z" fill="#fff" opacity=".6"/>`),
        ring: (m) => svg(100, 100, m, `<circle cx="50" cy="50" r="41.5" fill="none" stroke="url(#m)" stroke-width="7"/><circle cx="50" cy="50" r="38" fill="none" stroke="${m.deep}" stroke-width="1" opacity=".8"/>` +
            spin(6, 30, `<path d="M40 5L46 1 50 -1 56 3 61 6 55 9 50 16 46 9Z" fill="url(#v)" stroke="${m.deep}" stroke-width=".8"/><path d="M40 5L50 -1V16L46 9Z" fill="#fff" opacity=".65"/>`)),
        edge: (m) => svg(220, 220, m, boxed(220, 220, 8, 8, m) + four(220, 220, iceShards(m))),
        tile: (m) => svg(100, 117, m, boxed(100, 117, 7, 6, m) + four(100, 117, `<g transform="scale(.5)">${iceShards(m)}</g>`)),
    },
    barbedWire: {
        frame: (m) => svg(W, H, m, `<rect x="5" y="5" width="${W - 10}" height="${H - 10}" rx="16" fill="none" stroke="${m.dark}" stroke-width="12"/>` +
            sides(wire(m, 11, H, 46)) + `<g transform="matrix(0 1 1 0 0 0)">${wire(m, 11, W, 46)}</g><g transform="matrix(0 -1 1 0 0 ${H})">${wire(m, 11, W, 46)}</g>`),
        ring: (m) => svg(100, 100, m, `<circle cx="50" cy="50" r="41.5" fill="none" stroke="${m.dark}" stroke-width="7"/><circle cx="50" cy="50" r="41.5" fill="none" stroke="${m.base}" stroke-width="2.6"/><circle cx="50" cy="50" r="41.5" fill="none" stroke="${m.light}" stroke-width="2.6" stroke-dasharray="2 3"/>` +
            spin(9, 0, `<path d="M45 4.5L55 12.5M45 12.5L55 4.5" stroke="${m.deep}" stroke-width="4" stroke-linecap="round"/><path d="M45 4.5L55 12.5M45 12.5L55 4.5" stroke="${m.light}" stroke-width="2" stroke-linecap="round"/>`)),
        edge: (m) => svg(220, 220, m, `<rect x="5" y="5" width="210" height="210" rx="16" fill="none" stroke="${m.dark}" stroke-width="12"/><rect x="11" y="11" width="198" height="198" fill="none" stroke="${m.deep}" stroke-width="5.4"/><rect x="11" y="11" width="198" height="198" fill="none" stroke="${m.base}" stroke-width="3.4"/>` +
            four(220, 220, both(wire(m, 11, 90, 40)))),
        tile: (m) => svg(100, 117, m, `<rect x="4" y="4" width="92" height="109" rx="10" fill="none" stroke="${m.dark}" stroke-width="9"/>` +
            sides(wire(m, 7, 117, 27, 0.8), 100) + `<g transform="matrix(0 1 1 0 0 0)">${wire(m, 7, 100, 27, 0.8)}</g><g transform="matrix(0 -1 1 0 0 117)">${wire(m, 7, 100, 27, 0.8)}</g>`),
    },
    year2026: {
        frame: (m) => svg(W, H, m, onyx(W, H, 10, 18, m) + four(W, H, `<g transform="scale(.64)">${fan(m)}</g>`) +
            `<path d="M104 0H196L186 26H114Z" fill="${m.deep}" stroke="${m.base}" stroke-width="2.2" stroke-linejoin="round"/>` + year(m, [2, 0, 2, 6], 150, 12.5, 0.95)),
        ring: (m) => svg(100, 100, m, `<circle cx="50" cy="50" r="43" fill="none" stroke="${m.deep}" stroke-width="10"/><circle cx="50" cy="50" r="44.5" fill="none" stroke="${m.dark}" stroke-width="5"/><circle cx="50" cy="50" r="44.5" fill="none" stroke="${m.glint}" stroke-width="5" stroke-dasharray="1.6 10.05"/><circle cx="50" cy="50" r="47.6" fill="none" stroke="${m.base}" stroke-width="1.8"/><circle cx="50" cy="50" r="39.4" fill="none" stroke="${m.base}" stroke-width="2.4"/>` +
            `<path d="M31 0H69L62 18H38Z" fill="${m.deep}" stroke="${m.base}" stroke-width="1.8" stroke-linejoin="round"/>` + year(m, [2, 6], 50, 8.8, 0.76)),
        edge: (m) => svg(220, 220, m, onyx(220, 220, 10, 18, m) + four(220, 220, fan(m))),
        tile: (m) => svg(100, 117, m, onyx(100, 117, 7, 12, m) + four(100, 117, `<path d="M0 0H27A27 27 0 0 1 0 27Z" fill="${m.dark}" stroke="${m.base}" stroke-width="2"/><path d="M0 0H12A12 12 0 0 1 0 12Z" fill="${m.base}"/>`) +
            `<path d="M31 0H69L62 20H38Z" fill="${m.deep}" stroke="${m.base}" stroke-width="2" stroke-linejoin="round"/>` + year(m, [2, 6], 50, 9.6, 0.82)),
    },
    monthPlayer: {
        frame: (m) => svg(W, H, m, onyx(W, H, 11, 18, m) + four(W, H, slash(m)) +
            `<path d="M98 0H202L184 27H116Z" fill="${m.deep}" stroke="${m.base}" stroke-width="2.2" stroke-linejoin="round"/>` + sides(`<path d="M112 6H128L136 19H120Z" fill="${m.base}"/>`) + star(m, 150, 13, 11, 0) +
            `<path d="M112 400L122 388H178L188 400Z" fill="url(#v)" stroke="${m.deep}" stroke-width="1.2"/>`),
        ring: (m) => svg(100, 100, m, `<circle cx="50" cy="50" r="43" fill="none" stroke="${m.deep}" stroke-width="10"/><circle cx="50" cy="50" r="44.6" fill="none" stroke="${m.base}" stroke-width="4.6" stroke-dasharray="54 16.06" stroke-dashoffset="-8.03" transform="rotate(-90 50 50)"/><circle cx="50" cy="50" r="38.8" fill="none" stroke="${m.light}" stroke-width="1.6"/>` +
            `<path d="M33 0H67L59 17H41Z" fill="${m.deep}" stroke="${m.base}" stroke-width="1.8" stroke-linejoin="round"/>` + star(m, 50, 8.6, 7.4, 0)),
        edge: (m) => svg(220, 220, m, onyx(220, 220, 11, 18, m) + four(220, 220, `<g transform="scale(.82)">${slash(m)}</g>`)),
        tile: (m) => svg(100, 117, m, onyx(100, 117, 8, 13, m) + four(100, 117, `<path d="M0 0H42L33 9H20L9 20V33L0 42Z" fill="${m.base}" stroke="${m.deep}" stroke-width="1.2"/><path d="M0 0H42L39 3H16L3 16V39L0 42Z" fill="${m.glint}"/>`) + `<path d="M32 0H68L59 18H41Z" fill="${m.deep}" stroke="${m.base}" stroke-width="2" stroke-linejoin="round"/>` + star(m, 50, 9, 7.6, 0)),
    },
    derbyEleven: {
        frame: (m) => svg(W, H, m, onyx(W, H, 13, 20, m) + four(W, H, `<g transform="scale(.78)">${facets(m)}</g>`) + sides(cuts(m)) + crest(m, 150, 46, 34, 38, 2.4) + eleven(m, 151, 15, 1.1)),
        ring: (m) => svg(100, 100, m, `<circle cx="50" cy="50" r="43.4" fill="none" stroke="${m.deep}" stroke-width="11"/><circle cx="50" cy="50" r="38.4" fill="none" stroke="${m.glint}" stroke-width="1.8"/><circle cx="50" cy="50" r="48.4" fill="none" stroke="${m.base}" stroke-width="1.6"/>` +
`<path fill="url(#v)" fill-rule="evenodd" d="M1.6 50A48.4 48.4 0 0 0 98.4 50 48.4 48.4 0 0 0 1.6 50ZM4.4 46.6A45.6 45.6 0 0 1 95.6 46.6 45.6 45.6 0 0 1 4.4 46.6Z"/>` +
            `<path d="M43 88L40 100M50 88V100M57 88L60 100" stroke="${m.deep}" stroke-width="2.4"/>` + sides(`<path d="M10.6 79.6L20.4 69.8 18 84.5Z" fill="${m.light}"/>`, 100) + crest(m, 50, 20, 14, 23, 1.9) + eleven(m, 50.6, 9, 0.74)),
        edge: (m) => svg(220, 220, m, onyx(220, 220, 13, 20, m) + four(220, 220, `<g transform="scale(.72)">${facets(m)}</g>`)),
        tile: (m) => svg(100, 117, m, onyx(100, 117, 8, 13, m) + four(100, 117, `<g transform="scale(.36)">${facets(m)}</g>`) + crest(m, 50, 20, 14, 24, 2) + eleven(m, 50.6, 9.4, 0.76)),
    },
}

const DRAW = { frame: levelFrameSvg, ring: levelRingSvg, badge: levelBadgeSvg, edge: levelEdgeSvg, tile: levelTileSvg }
export type LevelArtKind = keyof typeof DRAW
export const LEVEL_ART_KINDS = Object.keys(DRAW) as LevelArtKind[]
/** Los que no van con el nivel no tienen escudo: ese es siempre el del nivel */
export type FrameArtKind = Exclude<LevelArtKind, "badge">
export const FRAME_ART_KINDS = LEVEL_ART_KINDS.filter((k): k is FrameArtKind => k !== "badge")
export function levelArtSvg(kind: "badge", key: LevelKey): string
export function levelArtSvg(kind: FrameArtKind, key: FrameKey): string
export function levelArtSvg(kind: LevelArtKind, key: FrameKey): string {
    return kind === "badge" ? levelBadgeSvg(key as LevelKey) : DRAW[kind](key)
}
const urls = new Map<string, string>()
/** El dibujo como imagen (`<img src>`): uno por nivel, y el navegador lo pinta una vez y lo reutiliza */
export function levelArtUrl(kind: "badge", key: LevelKey): string
export function levelArtUrl(kind: FrameArtKind, key: FrameKey): string
export function levelArtUrl(kind: LevelArtKind, key: FrameKey): string {
    const id = `${kind}-${key}`
    let url = urls.get(id)
    if (!url) urls.set(id, (url = `data:image/svg+xml,${encodeURIComponent(kind === "badge" ? levelBadgeSvg(key as LevelKey) : DRAW[kind](key))}`))
    return url
}
