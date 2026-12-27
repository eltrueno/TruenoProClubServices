import { grad, n, type Art, type Box } from "./backgroundKit.js"
import type { BackgroundKey } from "./playerStyle.js"

/**
 * Países, con los colores de su bandera (los equipos, en backgroundTeams.ts).
 * Todo son franjas grandes con unos pliegues de tela encima, así que apenas pesan.
 */

/** Franjas iguales, o con el peso de cada una, a lo ancho («rows») o de lado a lado («cols») */
function bands({ w, h }: Box, dir: "rows" | "cols", colors: string[], weights = colors.map(() => 1)): string {
    const total = weights.reduce((a, x) => a + x, 0)
    const side = dir === "rows" ? h : w
    let at = 0
    return colors.map((c, i) => {
        const size = (side * weights[i]!) / total
        const from = at
        at += size
        // Medio punto de más: entre dos franjas pegadas se cuela una línea al escalar
        return dir === "rows" ? `<rect y="${n(from)}" width="${w}" height="${n(size + 0.5)}" fill="${c}"/>` : `<rect x="${n(from)}" width="${n(size + 0.5)}" height="${h}" fill="${c}"/>`
    }).join("")
}
/** Los pliegues y el borde de abajo más oscuro, para que se lea lo que va encima */
const cloth = ({ w, h, u }: Box) =>
    `<linearGradient id="f" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${n(u * 1.9)}" y2="${n(u * 0.7)}" spreadMethod="reflect"><stop offset="0" stop-color="#000" stop-opacity=".26"/><stop offset=".55" stop-color="#000" stop-opacity=".02"/><stop offset="1" stop-color="#fff" stop-opacity=".16"/></linearGradient>` +
    grad("e", [[0.45, "#000", 0], [1, "#000", 0.45]]) + `<rect width="${w}" height="${h}" fill="url(#f)"/><rect width="${w}" height="${h}" fill="url(#e)"/>`
const flag = (draw: Art): Art => (b) => draw(b) + cloth(b)
/** El centro, y el lado menor para medir lo que va en él */
const middle = ({ w, h }: Box) => ({ x: w / 2, y: h / 2, r: Math.min(w, h) })

const spain = flag((b) => bands(b, "rows", ["#c60b1e", "#ffc400", "#c60b1e"], [1, 2, 1]))
const argentina = flag((b) => {
    const { x, y, r } = middle(b)
    let rays = ""
    for (let i = 0; i < 16; i++) {
        const [a, half] = [(Math.PI * i) / 8, 0.1]
        const at = (deg: number, k: number) => `${n(x + Math.cos(deg) * r * k)} ${n(y + Math.sin(deg) * r * k)}`
        rays += `M${at(a - half, 0.09)}L${at(a, i % 2 ? 0.15 : 0.18)}L${at(a + half, 0.09)}Z`
    }
    return bands(b, "rows", ["#6cb4e4", "#f7fafc", "#6cb4e4"]) + `<g fill="#f2ae1c"><path d="${rays}"/><circle cx="${n(x)}" cy="${n(y)}" r="${n(r * 0.1)}" stroke="#a86a10" stroke-width="${n(r * 0.008)}"/></g>`
})
const brazil = flag((b) => {
    const { w, h } = b
    const { x, y, r } = middle(b)
    const m = b.u * 0.45
    return bands(b, "rows", ["#009739"]) + `<path d="M${n(x)} ${n(m)}L${n(w - m)} ${n(y)} ${n(x)} ${n(h - m)} ${n(m)} ${n(y)}Z" fill="#fedd00"/><circle cx="${n(x)}" cy="${n(y)}" r="${n(r * 0.23)}" fill="#012169"/>` +
        `<path d="M${n(x - r * 0.225)} ${n(y - r * 0.04)}Q${n(x)} ${n(y - r * 0.1)} ${n(x + r * 0.215)} ${n(y + r * 0.08)}" fill="none" stroke="#fff" stroke-width="${n(r * 0.04)}"/>`
})
const portugal = flag((b) => {
    const { y, r } = middle(b)
    const x = b.w * 0.4
    return bands(b, "cols", ["#046a38", "#da291c"], [2, 3]) + `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r * 0.17)}" fill="none" stroke="#ffe900" stroke-width="${n(r * 0.035)}"/><path d="M${n(x - r * 0.08)} ${n(y - r * 0.1)}H${n(x + r * 0.08)}V${n(y + r * 0.02)}A${n(r * 0.08)} ${n(r * 0.08)} 0 0 1 ${n(x - r * 0.08)} ${n(y + r * 0.02)}Z" fill="#fff" stroke="#da291c" stroke-width="${n(r * 0.03)}"/>`
})
const france = flag((b) => bands(b, "cols", ["#0a2a8c", "#f7f8fa", "#e1000f"]))
const italy = flag((b) => bands(b, "cols", ["#008c45", "#f4f5f0", "#cd212a"]))
const germany = flag((b) => bands(b, "rows", ["#101010", "#dd0000", "#ffcc00"]))
const england = flag((b) => {
    const { x, y, r } = middle(b)
    const t = r * 0.18
    return bands(b, "rows", ["#f4f6f8"]) + `<path d="M${n(x - t / 2)} 0H${n(x + t / 2)}V${b.h}H${n(x - t / 2)}ZM0 ${n(y - t / 2)}H${b.w}V${n(y + t / 2)}H0Z" fill="#ce1124"/>`
})

export const COLOR_ART = {
    spain, argentina, brazil, portugal, france, italy, germany, england,
} satisfies Partial<Record<BackgroundKey, Art>>
