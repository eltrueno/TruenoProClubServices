import { YEAR_DIGITS, base, dice, fill, grad, n, type Art, type Box } from "./backgroundKit.js"
import { halo } from "./backgroundTeams.js"
import { CASE_POINTS_ICON } from "./levels.js"
import type { BackgroundKey } from "./playerStyle.js"

/** Los fondos de los malos: el del robo y los de las rojas. Lo que cuenta algo va a los lados de la cabeza */
const stache = (paint: string) => `<path d="${CASE_POINTS_ICON}" fill="${paint}"/>`

/** Letras y cifras de un solo trazo, en 10×16: el texto de un SVG depende de las fuentes de quien lo pinta */
const GLYPHS: Record<string, string> = {
    ...YEAR_DIGITS,
    1: "M2 4.5L6 1V15",
    5: "M8.4 1H2.4L1.9 7.2C6 5 8.8 7.3 8.8 10.6A3.9 3.9 0 0 1 1.2 12.2",
    7: "M1.2 1H8.8L4 15",
    8: "M5 1A3.2 3.2 0 1 1 5 7.4 3.2 3.2 0 1 1 5 1ZM5 7.4A3.8 3.8 0 1 1 5 15 3.8 3.8 0 1 1 5 7.4Z",
    9: "M2 14.4C6 13.4 8.8 9.5 8.8 4.8A3.8 3.8 0 1 0 1.2 4.8 3.8 3.8 0 0 0 8.7 5.6",
    A: "M1 15L5 1.5 9 15M2.6 10.5H7.4",
    B: "M1.8 1.5H5.2A3.2 3.2 0 0 1 5.2 7.9H1.8M5.2 7.9A3.3 3.3 0 0 1 5.2 14.5H1.8V1.5",
    C: "M8.7 4.6C8.3 2.4 6.9 1.3 5.1 1.3 2.7 1.3 1.5 3.3 1.5 8S2.7 14.7 5.1 14.7C6.9 14.7 8.3 13.6 8.7 11.4",
    E: "M8.6 1.5H1.8V14.5H8.6M1.8 8H7",
    M: "M1.2 15V1.5L5 9 8.8 1.5V15",
    N: "M1.5 15V1.5L8.5 14.5V1",
    O: YEAR_DIGITS[0],
    P: "M1.8 15V1.5H5.2A3.6 3.6 0 0 1 5.2 8.7H1.8",
    R: "M1.8 15V1.5H5.2A3.4 3.4 0 0 1 5.2 8.3H1.8M5 8.3L8.8 15",
    S: "M8.6 4.3C8.4 2.1 6.9 1.3 5 1.3 2.8 1.3 1.4 2.6 1.4 4.5 1.4 8.7 8.7 7.1 8.7 11.3 8.7 13.5 7.1 14.7 5 14.7 2.9 14.7 1.4 13.7 1.2 11.4",
    U: "M1.5 1V10.5A3.5 3.7 0 0 0 8.5 10.5V1",
}
/** Un texto que ocupa justo `w`×`h`, con `x`, `y` en su centro. El color lo pone quien lo envuelve (`stroke`) */
const write = (text: string, x: number, y: number, w: number, h: number, weight = 2.8) => {
    const [kx, ky] = [w / (text.length * 12.5 - 2.5 + weight), h / (13.5 + weight)]
    const two = (v: number) => Math.round(v * 1000) / 1000
    return `<g transform="translate(${n(x)} ${n(y)}) scale(${two(kx)} ${two(ky)}) translate(${-(text.length * 12.5 - 2.5) / 2} -8)" stroke-width="${weight}">${[...text].map((c, i) => `<path transform="translate(${i * 12.5} 0)" d="${GLYPHS[c]}"/>`).join("")}</g>`
}

/** El hueco a cada lado de la cabeza: a qué distancia cae su centro, cuánto mide y a qué altura (en las cartas, por debajo del número que se escribe arriba) */
const sides = (b: Box) => {
    const { x, y, r } = halo(b)
    const ratio = b.w / b.h
    const [dx, cw] = ratio > 3 ? [r * 1.45, r * 1.05] : ratio > 1.2 ? [r * 1.02, r * 0.74] : [r * 0.79, r * 0.62]
    return { x, y, r, dx, cw, wide: ratio > 1.7, card: ratio < 1, cy: y + r * (ratio > 1.7 ? 0.1 : ratio > 1.2 ? 0.26 : ratio === 1 ? 0.28 : 0.46) }
}

/** La puerta de una caja fuerte alrededor de la cabeza, con los lingotes dentro y los billetes por el aire */
const vault: Art = (b) => {
    const { w, h, u } = b
    const { x, y, r, wide } = sides(b)
    const roll = dice(83)
    const cy = y + r * 0.22
    const R = r * (wide ? 1.12 : 1.1), hole = R * 0.83
    const around = (count: number, make: (deg: number) => string) => Array.from({ length: count }, (_, i) => make((360 / count) * i)).join("")
    // Las cajas de seguridad de la pared
    const [bw, bh] = [u * 1.25, u * 0.72]
    let boxes = "", locks = ""
    for (let j = 0; j * bh < h; j++) for (let i = -1; i * bw < w; i++) {
        const [bx, by] = [x % bw + i * bw, j * bh]
        boxes += `M${n(bx + 2)} ${n(by + 2)}h${n(bw - 4)}v${n(bh - 4)}h${n(4 - bw)}Z`
        locks += `M${n(bx + bw * 0.8)} ${n(by + bh * 0.42)}v${n(bh * 0.16)}`
    }
    const steel = grad("s", [[0, "#eef3f8"], [0.45, "#8d9aab"], [1, "#3d4857"]])
    const door = (dx: number, s: number) => `<g transform="translate(${n(dx)} ${n(cy)})"><circle r="${n(s)}" fill="url(#s)" stroke="#141b25" stroke-width="${n(s * 0.05)}"/><circle r="${n(s * 0.8)}" fill="#566275" stroke="#dfe7ef" stroke-opacity=".5" stroke-width="${n(s * 0.02)}"/>` +
        around(12, (a) => `<circle transform="rotate(${a})" cy="${n(-s * 0.9)}" r="${n(s * 0.045)}" fill="#1f2834"/>`) +
        `<g stroke="#c3ccd7" stroke-width="${n(s * 0.085)}" stroke-linecap="round">${around(6, (a) => `<path transform="rotate(${a})" d="M0 0V${n(-s * 0.62)}"/>`)}</g><circle r="${n(s * 0.44)}" fill="none" stroke="#d6dee7" stroke-width="${n(s * 0.075)}"/><circle r="${n(s * 0.17)}" fill="#f0b93a" stroke="#6b4305" stroke-width="${n(s * 0.03)}"/></g>`
    // Dos montones, uno a cada lado: lo de en medio lo tapa el jugador
    const [iw, ih] = [hole * 0.4, hole * 0.17]
    let gold = ""
    for (const side of [-1, 1]) for (let row = 0; row < 7; row++) for (let i = 0; i < 4; i++) {
        const width = 1 + row * 0.5
        if (i >= width + 0.5) continue
        gold += `<use href="#g" x="${n(x + side * hole * 0.62 + (i - (Math.ceil(width) - 1) / 2) * iw)}" y="${n(cy - hole * 0.12 + row * ih)}"/>`
    }
    const ingot = `<g id="g"><path d="M${n(-iw * 0.36)} ${n(-ih * 0.45)}H${n(iw * 0.36)}L${n(iw * 0.48)} ${n(ih * 0.45)}H${n(-iw * 0.48)}Z" fill="url(#o)" stroke="#6d4204" stroke-width="${n(ih * 0.09)}" stroke-linejoin="round"/><path d="M${n(-iw * 0.3)} ${n(-ih * 0.25)}H${n(iw * 0.22)}" stroke="#fff8d8" stroke-width="${n(ih * 0.12)}" stroke-linecap="round"/></g>`
    const bill = `<g id="m"><rect x="-13" y="-7" width="26" height="14" rx="1.2" fill="#8fd08a" stroke="#1d5a34" stroke-width="1.1"/><rect x="-10.8" y="-4.9" width="21.6" height="9.8" rx=".6" fill="none" stroke="#1d5a34" stroke-width=".7"/><circle r="4.3" fill="#d9f2cd"/><g transform="scale(.3) translate(-12 -12)">${stache("#1d5a34")}</g></g>`
    let bills = ""
    const count = Math.max(6, Math.round(w / (u * 0.95)))
    for (let i = 0; i < count; i++) bills += `<use href="#m" transform="translate(${n(((i + 0.5 + (roll() - 0.5) * 0.7) / count) * w)} ${n(h * (0.07 + ((i * 0.37) % 1) * 0.72))}) rotate(${n(roll() * 100 - 50)}) scale(${n(u * (0.026 + roll() * 0.013) * 100) / 100})"/>`
    return base(b, "#4c5a6d", "#121820") + `<path d="${boxes}" fill="#000" fill-opacity=".16" stroke="#a9b8ca" stroke-opacity=".28" stroke-width="1"/><path d="${locks}" stroke="#d9b45a" stroke-opacity=".7" stroke-width="${n(u * 0.07)}" stroke-linecap="round"/>` +
        steel + grad("o", [[0, "#fff0a8"], [0.45, "#f0b52c"], [1, "#a4650a"]]) + `<defs>${ingot}${bill}<clipPath id="c"><circle cx="${n(x)}" cy="${n(cy)}" r="${n(hole)}"/></clipPath><radialGradient id="l"><stop offset="0" stop-color="#fff1b8"/><stop offset=".55" stop-color="#d08a1c"/><stop offset="1" stop-color="#4a2905"/></radialGradient></defs>` +
        (wide ? door(x + R * 2.05, R * 0.92) : "") +
        `<circle cx="${n(x)}" cy="${n(cy)}" r="${n(R)}" fill="url(#s)" stroke="#10161e" stroke-width="${n(R * 0.03)}"/><g fill="#1f2834">${around(16, (a) => `<circle transform="translate(${n(x)} ${n(cy)}) rotate(${a})" cy="${n((R + hole) / -2)}" r="${n(R * 0.032)}"/>`)}</g>` +
        `<g clip-path="url(#c)"><circle cx="${n(x)}" cy="${n(cy)}" r="${n(hole)}" fill="url(#l)"/>${gold}</g><circle cx="${n(x)}" cy="${n(cy)}" r="${n(hole)}" fill="none" stroke="#10161e" stroke-width="${n(R * 0.035)}"/>${bills}`
}

/** La foto de la comisaría: la pared con las alturas y las luces de la sirena, roja a un lado y azul al otro */
const mugshot: Art = (b) => {
    const { w, h } = b
    const { x, y, r, dx, cw, wide, card } = sides(b)
    const step = r * 0.44
    const size = step * 0.42
    const top = y - r * 0.42
    let bands = "", lines = "", ticks = "", heights = ""
    // La raya de 190 cae a la altura del pelo
    for (let i = -3; top + i * step < h + step; i++) {
        const ly = top + i * step
        // En las cartas, arriba va un número: las alturas empiezan debajo
        const tall = (card ? 200 : 190) - i * 10
        const shown = tall >= 150 && tall <= 200 && !(card && i < 2)
        if (i % 2) bands += `M0 ${n(ly)}H${w}v${n(step)}H0Z`
        lines += `M0 ${n(ly)}H${w}`
        for (const at of wide ? [-dx * 1.95, -dx * 0.98, dx * 0.98, dx * 1.95] : [-dx, dx]) {
            const cx = x + at
            for (const t of [0.25, 0.5, 0.75]) ticks += `M${n(cx + (at < 0 ? -1 : 1) * cw * 0.52)} ${n(ly + step * t)}h${n((at < 0 ? 1 : -1) * cw * (t === 0.5 ? 0.26 : 0.16))}`
            if (shown) heights += write(String(tall), cx, ly - size * 0.78, size * 2.1, size, 2.6)
        }
    }
    const light = (id: string, color: string) => `<radialGradient id="${id}"><stop offset="0" stop-color="${color}" stop-opacity=".95"/><stop offset=".5" stop-color="${color}" stop-opacity=".5"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`
    const lamp = (id: string, side: number) => `<circle cx="${n(x + side * r * (wide ? 2.1 : 1.35))}" cy="${n(y + r * 0.1)}" r="${n(r * (wide ? 2.4 : 1.5))}" fill="url(#${id})"/>`
    return base(b, "#b4bcc8", "#4b5463") + light("r", "#ff1d2d") + light("a", "#1b5cff") + lamp("r", -1) + lamp("a", 1) + `<path d="${bands}" fill="#0b1018" fill-opacity=".14"/>` +
        `<g fill="none" stroke="#0e131b"><path d="${lines}" stroke-width="${n(r * 0.022)}"/><path d="${ticks}" stroke-width="${n(r * 0.013)}"/><g stroke="#fff" stroke-linecap="round" stroke-linejoin="round">${heights}</g></g>`
}

/** Una carnicería de barrio: azulejo, toldo y el género colgado, con el cuchillo clavado en la pared */
const butcher: Art = (b) => {
    const { w, h, u } = b
    const { x, y, r, dx, cw, wide } = sides(b)
    const tile = u * 0.62
    let joints = ""
    for (let ty = 0; ty < h; ty += tile) joints += `M0 ${n(ty)}H${w}`
    for (let tx = (x % tile) - tile; tx < w; tx += tile) joints += `M${n(tx)} 0V${h}`
    // El toldo
    const drop = Math.max(h * 0.07, u * 0.34)
    const count = Math.max(5, Math.round(w / (u * 0.72))) | 1
    const stripe = w / count
    const scallops = [0, 1].map((odd) => {
        let d = ""
        for (let i = odd; i < count; i += 2) d += `M${n(i * stripe)} 0H${n((i + 1) * stripe)}V${n(drop)}A${n(stripe / 2)} ${n(stripe * 0.42)} 0 0 1 ${n(i * stripe)} ${n(drop)}Z`
        return `<path d="${d}" fill="${odd ? "#fdf6ea" : "#c9202c"}"/>`
    }).join("")
    const rail = drop + u * 0.42
    // Cada pieza cuelga de su gancho, en una caja de 40×80 con el gancho en (20, 0)
    const hook = `<path d="M20 -6V3C20 9 27 9 27 4" fill="none" stroke="#39434f" stroke-width="2.4" stroke-linecap="round"/>`
    const ham = `${hook}<path d="M16.5 5H23.5L24.5 17C35 23 39 35 36 50 33 64 25 72 17 69 6 65 1 53 4 39 6 29 11 22 15.5 17Z" fill="#a8432c" stroke="#4d160c" stroke-width="1.8"/><path d="M23 19C32 25 35.5 36 33 49 30.5 61 24 67.5 18 66.5 27 58 29 36 23 19Z" fill="#f2cfa0"/><path d="M12 33C9 40 8.5 48 11 55" fill="none" stroke="#dc8060" stroke-width="2.6" stroke-linecap="round"/><path d="M16 5H24L23.5 11H16.5Z" fill="#2d1a14"/>`
    const link = (cy: number, lean: number, paint: string, spots: string) => `<g transform="translate(20 ${cy}) rotate(${lean})"><rect x="-6.5" y="-10.5" width="13" height="21" rx="6.5" fill="${paint}" stroke="#3f0c0a" stroke-width="1.6"/><path d="M-2.8 -5V3" stroke="#fff" stroke-opacity=".45" stroke-width="2" stroke-linecap="round"/><path d="M2.5 -4h.01M1 2h.01M3 6h.01" stroke="${spots}" stroke-width="2.2" stroke-linecap="round"/></g>`
    const string = (paint: string, spots: string) => `${hook}<path d="M20 4V76" stroke="#e9dcc3" stroke-width="2"/>${[17, 38, 59].map((cy, i) => link(cy, i % 2 ? -9 : 8, paint, spots)).join("")}`
    const cleaver = `<path d="M-1 53L4 60 0 64M42 51L37 58 41 63" fill="none" stroke="#4c5a62" stroke-width="1.5" stroke-linecap="round"/><g transform="rotate(-14 20 40)"><path d="M17 -4H25V22H17Z" fill="#6b3a1c" stroke="#2c1406" stroke-width="1.7" stroke-linejoin="round"/><path d="M21 2h.01M21 9h.01M21 16h.01" stroke="#f1d9a6" stroke-width="2.6" stroke-linecap="round"/><path d="M5 22H37V56C27 60 15 60 5 56Z" fill="url(#k)" stroke="#28323c" stroke-width="1.8" stroke-linejoin="round"/><path d="M5 50C15 54 27 54 37 50V56C27 60 15 60 5 56Z" fill="#fff" fill-opacity=".85"/><circle cx="31" cy="28" r="2.6" fill="#5d6a75"/></g>`
    const k = (r * (wide ? 1.3 : 1)) / 80
    const place = (id: string, cx: number, cy: number, s = 1) => `<use href="#${id}" transform="translate(${n(cx - 20 * k * s)} ${n(cy)}) scale(${Math.round(k * s * 100) / 100})"/>`
    const far = [place("h", x - dx * 1.95, rail), place("j", x - dx * 1.45, rail), place("n", x - dx * 0.98, rail), place("j", x + dx * 0.92, rail), place("h", x + dx * 1.4, rail), place("k1", x + dx * 1.86, rail + u * 0.25)]
    const near = [place("j", x - dx * 1, rail), place("h", x + dx * 0.66, rail), place("k1", x + dx * 1.04, rail + r * 0.42, 0.95)]
    return base(b, "#d3dee0", "#75878c") + `<path d="${joints}" stroke="#5d7076" stroke-opacity=".42" stroke-width="${n(u * 0.035)}"/>` + grad("k", [[0, "#f3f7fa"], [1, "#94a3b0"]], `x1="0" y1="0" x2="1" y2="1"`) +
        `<defs><g id="j">${ham}</g><g id="h">${string("#b3261f", "#ffd9b0")}</g><g id="n">${string("#44201d", "#efe0cf")}</g><g id="k1">${cleaver}</g></defs>` +
        `<path d="M0 ${n(rail)}H${w}" stroke="#4d5964" stroke-width="${n(u * 0.12)}"/><path d="M0 ${n(rail - u * 0.03)}H${w}" stroke="#eef4f8" stroke-width="${n(u * 0.035)}"/>` +
        `${(wide ? far : near).join("")}<path d="M0 0H${w}V${n(drop + u * 0.42)}H0Z" fill="url(#t)"/>${grad("t", [[0, "#000", 0.35], [1, "#000", 0]])}${scallops}`
}

/** El cartel del oeste, con el jugador en medio: a un lado «SE BUSCA» y al otro la recompensa */
const wanted: Art = (b) => {
    const { w, h, u } = b
    const { x, r, dx, cw, cy, wide } = sides(b)
    const roll = dice(97)
    let planks = "", grain = ""
    const board = u * 1.15
    for (let px = 0; px < w; px += board) {
        planks += `M${n(px)} 0V${h}`
        for (let i = 0; i < 3; i++) { const gx = px + board * (0.2 + roll() * 0.6); grain += `M${n(gx)} ${n(roll() * h * 0.5)}q${n(board * 0.14)} ${n(h * 0.15)} 0 ${n(h * (0.25 + roll() * 0.25))}` }
    }
    // El papel, con los bordes comidos
    const m = u * 0.2
    const [pw, ph] = wide ? [dx * 2 + cw * 1.24, h - m * 2] : [w - m * 2, h - m * 2]
    const [left, up] = wide ? [x - pw / 2, m] : [m, m]
    const points: string[] = []
    const edge = (x0: number, y0: number, x1: number, y1: number) => {
        const count = Math.round(Math.hypot(x1 - x0, y1 - y0) / (u * 0.32))
        for (let i = 0; i < count; i++) points.push(`${n(x0 + ((x1 - x0) * i) / count + (roll() - 0.5) * u * 0.13)} ${n(y0 + ((y1 - y0) * i) / count + (roll() - 0.5) * u * 0.13)}`)
    }
    edge(left, up, left + pw, up); edge(left + pw, up, left + pw, up + ph); edge(left + pw, up + ph, left, up + ph); edge(left, up + ph, left, up)
    const paper = `M${points.join("L")}Z`
    const line = (gap: number, width: number) => `<rect x="${n(left + gap)}" y="${n(up + gap)}" width="${n(pw - gap * 2)}" height="${n(ph - gap * 2)}" stroke-width="${n(width)}"/>`
    const nail = (nx: number, ny: number) => `<circle cx="${n(nx)}" cy="${n(ny)}" r="${n(u * 0.09)}"/>`
    const shot = (sx: number, sy: number) => `<circle cx="${n(sx)}" cy="${n(sy)}" r="${n(u * 0.19)}" fill="#8a5c27" fill-opacity=".55"/><circle cx="${n(sx)}" cy="${n(sy)}" r="${n(u * 0.1)}" fill="#1d1007"/>`
    // En las formas estrechas, metido lo justo para no pisar el recuadro
    const inset = wide ? dx : Math.min(dx, w - x - m - u * 0.2 - cw * 0.48)
    const [l, t] = [x - inset, x + inset]
    const g = (cw / 84) * (wide ? 1 : 0.94)
    // En la cabecera sobra pared: otros dos carteles, más viejos
    const old = (ox: number, turn: number) => `<g transform="translate(${n(ox)} ${n(h * 0.46)}) rotate(${turn}) scale(${n(r * 0.0125 * 100) / 100})"><path d="M-40 -52L38 -54 41 50 -38 54Z" fill="#c79f5f" stroke="#7a4d1f" stroke-width="1.5"/><g fill="none" stroke="#4a2a11" stroke-linecap="round" stroke-linejoin="round">${write("SE", -21, -36, 17, 14, 3)}${write("BUSCA", 11, -36, 40, 14, 3)}</g><rect x="-28" y="-24" width="56" height="46" fill="#a87c40" stroke="#4a2a11" stroke-width="1.2"/><g transform="scale(1.7) translate(-12 -12.5)">${stache("#4a2a11")}</g><path d="M-28 32H28M-20 40H20" stroke="#4a2a11" stroke-width="3"/><circle cy="-48" r="2.4" fill="#20140b"/></g>`
    return fill(b, "#5b3a20") + `<path d="${planks}" stroke="#26150a" stroke-width="${n(u * 0.07)}"/><path d="${grain}" fill="none" stroke="#2f1b0d" stroke-opacity=".6" stroke-width="${n(u * 0.03)}"/>` +
        (wide ? old(x - r * 3.3, -6) + old(x + r * 3.25, 5) : "") + `<path d="${paper}" transform="translate(${n(u * 0.05)} ${n(u * 0.08)})" fill="#000" fill-opacity=".45"/><radialGradient id="g" gradientUnits="userSpaceOnUse" cx="${n(x)}" cy="${n(cy)}" r="${n(Math.max(pw, ph) * 0.62)}"><stop offset="0" stop-color="#f6e3b4"/><stop offset=".6" stop-color="#e6c788"/><stop offset="1" stop-color="#b98544"/></radialGradient><path d="${paper}" fill="url(#g)" stroke="#7a4d1f" stroke-width="${n(u * 0.05)}" stroke-linejoin="round"/>` +
        `<g fill="none" stroke="#4a2a11" stroke-linecap="round" stroke-linejoin="round"><g stroke-opacity=".75">${line(u * 0.1, u * 0.05)}${line(u * 0.19, u * 0.02)}</g>` +
        `${write("SE", l, cy - 25 * g, 60 * g, 40 * g, 3.4)}${write("BUSCA", l, cy + 19 * g, 82 * g, 34 * g, 3.4)}` +
        `${write("RECOMPENSA", t, cy - 34 * g, 82 * g, 17 * g, 2.8)}${write("5000", t, cy - 4 * g, 74 * g, 33 * g, 3.2)}</g>` +
        `<g transform="translate(${n(t)} ${n(cy + 29 * g)}) scale(${n(g * 2.2)}) translate(-12 -12)">${stache("#4a2a11")}</g>` +
        `<g fill="#20140b">${nail(left + pw * 0.05 + u * 0.1, up + u * 0.13)}${nail(left + pw * 0.95 - u * 0.1, up + u * 0.13)}</g>${shot(l + cw * 0.36, cy - cw * 0.72)}${shot(t - cw * 0.3, cy + cw * 0.74)}${shot(l - cw * 0.22, cy + cw * 0.72)}`
}

export const OUTLAW_ART = { vault, mugshot, butcher, wanted } satisfies Partial<Record<BackgroundKey, (b: Box) => string>>
