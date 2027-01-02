/** Color de una nota, igual en toda la web */
export const ratingTone = (r: number) => (r >= 8 ? "bg-success text-success-content" : r >= 7 ? "bg-lime-500 text-black" : r >= 6 ? "bg-warning text-warning-content" : "bg-error text-error-content")

const ROW_Y: Record<string, number> = { forward: 13, midfielder: 37, defender: 66, goalkeeper: 88 }

/** Dónde va cada uno en el campo (en %), por su posición: EA solo da la general, así que en cada línea van repartidos a lo ancho */
export function placeOnPitch<T extends { position: string }>(players: readonly T[]): { p: T; x: number; y: number; w: number; small: boolean }[] {
    const rows: Record<string, T[]> = {}
    for (const p of players) (rows[p.position] ??= []).push(p)
    return Object.entries(rows).flatMap(([pos, list]) => list.map((p, i) => {
        // Con 5 o más en una línea (p. ej. el medio campo), en zigzag: uno arriba y otro abajo, para que
        // los de al lado no se pisen y cada uno tenga el doble de ancho para su nombre
        const zigzag = list.length >= 5
        const y = (ROW_Y[pos] ?? 50) + (zigzag ? (i % 2 ? 8 : -8) : 0)
        const w = zigzag ? Math.min(30, 188 / (list.length + 1)) : Math.min(24, 94 / (list.length + 0.5))
        return { p, x: ((i + 1) / (list.length + 1)) * 100, y, w, small: zigzag }
    }))
}
