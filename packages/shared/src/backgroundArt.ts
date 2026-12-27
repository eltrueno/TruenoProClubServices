import { CASE_POINTS_ICON } from "./levels.js"
import type { BackgroundKey } from "./playerStyle.js"

/**
 * Los fondos que un jugador puede poner detrás de su foto, en SVG. Los generales solo ponen luces y sombras,
 * así que cogen el color del club de lo que tengan debajo; los de un logro traen el suyo. Se dibujan para
 * cada forma (una carta, un avatar, la cabecera…) en vez de recortar el mismo: así el motivo siempre se ve.
 */
const SHAPES = { card: [300, 400], face: [100, 100], panel: [480, 350], banner: [1200, 340], share: [1200, 630] } as const
export type BackgroundShape = keyof typeof SHAPES
export const BACKGROUND_SHAPES = Object.keys(SHAPES) as BackgroundShape[]

interface Box { w: number; h: number; /** lado del motivo que se repite */ u: number }
type Art = (b: Box) => string

const n = (v: number) => Math.round(v * 10) / 10
/** Siempre la misma tirada: el dibujo no cambia entre páginas */
const dice = (seed: number) => () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
}
const grad = (id: string, stops: [offset: number, color: string, opacity?: number][], attrs = `x1="0" y1="0" x2="0" y2="1"`) =>
    `<linearGradient id="${id}" ${attrs}>${stops.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join("")}</linearGradient>`
const glow = (id: string, color: string, opacity: number) =>
    `<radialGradient id="${id}"><stop offset="0" stop-color="${color}" stop-opacity="${opacity}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`
const fill = ({ w, h }: Box, paint: string) => `<rect width="${w}" height="${h}" fill="${paint}"/>`
/** Base opaca de los fondos con color propio */
const base = (b: Box, top: string, bottom: string) => grad("b", [[0, top], [1, bottom]]) + fill(b, "url(#b)")

/** Un motivo de 24×24 al tresbolillo, con el giro y el tamaño alternados */
function scatter({ w, h, u }: Box, piece: (i: number) => string, { gap = 1.75, turn = 16, seed = 7 } = {}): string {
    const roll = dice(seed)
    const step = u * gap
    const cols = Math.ceil(w / step) + 1
    const rows = Math.ceil(h / (step * 0.8)) + 1
    let out = ""
    // Cada motivo se dibuja una vez y se repite con <use>: el texto queda mucho más corto
    const drawn = new Map<string, number>()
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const svg = piece(r * 7 + c)
        if (!drawn.has(svg)) drawn.set(svg, drawn.size)
        const size = u * (0.75 + roll() * 0.5)
        const x = (c + (r % 2 ? 0.5 : 0)) * step
        const y = r * step * 0.8 + step * 0.15
        out += `<g transform="translate(${n(x)} ${n(y)}) rotate(${n((roll() - 0.5) * 2 * turn)}) scale(${n((size / 24) * 100) / 100}) translate(-12 -12)"><use href="#p${drawn.get(svg)}"/></g>`
    }
    return `<defs>${[...drawn].map(([svg, i]) => `<g id="p${i}">${svg}</g>`).join("")}</defs>${out}`
}

/** Balón: el pentágono del centro, los cinco del borde y las costuras entre ellos */
const BALL = (() => {
    const at = (deg: number, r: number) => `${n(12 + Math.cos((deg * Math.PI) / 180) * r)} ${n(12 + Math.sin((deg * Math.PI) / 180) * r)}`
    const five = [-90, -18, 54, 126, 198]
    const seams = five.map((a) => `M${at(a, 4)}L${at(a, 6.9)}M${at(a + 13, 7.6)}L${at(a + 36, 6.6)}L${at(a + 59, 7.6)}M${at(a + 36, 6.6)}L${at(a + 36, 6.4)}`).join("")
    const patches = five.map((a) => `M${at(a, 6.9)}L${at(a + 14, 7.7)}L${at(a + 18, 10)}A10 10 0 0 0 ${at(a - 18, 10)}L${at(a - 14, 7.7)}Z`).join("")
    return `<circle cx="12" cy="12" r="10"/><path d="M${five.map((a) => at(a, 4)).join("L")}Z${patches}" fill="#fff" stroke="none"/><path d="${seams}"/>`
})()
const GLOVE = `<path d="M6.2 12.5V5.6a1.5 1.5 0 0 1 3 0V10h.5V3.6a1.5 1.5 0 0 1 3 0V10h.5V4.4a1.5 1.5 0 0 1 3 0V11l.4.2 1.6-2.4a1.5 1.5 0 0 1 2.5 1.6l-3.3 6.1c-.5 1-1.2 1.5-2.4 1.5H8.6c-1.5 0-2.4-.9-2.4-2.4Z"/><path d="M7 19.4h9.4V22H7Z"/>`
const FLAKE = `<path d="M12 2V22M3.3 7L20.7 17M20.7 7L3.3 17M12 6L9.2 3.6M12 6L14.8 3.6M12 18L9.2 20.4M12 18L14.8 20.4M6.8 9L3 9.6M6.8 9L5.6 5.4M17.2 15L21 14.4M17.2 15L18.4 18.6M17.2 9L21 9.6M17.2 9L18.4 5.4M6.8 15L3 14.4M6.8 15L5.6 18.6"/>`
const PUMPKIN = `<path d="M11 6C11 4 12 2.6 14 2.200L14.6 3.800C13.4 4.2 13 5 13 6Z" fill="#5f8a2c"/><ellipse cx="6.5" cy="13.5" rx="4.8" ry="6.8" fill="#c2520a"/><ellipse cx="17.5" cy="13.5" rx="4.8" ry="6.8" fill="#c2520a"/><ellipse cx="12" cy="13.5" rx="5.6" ry="7.6" fill="#ee7a16"/><path d="M6 12.500L8 9.5 10 12.500ZM14 12.500L16 9.5 18 12.500ZM5.5 15.500L8 16.5 9.5 15.3 12 16.7 14.5 15.3 16 16.5 18.5 15.500C17.5 18.8 15 20 12 20S6.5 18.8 5.5 15.500Z" fill="#ffd84a"/>`
const BAT = `<path d="M12 9.500L13 8 13.6 9.800C16 8.5 19.5 8.2 23 10 20.5 10.6 19.8 12 19.6 13.8 18 12.7 16.3 13 15.2 14.6 14.3 13.7 13 14 12 16.5 11 14 9.7 13.7 8.8 14.6 7.7 13 6 12.7 4.4 13.8 4.2 12 3.5 10.6 1 10 4.5 8.2 8 8.5 10.4 9.800L11 8Z"/>`

const stripes: Art = ({ w, h, u }) => {
    let out = ""
    const span = w + h
    for (let x = -h, i = 0; x < span; i++) {
        const width = u * [1.1, 0.28, 0.5, 0.12][i % 4]!
        out += `<path d="M${n(x)} ${h}L${n(x + h * 0.55)} 0H${n(x + h * 0.55 + width)}L${n(x + width)} ${h}Z" fill="url(#s)"/>`
        x += width + u * [0.45, 0.4, 0.4, 0.9][i % 4]!
    }
    return grad("s", [[0, "#fff", 0.26], [1, "#fff", 0.03]]) + out
}

const moustaches: Art = (b) =>
    scatter(b, (i) => (i % 3 ? `<path d="${CASE_POINTS_ICON}" fill="#fff" fill-opacity=".2"/>` : `<path d="${CASE_POINTS_ICON}" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width=".9"/>`), { turn: 18, gap: 1.45 })

const pitch: Art = (b) => {
    const { w, h } = b
    const cx = w / 2
    const n1 = 14
    const reach = w * 1.7
    let out = ""
    for (let i = 0; i < n1; i += 2) {
        const a = cx - reach / 2 + (reach / n1) * i
        out += `<path d="M${n(cx + (a - cx) * 0.45)} 0L${n(a)} ${h}H${n(a + reach / n1)}L${n(cx + (a + reach / n1 - cx) * 0.45)} 0Z" fill="#fff" fill-opacity=".1"/>`
    }
    const s = Math.max(1.6, b.u * 0.07)
    const r = Math.max(h * 0.42, w * 0.2)
    return grad("g", [[0, "#1f7a3a", 0.75], [1, "#0b2f17", 0.75]]) + fill(b, "url(#g)") + out +
        `<g fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="${n(s)}"><path d="M0 ${n(h * 0.34)}H${w}"/><ellipse cx="${cx}" cy="${n(h * 0.34)}" rx="${n(r)}" ry="${n(r * 0.42)}"/></g>`
}

const balls: Art = (b) => scatter(b, (i) => `<g fill="none" stroke="#fff" stroke-width=".9" stroke-linejoin="round" opacity="${[0.42, 0.2, 0.3][i % 3]}">${BALL}</g>`, { turn: 40, gap: 1.55, seed: 11 })

const burst: Art = (b) => {
    const { w, h } = b
    const cx = w / 2
    const cy = h * 0.36
    const r = w + h
    const rays = 22
    let out = ""
    for (let i = 0; i < rays; i++) {
        const a = (Math.PI * 2 * i) / rays
        const half = (Math.PI / rays) * (i % 2 ? 0.55 : 0.3)
        out += `<path d="M${cx} ${n(cy)}L${n(cx + Math.cos(a - half) * r)} ${n(cy + Math.sin(a - half) * r)} ${n(cx + Math.cos(a + half) * r)} ${n(cy + Math.sin(a + half) * r)}Z"/>`
    }
    const reach = Math.max(w * 0.62, h * 0.8)
    return `<radialGradient id="r" gradientUnits="userSpaceOnUse" cx="${cx}" cy="${n(cy)}" r="${n(reach)}"><stop offset="0" stop-color="#fff3c4" stop-opacity=".75"/><stop offset=".45" stop-color="#ffd877" stop-opacity=".3"/><stop offset="1" stop-color="#ffd877" stop-opacity=".04"/></radialGradient>` +
        glow("c", "#fff0b8", 0.55) + `<g fill="url(#r)">${out}</g><circle cx="${cx}" cy="${n(cy)}" r="${n(reach * 0.5)}" fill="url(#c)"/>`
}

/** Un rayo quebrado de arriba abajo, con sus ramas */
function bolt(roll: () => number, x: number, h: number, u: number): string {
    let d = `M${n(x)} -4`
    let branches = ""
    let y = -4
    while (y < h) {
        const ny = y + u * (0.35 + roll() * 0.5)
        const nx = x + (roll() - 0.5) * u * 1.3
        d += `L${n(nx)} ${n(ny)}`
        if (roll() > 0.55) {
            const side = roll() > 0.5 ? 1 : -1
            const bx = nx + side * u * (0.4 + roll() * 0.5)
            branches += `M${n(nx)} ${n(ny)}L${n(bx)} ${n(ny + u * 0.4)}L${n(bx + side * u * 0.15)} ${n(ny + u * 0.95)}`
        }
        x = nx
        y = ny
    }
    const line = (path: string, k: number) =>
        `<path d="${path}" stroke="#8fd0ff" stroke-opacity=".16" stroke-width="${n(u * 0.42 * k)}"/><path d="${path}" stroke="#a9dcff" stroke-opacity=".5" stroke-width="${n(u * 0.13 * k)}"/><path d="${path}" stroke="#fff" stroke-width="${n(u * 0.05 * k)}"/>`
    return line(d, 1) + (branches ? line(branches, 0.6) : "")
}
const lightning: Art = (b) => {
    const { w, h, u } = b
    const roll = dice(29)
    const count = Math.max(3, Math.round(w / (u * 2.6)))
    let out = ""
    for (let i = 0; i < count; i++) out += bolt(roll, (w / count) * (i + 0.5) + (roll() - 0.5) * u, h, u)
    return grad("n", [[0, "#050a1c", 0.72], [1, "#050a1c", 0.2]]) + fill(b, "url(#n)") + `<g fill="none" stroke-linejoin="bevel" stroke-linecap="round">${out}</g>`
}

const floodlights: Art = (b) => {
    const { w, h, u } = b
    const lamp = u * 0.17
    const rig = (x: number, dir: number) => {
        let lamps = ""
        for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
            const lx = x + dir * (c * lamp * 2.5 + lamp * 1.8)
            const ly = u * 0.32 + r * lamp * 2.5
            lamps += `<circle cx="${n(lx)}" cy="${n(ly)}" r="${n(lamp * 2.6)}" fill="url(#h)"/><circle cx="${n(lx)}" cy="${n(ly)}" r="${n(lamp * 0.85)}" fill="#fffbe6"/>`
        }
        const ox = x + dir * u
        const beam = (to: number, spread: number) => `<path d="M${n(ox)} ${n(u * 0.6)}L${n(to - spread)} ${h}H${n(to + spread)}Z" fill="url(#k)"/>`
        return beam(ox + dir * Math.min(w * 0.3, h * 0.7), u * 1.5) + beam(ox + dir * Math.min(w * 0.62, h * 1.5), u * 1.8) +
            `<rect x="${n(dir > 0 ? x + lamp * 0.4 : x - lamp * 10.6)}" y="${n(u * 0.32 - lamp * 1.5)}" width="${n(lamp * 10.2)}" height="${n(lamp * 8)}" rx="${n(lamp * 0.6)}" fill="#0a0d13" fill-opacity=".75"/>` + lamps
    }
    const roll = dice(5)
    let crowd = ""
    for (let i = 0; i < Math.round((w * h) / (u * u) * 3); i++) crowd += `<circle cx="${n(roll() * w)}" cy="${n(h * (0.42 + roll() * 0.5))}" r="${n(u * (0.02 + roll() * 0.035))}" fill="#fff" fill-opacity="${n(1 + roll() * 4) / 10}"/>`
    return grad("n", [[0, "#04060c", 0.7], [1, "#04060c", 0.35]]) + grad("k", [[0, "#fff8d8", 0.5], [1, "#fff8d8", 0]]) + glow("h", "#fff4c0", 0.55) + fill(b, "url(#n)") + crowd + rig(0, 1) + rig(w, -1)
}

const stainedGlass: Art = (b) => {
    const { w, h, u } = b
    const roll = dice(41)
    const step = u * 1.25
    const cols = Math.ceil(w / step) + 1
    const rows = Math.ceil(h / step) + 1
    const points = Array.from({ length: rows + 1 }, (_, r) => Array.from({ length: cols + 1 }, (_, c) =>
        `${n((c - 0.5 + (roll() - 0.5) * 0.75) * step)} ${n((r - 0.5 + (roll() - 0.5) * 0.75) * step)}`))
    let out = ""
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const [p, q, s, t] = [points[r]![c]!, points[r]![c + 1]!, points[r + 1]![c + 1]!, points[r + 1]![c]!]
        for (const tri of roll() > 0.5 ? [[p, q, s], [p, s, t]] : [[p, q, t], [q, s, t]]) {
            const v = roll()
            out += `<path d="M${tri.join("L")}Z" fill="${v > 0.86 ? "#ffcf6b" : v > 0.45 ? "#fff" : "#000"}" fill-opacity="${n((v > 0.86 ? 0.42 : v > 0.45 ? (v - 0.4) * 0.75 : 0.45 - v * 0.8) * 100) / 100}"/>`
        }
    }
    return grad("o", [[0, "#ffe9b0"], [0.5, "#d99a2b"], [1, "#8a5510"]], `x1="0" y1="0" x2="${w}" y2="${h}" gradientUnits="userSpaceOnUse"`) +
        `<g stroke="url(#o)" stroke-width="${n(Math.max(1, u * 0.045))}" stroke-linejoin="round">${out}</g>`
}

const flames: Art = (b) => {
    const { w, h, u } = b
    const roll = dice(17)
    const layer = (height: number, tongue: number, paint: string) => {
        let d = `M${n(-tongue)} ${h}`
        for (let x = -tongue; x < w + tongue;) {
            const tw = tongue * (0.8 + roll() * 0.5)
            const top = h - height * (0.6 + roll() * 0.55)
            const lean = tw * (0.25 + roll() * 0.6)
            const foot = h - height * 0.18
            d += `L${n(x)} ${n(foot)}C${n(x - tw * 0.15)} ${n(foot - (foot - top) * 0.45)} ${n(x + lean + tw * 0.12)} ${n(top + (foot - top) * 0.5)} ${n(x + lean)} ${n(top)}C${n(x + lean + tw * 0.5)} ${n(top + (foot - top) * 0.35)} ${n(x + tw * 1.15)} ${n(foot - (foot - top) * 0.35)} ${n(x + tw)} ${n(foot)}`
            x += tw
        }
        return `<path d="${d}V${h}Z" fill="${paint}"/>`
    }
    let sparks = ""
    for (let i = 0; i < Math.round(w / u * 5); i++) sparks += `<circle cx="${n(roll() * w)}" cy="${n(roll() * h * 0.7)}" r="${n(u * (0.02 + roll() * 0.04))}" fill="#ffc24a" fill-opacity="${n(3 + roll() * 6) / 10}"/>`
    return base(b, "#1d0503", "#7c1504") + grad("f1", [[0, "#c22a08"], [1, "#7c1504"]]) + grad("f2", [[0, "#f4731a"], [1, "#c9390a"]]) + grad("f3", [[0, "#ffd75e"], [1, "#f58a1c"]]) +
        sparks + layer(h * 0.95, u * 1.3, "url(#f1)") + layer(h * 0.68, u * 1.05, "url(#f2)") + layer(h * 0.4, u * 0.85, "url(#f3)")
}

const chains: Art = (b) => {
    const { w, h, u } = b
    const l = u * 0.95
    const links = `<defs><rect id="side" x="${n(-l * 0.5)}" y="${n(-l * 0.075)}" width="${n(l)}" height="${n(l * 0.15)}" rx="${n(l * 0.075)}" fill="url(#m)" stroke="#0a0d12" stroke-width="${n(l * 0.03)}"/><g id="ring" fill="none">${[["#0a0d12", 0.21], ["url(#m)", 0.15]].map(([paint, k]) => `<rect x="${n(-l * 0.5)}" y="${n(-l * 0.28)}" width="${n(l)}" height="${n(l * 0.56)}" rx="${n(l * 0.28)}" stroke="${paint}" stroke-width="${n(l * Number(k))}"/>`).join("")}</g></defs>`
    const chain = (cx: number, cy: number, angle: number, k: number) => {
        let out = ""
        const reach = Math.ceil((w + h) / l)
        for (let i = -reach; i < reach; i++) {
            out += `<use href="#${i % 2 ? "side" : "ring"}" x="${n(i * l * 0.74)}"/>`
        }
        return `<g transform="translate(${n(cx)} ${n(cy)}) rotate(${angle}) scale(${k})">${out}</g>`
    }
    let out = ""
    const count = Math.max(1, Math.round(w / (h * 0.9)))
    for (let i = 0; i < count; i++) {
        const cx = (w / count) * (i + 0.5)
        out += chain(cx, h * 0.62, -38, 0.8) + chain(cx, h * 0.3, 34, 1)
    }
    return base(b, "#3a4654", "#0d1116") + grad("m", [[0, "#f2f6fb"], [0.5, "#8f9dae"], [1, "#4b5766"]]) + links + out
}

const bus: Art = (b) => {
    const { w, h, u } = b
    const top = h * 0.1
    const tall = h * 0.52
    const win = Math.max(u * 1.35, h * 0.2)
    let net = ""
    for (let x = 0; x <= w; x += u * 0.4) net += `M${n(x)} 0V${h}`
    for (let y = 0; y <= h; y += u * 0.4) net += `M0 ${n(y)}H${w}`
    let windows = ""
    for (let x = -win * 0.35; x < w; x += win * 1.12) windows += `<rect x="${n(x)}" y="${n(top + tall * 0.14)}" width="${n(win)}" height="${n(tall * 0.42)}" rx="${n(u * 0.12)}" fill="url(#g)"/><path d="M${n(x + win * 0.18)} ${n(top + tall * 0.56)}L${n(x + win * 0.5)} ${n(top + tall * 0.14)}H${n(x + win * 0.72)}L${n(x + win * 0.4)} ${n(top + tall * 0.56)}Z" fill="#fff" fill-opacity=".16"/>`
    const wheel = (x: number) => { const r = tall * 0.2; return `<circle cx="${n(x)}" cy="${n(top + tall)}" r="${n(r)}" fill="#0b0d11"/><circle cx="${n(x)}" cy="${n(top + tall)}" r="${n(r * 0.55)}" fill="#8b95a3"/><circle cx="${n(x)}" cy="${n(top + tall)}" r="${n(r * 0.2)}" fill="#20252d"/>` }
    return base(b, "#17324a", "#0a141d") + grad("y", [[0, "#ffd24a"], [1, "#d98a0c"]]) + grad("g", [[0, "#26435c"], [1, "#0d1a26"]]) +
        `<path d="${net}" stroke="#fff" stroke-opacity=".16" stroke-width="${n(Math.max(0.6, u * 0.025))}"/>` +
        `<rect x="${n(-u)}" y="${n(top)}" width="${n(w + u * 2)}" height="${n(tall)}" fill="url(#y)"/><rect x="${n(-u)}" y="${n(top)}" width="${n(w + u * 2)}" height="${n(tall * 0.05)}" fill="#fff" fill-opacity=".5"/><rect x="${n(-u)}" y="${n(top + tall * 0.68)}" width="${n(w + u * 2)}" height="${n(tall * 0.09)}" fill="#a3230f"/>` +
        windows + wheel(w * 0.16) + wheel(w * 0.84)
}

const gloves: Art = (b) => base(b, "#0f5a4c", "#062019") + scatter(b, (i) => `<g fill="${i % 2 ? "#4ff0bd" : "#ffe45c"}" fill-opacity="${i % 2 ? 0.5 : 0.8}">${i % 2 ? GLOVE : `<g transform="translate(24 0) scale(-1 1)">${GLOVE}</g>`}</g>`, { turn: 28, gap: 1.6, seed: 3 })

const redCards: Art = (b) => base(b, "#4a0a10", "#160305") + grad("c", [[0, "#ff5a4e"], [1, "#c40f1c"]]) +
    scatter(b, (i) => `<rect x="5.5" y="2.5" width="13" height="19" rx="1.8" fill="url(#c)" stroke="#ffb3ac" stroke-opacity=".5" stroke-width=".6" opacity="${[1, 0.5, 0.75][i % 3]}"/>`, { turn: 38, gap: 1.6, seed: 23 })

const laurel: Art = (b) => {
    const { w, h, u } = b
    const wreath = (cx: number, cy: number, r: number, opacity: number) => {
        const leaf = r * 0.34
        let half = ""
        for (let i = 0; i <= 8; i++) {
            const deg = 80 - i * 17
            const a = (deg * Math.PI) / 180
            const x = Math.cos(a) * r
            const y = Math.sin(a) * r
            const shape = `<path d="M0 0C${n(leaf * 0.25)} ${n(-leaf * 0.32)} ${n(leaf * 0.75)} ${n(-leaf * 0.32)} ${n(leaf)} 0C${n(leaf * 0.75)} ${n(leaf * 0.16)} ${n(leaf * 0.25)} ${n(leaf * 0.16)} 0 0Z"/>`
            half += `<g transform="translate(${n(x)} ${n(y)})"><g transform="rotate(${deg - 58})">${shape}</g><g transform="rotate(${deg - 125})">${shape}</g></g>`
        }
        half += `<path d="M${n(Math.cos(1.45) * r)} ${n(Math.sin(1.45) * r)}A${n(r)} ${n(r)} 0 0 0 ${n(Math.cos(-0.98) * r)} ${n(Math.sin(-0.98) * r)}" fill="none" stroke="url(#o)" stroke-width="${n(r * 0.035)}"/>`
        return `<g transform="translate(${n(cx)} ${n(cy)})" fill="url(#o)" opacity="${opacity}">${half}<g transform="scale(-1 1)">${half}</g></g>`
    }
    const r = Math.min(w, h) * (w === h ? 0.4 : 0.38)
    const count = Math.max(1, Math.round(w / (h * 1.05)))
    let out = ""
    for (let i = 0; i < count; i++) out += wreath((w / count) * (i + 0.5), h * (w === h ? 0.48 : h > w ? 0.33 : 0.5), r, 0.95)
    return base(b, "#1c5136", "#07160e") + grad("o", [[0, "#ffeeb0"], [0.5, "#e3ae3a"], [1, "#94600f"]]) + glow("l", "#e9d27a", 0.28) +
        `<circle cx="${w / 2}" cy="${n(h * 0.36)}" r="${n(Math.max(w, h) * 0.5)}" fill="url(#l)"/>` + out + (h > w ? wreath(u * 0.2, h * 0.78, r * 0.6, 0.35) + wreath(w - u * 0.2, h * 0.78, r * 0.6, 0.35) : "")
}

const snow: Art = (b) => {
    const { w, h, u } = b
    const roll = dice(13)
    const pines = (y: number, size: number, color: string) => {
        let out = ""
        for (let x = -size * 0.2; x < w + size; x += size * (0.5 + roll() * 0.45)) {
            const s = size * (0.75 + roll() * 0.5)
            out += `<path d="M${n(x)} ${n(y - s * 1.7)}L${n(x + s * 0.32)} ${n(y - s)}H${n(x + s * 0.17)}L${n(x + s * 0.48)} ${n(y - s * 0.4)}H${n(x + s * 0.24)}L${n(x + s * 0.62)} ${n(y + s * 0.3)}H${n(x - s * 0.62)}L${n(x - s * 0.24)} ${n(y - s * 0.4)}H${n(x - s * 0.48)}L${n(x - s * 0.17)} ${n(y - s)}H${n(x - s * 0.32)}Z"/>`
        }
        return `<g fill="${color}">${out}</g>`
    }
    let dots = ""
    for (let i = 0; i < Math.round((w * h) / (u * u) * 4); i++) dots += `<circle cx="${n(roll() * w)}" cy="${n(roll() * h)}" r="${n(u * (0.02 + roll() * 0.05))}" fill="#fff" fill-opacity="${n(4 + roll() * 5) / 10}"/>`
    return base(b, "#123a6b", "#5b8fbd") + pines(h * 0.72, u * 1.5, "#1d4f7d") + pines(h * 0.9, u * 2, "#0e3357") + dots +
        scatter(b, (i) => `<g fill="none" stroke="#fff" stroke-width="1.3" stroke-linecap="round" opacity="${[0.85, 0.4, 0.6][i % 3]}">${FLAKE}</g>`, { turn: 30, gap: 1.95, seed: 31 })
}

const pumpkins: Art = (b) => {
    const { w, h, u } = b
    const wide = w > h
    const r = wide ? h * 0.3 : w * 0.24
    return base(b, "#2b1048", "#7a2c08") + glow("l", "#ffd98a", 0.5) +
        `<circle cx="${n(w * (wide ? 0.6 : 0.76))}" cy="${n(h * 0.24)}" r="${n(r * 2)}" fill="url(#l)"/><circle cx="${n(w * (wide ? 0.6 : 0.76))}" cy="${n(h * 0.24)}" r="${n(r * 0.8)}" fill="#ffe9b8" fill-opacity=".9"/>` +
        scatter(b, (i) => (i % 3 === 1 ? `<g fill="#0d0418" fill-opacity=".85">${BAT}</g>` : i % 3 === 0 ? PUMPKIN : ""), { turn: 16, gap: 1.35, seed: 19 })
}

const ART: Record<BackgroundKey, Art> = {
    stripes, moustaches, pitch, balls, burst, lightning, floodlights, stainedGlass,
    flames, chains, bus, gloves, redCards, laurel, snow, pumpkins,
}

export function backgroundSvg(key: BackgroundKey, shape: BackgroundShape = "card"): string {
    const [w, h] = SHAPES[shape]
    const u = Math.min(w, h) * (shape === "face" ? 0.24 : 0.17)
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${ART[key]({ w, h, u })}</svg>`
}

const urls = new Map<string, string>()
/** El fondo como imagen (`<img src>`), una por fondo y forma */
export function backgroundUrl(key: BackgroundKey, shape: BackgroundShape = "card"): string {
    const id = `${key}-${shape}`
    let url = urls.get(id)
    if (!url) urls.set(id, (url = `data:image/svg+xml,${encodeURIComponent(backgroundSvg(key, shape))}`))
    return url
}
