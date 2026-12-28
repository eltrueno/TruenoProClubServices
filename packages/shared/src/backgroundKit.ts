/** Ayudas para dibujar los fondos en SVG (backgroundArt.ts, backgroundThemes.ts y backgroundColors.ts) */
export interface Box { w: number; h: number; /** lado del motivo que se repite */ u: number; /** forma `…Top`: los datos van debajo del dibujo, no encima */ clear?: boolean }
export type Art = (b: Box) => string

export const n = (v: number) => Math.round(v * 10) / 10
/** Siempre la misma tirada: el dibujo no cambia entre páginas */
export const dice = (seed: number) => () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
}
export const grad = (id: string, stops: [offset: number, color: string, opacity?: number][], attrs = `x1="0" y1="0" x2="0" y2="1"`) =>
    `<linearGradient id="${id}" ${attrs}>${stops.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join("")}</linearGradient>`
export const glow = (id: string, color: string, opacity: number) =>
    `<radialGradient id="${id}"><stop offset="0" stop-color="${color}" stop-opacity="${opacity}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`
export const fill = ({ w, h }: Box, paint: string) => `<rect width="${w}" height="${h}" fill="${paint}"/>`
/** Base opaca de los fondos con color propio */
export const base = (b: Box, top: string, bottom: string) => grad("b", [[0, top], [1, bottom]]) + fill(b, "url(#b)")

/** Un motivo de 24×24 al tresbolillo, con el giro y el tamaño alternados */
export function scatter({ w, h, u }: Box, piece: (i: number) => string, { gap = 1.75, turn = 16, seed = 7 } = {}): string {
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

/** Las cifras de 2026, cada una en 10×16 y de un solo trazo: el texto de un SVG depende de las fuentes de quien lo pinta */
export const YEAR_DIGITS = {
    2: "M1.2 4.6A3.8 3.8 0 0 1 8.8 4.6C8.8 8.4 1.2 10.6 1.2 15H9",
    0: "M5 1A3.8 3.8 0 0 1 8.8 4.8V11.2A3.8 3.8 0 0 1 1.2 11.2V4.8A3.8 3.8 0 0 1 5 1Z",
    6: "M8 1.6C4 2.6 1.2 6.5 1.2 11.2A3.8 3.8 0 1 0 8.8 11.2 3.8 3.8 0 0 0 1.3 10.4",
} as const

export const BAT = `<path d="M12 9.500L13 8 13.6 9.800C16 8.5 19.5 8.2 23 10 20.5 10.6 19.8 12 19.6 13.8 18 12.7 16.3 13 15.2 14.6 14.3 13.7 13 14 12 16.5 11 14 9.7 13.7 8.8 14.6 7.7 13 6 12.7 4.4 13.8 4.2 12 3.5 10.6 1 10 4.5 8.2 8 8.5 10.4 9.800L11 8Z"/>`
