import { YEAR_DIGITS, base, dice, fill, glow, grad, n, scatter, type Art, type Box } from "./backgroundKit.js"
import { halo } from "./backgroundTeams.js"
import { CASE_POINTS_ICON } from "./levels.js"
import type { BackgroundKey } from "./playerStyle.js"

/** Fondos de un logro concreto y el de los subs. Traen su color */
const stache = (paint: string) => `<path d="${CASE_POINTS_ICON}" fill="${paint}"/>`
const HEART = "M12 20.5C4 15 2 11.5 2.5 8 3 5 5.3 3.5 7.7 3.5 9.5 3.5 11.2 4.5 12 6.2 12.8 4.5 14.5 3.5 16.3 3.5 18.7 3.5 21 5 21.5 8 22 11.5 20 15 12 20.5Z"

const SPADE = "M12 3C13.5 7 20 9.5 20 14.3A4 4 0 0 1 13.2 16.8L14.5 21H9.5L10.8 16.8A4 4 0 0 1 4 14.3C4 9.5 10.5 7 12 3Z"

/** Cifras de palo seco (10×16 cada una): el texto de un SVG depende de las fuentes de quien lo pinta */
const SEVEN = "M0 0H10V3L5 16H1.2L6 3.5H0Z"
const ONE = "M0 3L4 0H7V16H3.5V4.5L0 6Z"

const live: Art = (b) => {
    const { w, h, u } = b
    let rings = ""
    for (let i = 1; i <= Math.ceil((w + h) / (u * 2.6)); i++) rings += `<circle cx="${n(w / 2)}" cy="${n(h * 0.38)}" r="${n(i * u * 1.25)}" opacity="${n(Math.max(1, 5.5 - i) * 10) / 100}"/>`
    const bubble = `<path d="M4 3H20Q22.5 3 22.5 5.5V14Q22.5 16.5 20 16.5H10L5 21V16.5H4Q1.5 16.5 1.5 14V5.5Q1.5 3 4 3Z" fill="#a56bff" stroke="#e2d2ff" stroke-width=".9"/><g transform="translate(5.4 3.2) scale(.55)">${stache("#fff")}</g>`
    return base(b, "#6d28d9", "#1b0b3b") + `<g fill="none" stroke="#c9adff" stroke-width="${n(u * 0.06)}">${rings}</g>` +
        scatter(b, (i) => [bubble, stache("#fff"), `<path d="${HEART}" fill="#ff5fa8"/>`][i % 3]!, { turn: 16, gap: 1.6, seed: 37 })
}

/** La presentación de un fichaje: el panel con los logos, un foco y los flashes de la prensa */
const photocall: Art = (b) => {
    const { w, h, u } = b
    const { x, y, r } = halo(b)
    const roll = dice(61)
    const [cw, ch] = [u * 1.5, u * 0.95]
    const cols = Math.ceil(w / cw / 2) + 1, rows = Math.ceil(h / ch) + 1
    const shield = "M12 2.5L20.5 5.5V12C20.5 17 17 20.3 12 22 7 20.3 3.500 17 3.5 12V5.5Z"
    let logos = ""
    for (let row = 0; row < rows; row++) for (let c = -cols; c <= cols; c++) {
        logos += `<use href="#${(row + c) % 2 ? "s" : "m"}" x="${n(x + (c + (row % 2 ? 0.5 : 0)) * cw)}" y="${n((row + 0.45) * ch)}"/>`
    }
    const k = Math.round((u / 24) * 62) / 100
    const mark = (id: string, svg: string, size = 1) => `<g id="${id}"><g transform="scale(${n(k * size * 100) / 100}) translate(-12 -12)">${svg}</g></g>`
    const flash = (fx: number, fy: number, s: number) => {
        const ray = (len: number, wide: number, turn: number) => `<path d="M0 ${n(-len)}L${n(wide)} 0 0 ${n(len)} ${n(-wide)} 0Z" transform="rotate(${turn})"/>`
        return `<g transform="translate(${n(fx)} ${n(fy)}) rotate(${n(roll() * 24 - 12)})" fill="#fff"><circle r="${n(s)}" fill="url(#h)"/>${ray(s, s * 0.05, 0)}${ray(s * 0.85, s * 0.05, 90)}${ray(s * 0.45, s * 0.045, 45)}${ray(s * 0.45, s * 0.045, 135)}<circle r="${n(s * 0.13)}"/></g>`
    }
    // Alrededor del jugador, nunca detrás de la cara
    const spots = w === h ? [[-0.82, -0.62, 0.42], [0.86, -0.3, 0.5]] : [[-0.98, -0.42, 0.44], [1.02, -0.62, 0.36], [0.95, 0.42, 0.5], [-0.9, 0.62, 0.32], [-2.1, 0.05, 0.5], [2.1, 0.1, 0.44], [-3.1, -0.4, 0.3], [2.9, -0.45, 0.36]]
    return base(b, "#26324d", "#0a0e19") + `<defs>${mark("m", stache("#fff"), 1.25)}${mark("s", `<path d="${shield}" fill="none" stroke="#f4c95d" stroke-width="2.2" stroke-linejoin="round"/><g transform="translate(6 6) scale(.5)">${stache("#f4c95d")}</g>`)}</defs>` +
        glow("l", "#dbe7ff", 0.5) + glow("h", "#eaf2ff", 0.75) + `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r * 1.9)}" fill="url(#l)"/><g opacity=".62">${logos}</g>` +
        spots.map(([dx, dy, s]) => flash(x + dx! * r, y + dy! * r, r * s!)).join("")
}

const galaxy: Art = (b) => {
    const { w, h, u } = b
    const roll = dice(43)
    // Puntos de tres tamaños, cada uno en un solo trazado: son muchos
    const sky = ["", "", ""]
    for (let i = 0; i < Math.round((w * h) / (u * u) * 2.6); i++) sky[i % 3] += `M${Math.round(roll() * w)} ${Math.round(roll() * h)}h.1`
    const stars = sky.map((d, i) => `<path d="${d}" stroke-width="${n(u * [0.03, 0.05, 0.08][i]!)}" stroke-opacity="${[0.5, 0.75, 0.95][i]}"/>`).join("")
    const [cx, cy] = [w / 2, h * 0.42]
    const nebula = (rx: number, ry: number) => `<ellipse cx="${n(cx)}" cy="${n(cy)}" rx="${n(rx)}" ry="${n(ry)}" fill="url(#n)"/>`
    const r = u * 0.55
    const [px, py] = w > h * 1.2 ? [w * 0.72, h * 0.27] : [w * 0.79, h * 0.2]
    return base(b, "#1d1152", "#05030f") + grad("p", [[0, "#ffd48a"], [1, "#b9512a"]]) + grad("q", [[0, "#7fe3f5"], [1, "#1f6fa3"]]) +
        `<radialGradient id="n"><stop offset="0" stop-color="#ff8ade" stop-opacity=".8"/><stop offset=".5" stop-color="#6b5bff" stop-opacity=".42"/><stop offset="1" stop-color="#6b5bff" stop-opacity="0"/></radialGradient>` +
        `<g transform="rotate(${w > h * 1.5 ? -12 : -28} ${n(cx)} ${n(cy)})">${nebula(w * 0.75, h * 0.24)}${nebula(w * 0.32, h * 0.08)}</g><g stroke="#fff" stroke-linecap="round">${stars}</g>` +
        `<circle cx="${n(px)}" cy="${n(py)}" r="${n(r)}" fill="url(#p)"/><ellipse cx="${n(px)}" cy="${n(py)}" rx="${n(r * 1.75)}" ry="${n(r * 0.4)}" fill="none" stroke="#ffe7bd" stroke-width="${n(r * 0.14)}" transform="rotate(-18 ${n(px)} ${n(py)})"/>` +
        `<circle cx="${n(w * 0.15)}" cy="${n(h * 0.72)}" r="${n(u * 0.3)}" fill="url(#q)"/>`
}

const cardTable: Art = (b) => {
    const card = (red: boolean) => `<rect x="4.5" y="1.5" width="15" height="21" rx="1.9" fill="#fbf8ef" stroke="#000" stroke-opacity=".3" stroke-width=".5"/>` +
        `<g fill="${red ? "#c81e2c" : "#16181d"}"><path transform="translate(6.6 6.2) scale(.45)" d="${red ? HEART : SPADE}"/><path transform="translate(5.5 2.6) scale(.16)" d="${red ? HEART : SPADE}"/><path transform="translate(18.5 21.4) scale(-.16)" d="${red ? HEART : SPADE}"/></g>`
    return base(b, "#17814f", "#052a1a") + glow("l", "#c9ffb8", 0.22) + `<circle cx="${n(b.w / 2)}" cy="${n(b.h * 0.35)}" r="${n(Math.max(b.w, b.h) * 0.55)}" fill="url(#l)"/>` +
        scatter({ ...b, u: b.u * 1.45 }, (i) => card(i % 2 === 0), { turn: 24, gap: 1.18, seed: 47 })
}

const brickWall: Art = ({ w, h, u }) => {
    const roll = dice(53)
    const [bw, bh, gap] = [u * 1.2, u * 0.52, u * 0.06]
    // Una pieza por tono: hay muchos ladrillos y así el dibujo pesa la mitad
    const tones = ["#b5482f", "#a33e28", "#c25539", "#94361f"].map((c) => [c, ""] as [string, string])
    for (let r = 0; r * bh < h; r++) for (let c = 0; c * bw < w + bw; c++)
        tones[Math.floor(roll() * tones.length)]![1] += `M${n(c * bw - (r % 2 ? bw / 2 : 0))} ${n(r * bh)}h${n(bw - gap)}v${n(bh - gap)}h${n(gap - bw)}Z`
    const wide = w > h * 1.2
    const size = Math.min(w, h) * (wide ? 0.62 : 0.7)
    const count = Math.max(1, Math.round(w / (h * 1.15)))
    let paint = ""
    for (let i = 0; i < count; i++) paint += `<g transform="translate(${n((w / count) * (i + 0.5) - size / 2)} ${n(h * (wide ? 0.36 : 0.17) - size / 2)}) scale(${n((size / 24) * 100) / 100})" opacity=".92">${stache("#fff4e4")}</g>`
    return `<rect width="${w}" height="${h}" fill="#4a1a12"/>` + tones.map(([c, d]) => `<path d="${d}" fill="${c}"/>`).join("") + paint +
        grad("v", [[0, "#000", 0], [1, "#1a0502", 0.6]]) + `<rect width="${w}" height="${h}" fill="url(#v)"/>`
}

const mineirazo: Art = (b) => {
    const { w, h, u } = b
    const roll = dice(59)
    const wide = w > h * 1.2
    const [cx, cy] = [w / 2, h * (wide ? 0.44 : 0.38)]
    const ry = wide ? h * 0.42 : h * 0.33
    const rx = wide ? ry * 1.5 : w * 0.47
    const r = Math.min(rx, ry) * 0.56
    let rain = ""
    for (let i = 0; i < Math.round((w * h) / (u * u) * 1.6); i++) rain += `M${n(roll() * w * 1.1)} ${n(roll() * h)}l${n(-u * 0.13)} ${n(u * 0.45)}`
    let crack = `M${n(cx + rx * 0.35)} 0`
    for (let i = 1; i <= 7; i++) crack += `L${n(cx + rx * (0.18 + (i % 2 ? -0.26 : 0.2) - i * 0.03))} ${n((h / 7) * i)}`
    const k = r / 17
    return base(b, "#128541", "#04331a") + `<path d="M${n(cx)} ${n(cy - ry)}L${n(cx + rx)} ${n(cy)} ${n(cx)} ${n(cy + ry)} ${n(cx - rx)} ${n(cy)}Z" fill="#f2c31d"/><circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}" fill="#14357d"/>` +
        `<path d="${crack}" fill="none" stroke="#02150a" stroke-width="${n(u * 0.1)}" stroke-linejoin="bevel"/>` +
        `<g transform="translate(${n(cx - 13 * k)} ${n(cy - 8 * k)}) scale(${n(k * 100) / 100})" fill="#fff"><path d="${SEVEN}"/><path d="M11.5 7H16.5V10H11.5Z"/><path transform="translate(18.5 0)" d="${ONE}"/></g>` +
        `<path d="${rain}" fill="none" stroke="#d6ecff" stroke-opacity=".5" stroke-width="${n(u * 0.03)}" stroke-linecap="round"/>`
}

/** Un equipo a cada lado, partidos por un rayo */
const derby: Art = (b) => {
    const { w, h, u } = b
    const lean = Math.min(w, h) * 0.24
    const [top, bottom] = [w / 2 + lean, w / 2 - lean]
    let light = ""
    for (let x = -h * 0.4; x < w; x += u * 1.1) light += `M${n(x)} ${h}L${n(x + h * 0.4)} 0H${n(x + h * 0.4 + u * 0.4)}L${n(x + u * 0.4)} ${h}Z`
    const z = u * 0.22
    const at = (t: number, dx: number) => `${n(top + (bottom - top) * t + dx)} ${n(h * t)}`
    return `<path d="M0 0H${n(top)}L${n(bottom)} ${h}H0Z" fill="#b5121b"/><path d="M${n(top)} 0H${w}V${h}H${n(bottom)}Z" fill="#e6eaf0"/><path d="${light}" fill="#000" fill-opacity=".09"/>` +
        `<path d="M${at(0, -z)}L${at(0.46, -z * 2.6)} ${at(0.43, z * 0.4)} ${at(1, -z)} ${at(0.54, z * 2.6)} ${at(0.57, -z * 0.4)} ${at(0, z * 1.6)}Z" fill="#ffd23c" stroke="#7a1b00" stroke-width="${n(u * 0.09)}" stroke-linejoin="round"/>`
}

/** La grada de un derbi: la gente a contraluz y bengalas de humo rojo y blanco, a los lados de la cabeza */
const flares: Art = (b) => {
    const { w, h } = b, { x, y, r } = halo(b), roll = dice(83), ratio = w / h
    // La gente: tres filas distintas que se repiten, cada una tapando un poco a la de atrás
    const size = r * (ratio === 1 ? 0.15 : 0.115), i1 = (v: number) => Math.round(v)
    const rows = ["#2b0811", "#38101a", "#1f060d"].map((color, i) => {
        let d = ""
        for (let px = -size * 3; px < w + size * 3; px += size * 2.3) {
            const cx = px + (roll() - 0.5) * size * 0.7, cy = (roll() - 0.5) * size * 0.5, a = n(size * 0.5), t = n(size * 0.58)
            d += `M${i1(cx - size * 0.5)} ${n(cy)}a${a} ${t} 0 1 1 ${n(size)} 0a${a} ${t} 0 1 1 ${n(-size)} 0M${i1(cx - size)} ${n(cy + size * 1.9)}q0 ${n(-size * 1.2)} ${n(size)} ${n(-size * 1.2)}t${n(size)} ${n(size * 1.2)}Z`
            if (roll() > 0.86) d += `M${n(cx + size * 0.55)} ${n(cy + size)}l${n(size * 0.3)} ${n(-size * 2)}h${n(size * 0.34)}l${n(-size * 0.1)} ${n(size * 2.1)}Z`
        }
        return `<path id="r${i}" d="${d}" fill="${color}"/>`
    })
    let people = ""
    for (let row = 0, py = h * 0.1; py < h + size * 2; row++, py += size * 1.75) people += `<use href="#r${row % 3}" x="${n(((row % 2) * 1.15 - (row % 5) * 0.4) * size)}" y="${n(py)}"/>`
    const puff = (cx: number, cy: number, s: number, id: string) => `<circle cx="${i1(cx)}" cy="${i1(cy)}" r="${i1(s)}" fill="url(#${id})"/>`
    /** El humo sube, se abre y se va hacia fuera; la llama va aparte, para que ningún humo la tape */
    const flare = (fx: number, fy: number, dir: number, red: boolean, f: number) => {
        let smoke = ""
        for (let i = 0; i < 12; i++) {
            const t = i / 11, s = f * (0.16 + t * 0.62)
            const sx = fx + dir * f * (t * t * 0.45 + (roll() - 0.5) * (0.12 + t * 0.6)), sy = fy - f * (0.16 + t * 1.7)
            smoke += puff(sx, sy, s, red ? "a" : "c") + (i % 2 ? puff(sx + dir * s * 0.35, sy + s * 0.3, s * 0.7, red ? "d" : "e") : "")
        }
        // La llama: un chorro de puntas desiguales
        let jet = ""
        for (let i = 0; i <= 10; i++) {
            const a = Math.PI * (1.02 + (i / 10) * 0.96), len = f * (i % 2 ? 0.17 + roll() * 0.13 : 0.06)
            jet += `${i ? "L" : "M"}${n(fx + Math.cos(a) * len * 0.75)} ${n(fy + Math.sin(a) * len)}`
        }
        return { smoke, flame: puff(fx, fy - f * 0.06, f * 0.68, "k") + `<path d="M${n(fx - f * 0.03)} ${n(fy)}h${n(f * 0.06)}l${n(-dir * f * 0.05)} ${n(f * 0.34)}h${n(-f * 0.06)}Z" fill="#14040a"/><path d="${jet}Z" fill="#fff"/><circle cx="${n(fx)}" cy="${n(fy - f * 0.03)}" r="${n(f * 0.07)}" fill="#fff"/>` }
    }
    const spots: [dx: number, dy: number, dir: number, red: boolean, size: number][] = ratio > 1.2
        ? [[-1.25, 0.34, -1, true, 1], [1.25, 0.3, 1, false, 1], [-2.6, 0.5, -1, true, 0.75], [2.55, 0.52, 1, false, 0.78], [-0.45, -0.1, 1, true, 0.5], [3.6, 0.2, 1, true, 0.6], [-3.55, 0.16, -1, false, 0.55]]
        : [[-0.84, 0.42, -1, true, 1], [0.84, 0.34, 1, false, 1], [0.36, -0.42, 1, true, 0.5]]
    const lit = spots.filter(([dx]) => x + dx * r > -r * 0.4 && x + dx * r < w + r * 0.4).map(([dx, dy, dir, red, k]) => flare(x + dx * r, y + dy * r, dir, red, k * r))
    const cloud = (id: string, c: string, o: number) => `<radialGradient id="${id}"><stop offset="0" stop-color="${c}" stop-opacity="${o}"/><stop offset=".55" stop-color="${c}" stop-opacity="${n(o * 7) / 10}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`
    return base(b, "#6a1020", "#1a060c") + `<defs>${rows.join("")}</defs>${people}` + cloud("a", "#e81f3a", 0.5) + cloud("d", "#8a0c1f", 0.4) + cloud("c", "#f6f1f3", 0.42) + cloud("e", "#a89aa2", 0.34) +
        `<radialGradient id="k"><stop offset="0" stop-color="#fff"/><stop offset=".16" stop-color="#ffe9c4" stop-opacity=".95"/><stop offset=".42" stop-color="#ff7a4d" stop-opacity=".45"/><stop offset="1" stop-color="#ff2a2a" stop-opacity="0"/></radialGradient>` +
        lit.map((l) => l.smoke).join("") + lit.map((l) => l.flame).join("") + grad("v", [[0.55, "#0a0306", 0], [1, "#0a0306", 0.6]]) + fill(b, "url(#v)")
}

const grapes: Art = (b) => {
    const { w, h, u } = b
    const roll = dice(61)
    const COLORS = ["#ffd75e", "#ff6fa5", "#69e0ff"]
    let rockets = ""
    const step = u * 2.5
    for (let y = step * 0.45, r = 0; y < h; y += step * 0.95, r++) for (let x = step * (r % 2 ? 0.95 : 0.4), c = r; x < w + step * 0.3; x += step * 1.1, c++) {
        rockets += `<use href="#rocket" stroke="${COLORS[c % 3]}" transform="translate(${n(x)} ${n(y)}) scale(${n((0.75 + roll() * 0.45) * 100) / 100})"/>`
    }
    let sparks = ""
    let dots = ""
    for (let i = 0; i < 14; i++) {
        const at = (k: number) => `${n(Math.cos((Math.PI * i) / 7) * u * k)} ${n(Math.sin((Math.PI * i) / 7) * u * k)}`
        sparks += `M${at(0.3)}L${at(0.85)}`
        dots += `M${at(1.05)}h.01`
    }
    const rocket = `<defs><g id="rocket" stroke-linecap="round" fill="none"><path d="${sparks}" stroke-width="${n(u * 0.065)}"/><path d="${dots}" stroke-width="${n(u * 0.11)}"/></g></defs>`
    const bunch = `<g fill="#a6d84a" stroke="#1d3d12" stroke-width=".8">${[[7, 10], [12, 10], [17, 10], [9.5, 14.5], [14.5, 14.5], [12, 19]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.9"/>`).join("")}<path d="M12 7Q12 3.5 15 2.5" fill="none" stroke="#5d8f2c" stroke-width="1.4"/></g>`
    return base(b, "#101a4a", "#2b0f3f") + rocket + rockets + scatter(b, (i) => (i % 3 === 0 ? bunch : ""), { turn: 14, gap: 1.5, seed: 67 })
}

/** La nochevieja de 2026: el año en globos dorados, dos cifras a cada lado de la cabeza, con confeti y serpentinas */
const year2026: Art = (b) => {
    const { w, h, u } = b
    const { x, y, r } = halo(b)
    const roll = dice(26)
    const wide = w / h > 3
    let rays = ""
    for (let i = 0; i < 18; i++) {
        const at = (deg: number) => `${n(x + Math.cos(deg) * (w + h))} ${n(y + Math.sin(deg) * (w + h))}`
        rays += `M${n(x)} ${n(y)}L${at((Math.PI * i) / 9 - 0.08)} ${at((Math.PI * i) / 9 + 0.08)}Z`
    }
    const COLORS = ["#ffd77a", "#ff7d6b", "#fff4dc", "#4fd1c0"]
    const confetti = COLORS.map((color, c) => {
        let d = ""
        for (let i = 0; i < Math.round((w * h) / (u * u) * (wide ? 0.6 : 0.9)); i++) {
            const [cx, cy, a, s] = [roll() * w, roll() * h, roll() * Math.PI, u * (0.05 + roll() * 0.06)]
            const [dx, dy] = [Math.cos(a) * s, Math.sin(a) * s]
            d += c % 2 ? `M${n(cx)} ${n(cy)}h.01` : `M${n(cx - dx)} ${n(cy - dy)}L${n(cx + dx)} ${n(cy + dy)}`
        }
        return `<path d="${d}" stroke="${color}" stroke-width="${n(u * (c % 2 ? 0.11 : 0.08))}" stroke-linecap="${c % 2 ? "round" : "butt"}"/>`
    }).join("")
    let ribbons = ""
    for (let i = 0; i < Math.max(4, Math.round(w / (u * 2.2))); i++) {
        const [rx, len, k] = [w * ((i + 0.5) / Math.max(4, Math.round(w / (u * 2.2)))), 2 + Math.floor(roll() * 3), u * 0.3]
        ribbons += `<path d="M${n(rx)} -4${`q${n(k)} ${n(k * 0.6)} 0 ${n(k * 1.2)}t0 ${n(k * 1.2)}`.repeat(len)}" stroke="${COLORS[i % 4]}"/>`
    }
    // Cada globo: borde oscuro, dorado y el brillo del papel de aluminio
    const balloon = (digit: 0 | 2 | 6, dx: number, dy: number, turn: number) => `<g transform="translate(${dx} ${dy}) rotate(${turn} 5 8)">` +
        [["#5e3503", 5.4], ["url(#o)", 4.3], ["#fff6d2", 0.8]].map(([paint, width], i) => `<path d="${YEAR_DIGITS[digit]}" stroke="${paint}" stroke-width="${width}"${i === 2 ? ` transform="translate(-.9 -.9)" stroke-opacity=".85"` : ""}/>`).join("") + "</g>"
    // Lo más grandes que caben enteras entre la cabeza y los bordes; en las formas estrechas, más juntas
    const size = (r * (wide ? 0.95 : w > h ? 0.5 : 0.55)) / 16, step = wide ? 15 : 12, half = (step / 2 + 7.5) * size
    const gap = Math.min(r * (wide ? 1.45 : 1.1), w - x - half, x - half)
    const pair = (side: number, first: 0 | 2 | 6, second: 0 | 2 | 6) => `<g transform="translate(${n(x + side * gap)} ${n(y + r * (w > h ? 0.08 : 0.3))}) scale(${Math.round(size * 100) / 100}) translate(${-5 - step / 2} -8)">${balloon(first, 0, side * 0.6, -5)}${balloon(second, step, -side * 0.6, 5)}</g>`
    return base(b, "#0d5a5f", "#041a20") + `<path d="${rays}" fill="#8ff0e0" fill-opacity=".07"/>` + glow("l", "#ffe2a0", 0.5) + `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r * 1.5)}" fill="url(#l)"/>` +
        `<g fill="none" stroke-linecap="round" stroke-width="${n(u * 0.07)}">${ribbons}</g><g fill="none">${confetti}</g>` + grad("o", [[0, "#fff0b0"], [0.4, "#f3b631"], [1, "#a86208"]], `gradientUnits="userSpaceOnUse" x1="0" y1="-1" x2="3" y2="17"`) +
        `<g fill="none" stroke-linecap="round" stroke-linejoin="round">${pair(-1, 2, 0)}${pair(1, 2, 6)}</g>` +
        `<g transform="translate(${n(x)} ${n(y + r * 0.1)}) scale(${n(r / (wide ? 24 : 40))}) translate(-12 -12)">${stache("#ffd77a")}</g>`
}

export const THEME_ART = { live, photocall, galaxy, cardTable, brickWall, mineirazo, derby, flares, grapes, year2026 } satisfies Partial<Record<BackgroundKey, (b: Box) => string>>
