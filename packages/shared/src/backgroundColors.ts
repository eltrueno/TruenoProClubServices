import { fill, grad, n, type Art, type Box } from "./backgroundKit.js"
import { halo } from "./backgroundTeams.js"
import type { BackgroundKey } from "./playerStyle.js"

/**
 * Países, con los colores de su bandera (los equipos, en backgroundTeams.ts).
 * Todo son franjas grandes con unos pliegues de tela encima, así que apenas pesan.
 */

/** Franjas iguales, o con el peso de cada una, a lo ancho («rows») o de lado a lado («cols»). Las de los bordes llegan hasta el final */
function bands(b: Box, dir: "rows" | "cols", colors: string[], weights = colors.map(() => 1)): string {
    const total = weights.reduce((a, x) => a + x, 0)
    const area = seen(b)
    const [start, side, full] = dir === "rows" ? [0, area.h, b.h] : [area.x, area.w, b.w]
    let at = start
    return colors.map((c, i) => {
        const from = i ? at : 0
        at += (side * weights[i]!) / total
        // Medio punto de más: entre dos franjas pegadas se cuela una línea al escalar
        const size = n((i === colors.length - 1 ? full : at) - from + 0.5)
        return dir === "rows" ? `<rect y="${n(from)}" width="${b.w}" height="${size}" fill="${c}"/>` : `<rect x="${n(from)}" width="${size}" height="${b.h}" fill="${c}"/>`
    }).join("")
}
/**
 * Lo que se ve de cada forma: lo de abajo queda bajo el nombre y los datos (y en la cabecera ancha, también los
 * lados). La bandera entera se dibuja ahí, y su última franja sigue hasta el borde.
 */
function seen({ w, h, clear }: Box): { x: number; w: number; h: number } {
    const ratio = w / h
    if (ratio > 3) return { x: w * 0.27, w: w * 0.52, h: h * (clear ? 0.86 : 0.64) }
    if (clear) return { x: 0, w, h: h * 0.86 }
    if (ratio > 1.7) return { x: 0, w, h: h * 0.8 }
    if (ratio > 1.2) return { x: 0, w, h: h * 0.64 }
    return { x: 0, w, h: h * (ratio === 1 ? 0.94 : 0.7) }
}
/** Los pliegues, y más oscuro desde donde ya no se ve */
const cloth = (b: Box) => {
    const { u } = b, end = Math.round((seen(b).h / b.h) * 100) / 100
    return `<linearGradient id="f" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${n(u * 1.9)}" y2="${n(u * 0.7)}" spreadMethod="reflect"><stop offset="0" stop-color="#000" stop-opacity=".22"/><stop offset=".55" stop-color="#000" stop-opacity=".02"/><stop offset="1" stop-color="#fff" stop-opacity=".16"/></linearGradient>` +
        grad("e", [[end * 0.85, "#000", 0], [1, "#000", 0.45]]) + fill(b, "url(#f)") + fill(b, "url(#e)")
}
const flag = (draw: Art): Art => (b) => draw(b) + cloth(b)
/** El dibujo del centro va detrás de la cabeza: lo bastante grande para que asome a su alrededor */
const emblem = (b: Box) => {
    const { x, r } = halo(b), area = seen(b)
    return { x, y: area.h / 2, r: Math.min(r, area.h * 0.47) }
}

const spain = flag((b) => bands(b, "rows", ["#c60b1e", "#ffc400", "#c60b1e"], [1, 2, 1]))
const argentina = flag((b) => {
    const { x, y, r } = emblem(b)
    let rays = ""
    for (let i = 0; i < 32; i++) {
        const [a, half] = [(Math.PI * i) / 16, 0.075]
        const at = (deg: number, k: number) => `${n(x + Math.cos(deg) * r * k)} ${n(y + Math.sin(deg) * r * k)}`
        rays += `M${at(a - half, 0.5)}L${at(a, i % 2 ? 0.84 : 1)}L${at(a + half, 0.5)}Z`
    }
    return bands(b, "rows", ["#6cb4e4", "#f7fafc", "#6cb4e4"]) + `<g fill="#f2ae1c" stroke="#a86a10" stroke-width="${n(r * 0.012)}"><path d="${rays}"/><circle cx="${n(x)}" cy="${n(y)}" r="${n(r * 0.56)}"/></g>`
})
const brazil = flag((b) => {
    const { x, y, r } = emblem(b), area = seen(b)
    const m = area.h * 0.05
    const half = Math.min(x - m, b.w - x - m, area.h * 0.95)
    const ball = Math.min(r * 0.72, area.h * 0.3)
    return bands(b, "rows", ["#009739"]) + `<path d="M${n(x)} ${n(m)}L${n(x + half)} ${n(y)} ${n(x)} ${n(area.h - m)} ${n(x - half)} ${n(y)}Z" fill="#fedd00"/><circle cx="${n(x)}" cy="${n(y)}" r="${n(ball)}" fill="#012169"/>` +
        `<path d="M${n(x - ball * 0.98)} ${n(y - ball * 0.17)}Q${n(x)} ${n(y - ball * 0.43)} ${n(x + ball * 0.93)} ${n(y + ball * 0.35)}" fill="none" stroke="#fff" stroke-width="${n(ball * 0.17)}"/>`
})
const portugal = flag((b) => {
    const { y, r } = emblem(b), area = seen(b)
    const x = area.x + area.w * 0.4
    const k = r * 0.8
    // La esfera armilar: el aro, el ecuador, un meridiano y la banda cruzada
    const ring = (rx: number, ry: number, turn = 0) => `<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(k * rx)}" ry="${n(k * ry)}"${turn ? ` transform="rotate(${turn} ${n(x)} ${n(y)})"` : ""}/>`
    return `<rect width="${n(x)}" height="${b.h}" fill="#046a38"/><rect x="${n(x)}" width="${n(b.w - x)}" height="${b.h}" fill="#da291c"/><g fill="none" stroke="#ffe900" stroke-width="${n(k * 0.11)}">${ring(1, 1)}${ring(1, 0.3)}${ring(0.3, 1)}${ring(1, 0.42, -35)}</g>` +
        `<path d="M${n(x - k * 0.46)} ${n(y - k * 0.55)}H${n(x + k * 0.46)}V${n(y + k * 0.1)}A${n(k * 0.46)} ${n(k * 0.46)} 0 0 1 ${n(x - k * 0.46)} ${n(y + k * 0.1)}Z" fill="#fff" stroke="#da291c" stroke-width="${n(k * 0.16)}"/>`
})
const france = flag((b) => bands(b, "cols", ["#0a2a8c", "#f7f8fa", "#e1000f"]))
const italy = flag((b) => bands(b, "cols", ["#008c45", "#f4f5f0", "#cd212a"]))
const germany = flag((b) => bands(b, "rows", ["#101010", "#dd0000", "#ffcc00"]))
const england = flag((b) => {
    const { x } = halo(b), { h } = seen(b)
    const y = h / 2, t = Math.min(b.w, h) * 0.2
    return bands(b, "rows", ["#f4f6f8"]) + `<path d="M${n(x - t / 2)} 0H${n(x + t / 2)}V${b.h}H${n(x - t / 2)}ZM0 ${n(y - t / 2)}H${b.w}V${n(y + t / 2)}H0Z" fill="#ce1124"/>`
})

export const COLOR_ART = {
    spain, argentina, brazil, portugal, france, italy, germany, england,
} satisfies Partial<Record<BackgroundKey, Art>>
