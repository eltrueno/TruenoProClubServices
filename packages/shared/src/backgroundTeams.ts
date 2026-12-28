import { BAT, dice, fill, glow, grad, n, scatter, type Art, type Box } from "./backgroundKit.js"
import type { BackgroundKey } from "./playerStyle.js"

/**
 * Equipos, desde la grada: sus colores, su ciudad y algún guiño. Ni escudos ni nombres oficiales: son marcas.
 * Lo grande va alrededor de la cabeza del jugador (`halo`), que es lo que se ve con la foto delante.
 */

/** Dónde cae la cabeza en cada forma, y el radio que se ve a su alrededor */
export function halo({ w, h }: Box): { x: number; y: number; r: number } {
    const ratio = w / h
    if (ratio > 3) return { x: w * 0.525, y: h * 0.42, r: h * 0.45 }
    if (ratio > 1.7) return { x: w * 0.24, y: h * 0.4, r: h * 0.4 }
    if (ratio > 1.2) return { x: w * 0.6, y: h * 0.32, r: h * 0.4 }
    return { x: w * 0.5, y: h * (ratio === 1 ? 0.42 : 0.33), r: w * 0.43 }
}
/** Dibuja en una caja de -50 a 50 centrada en la cabeza */
const around = (b: Box, svg: string, size = 1) => {
    const { x, y, r } = halo(b)
    return `<g transform="translate(${n(x)} ${n(y)}) scale(${Math.round(r * size * 20) / 1000})">${svg}</g>`
}
const disc = (b: Box, id: string, size: number) => {
    const { x, y, r } = halo(b)
    return `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r * size)}" fill="url(#${id})"/>`
}
/** Rayas de camiseta con el brillo del raso y su costura */
const satin = (b: Box, [one, two]: [string, string], width: number, seam = "#000") => {
    const { w, h } = b
    const { x } = halo(b)
    const s = w / Math.max(3, Math.round(w / (b.u * width)) | 1)
    const from = n(x - s / 2)
    return `<linearGradient id="t"><stop offset="0" stop-color="#000" stop-opacity=".34"/><stop offset=".22" stop-color="#000" stop-opacity="0"/><stop offset=".45" stop-color="#fff" stop-opacity=".22"/><stop offset=".7" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></linearGradient>` +
        `<pattern id="q" x="${from}" width="${n(s * 2)}" height="${h}" patternUnits="userSpaceOnUse"><rect width="${n(s + 0.5)}" height="${h}" fill="${one}"/><rect x="${n(s)}" width="${n(s + 0.5)}" height="${h}" fill="${two}"/><rect width="${n(s)}" height="${h}" fill="url(#t)"/><rect x="${n(s)}" width="${n(s)}" height="${h}" fill="url(#t)"/>` +
        `<path d="M${n(s * 0.07)} 0V${h}M${n(s * 0.93)} 0V${h}M${n(s * 1.07)} 0V${h}M${n(s * 1.93)} 0V${h}" stroke="${seam}" stroke-opacity=".35" stroke-width="${n(b.u * 0.025)}" stroke-dasharray="${n(b.u * 0.12)} ${n(b.u * 0.08)}"/></pattern>` + fill(b, "url(#q)")
}
/** Más oscuro hacia abajo, para que se lea lo que va encima */
const foot = (b: Box, color = "#000", to = 0.6) => grad("e", [[0.4, color, 0], [1, color, to]]) + fill(b, "url(#e)")
const star = (x: number, y: number, r: number) => {
    let d = ""
    for (let i = 0; i < 10; i++) {
        const [a, k] = [(Math.PI * i) / 5 - Math.PI / 2, i % 2 ? r * 0.42 : r]
        d += `${i ? "L" : "M"}${n(x + Math.cos(a) * k)} ${n(y + Math.sin(a) * k)}`
    }
    return d + "Z"
}

/** Neptuno: el tridente saliendo del agua, siete estrellas y las rayas de colchón cosidas */
const teamAtletico: Art = (b) => {
    const { w, h, u } = b
    const roll = dice(97)
    let stars = ""
    for (let i = 0; i < 7; i++) {
        const a = Math.PI * (1.1 + (i * 0.8) / 6)
        stars += star(Math.cos(a) * 60, Math.sin(a) * 56 + 4, 5)
    }
    const prong = (x: number, y: number) => `M${x} ${y - 17}L${x + 8} ${y + 3} ${x + 3.2} ${y} ${x + 3.2} ${y + 6}H${x - 3.2}V${y}L${x - 8} ${y + 3}Z`
    const trident = `<path d="M-33 -26V-8Q-33 17 0 17T33 -8V-26M0 -36V130M-9 26H9M-7 32H7"/>`
    let drops = ""
    for (let i = 0; i < 26; i++) {
        const a = Math.PI * (1 + roll())
        const d = 40 + roll() * 34
        drops += `M${n(Math.cos(a) * d)} ${n(34 + Math.sin(a) * d * 0.75)}h.01`
    }
    let waves = ""
    for (let k = 0; k < 3; k++) {
        const y = h * (0.7 + k * 0.1)
        waves += `<path d="M${n(-u * (k % 2 ? 1 : 0.2))} ${n(y)}${`q${n(u * 0.5)} ${n(-u * 0.55)} ${n(u)} 0t${n(u)} 0`.repeat(Math.ceil(w / (u * 2)) + 1)}V${n(h + u)}H${n(-u)}Z" fill="${["#24509b", "#173a7a", "#0d2657"][k]}" stroke="#dcebff" stroke-opacity=".75" stroke-width="${n(u * 0.05)}"/>`
    }
    return satin(b, ["#d2232a", "#f7f7f7"], 1.1, "#5a0a10") + glow("d", "#0b1f4d", 1) + disc(b, "d", 1.55) + disc(b, "d", 1.1) +
        grad("o", [[0, "#fff3c4"], [0.5, "#e3ae3a"], [1, "#a26d12"]], `gradientUnits="userSpaceOnUse" x1="0" y1="-60" x2="0" y2="60"`) +
        around(b, `<path d="${stars}" fill="#fff"/><g fill="none" stroke-linecap="round"><g stroke="#071533" stroke-width="11">${trident}</g><g stroke="url(#o)" stroke-width="6.500">${trident}</g></g>` +
            `<path d="${prong(-33, -30)}${prong(0, -42)}${prong(33, -30)}" fill="url(#o)" stroke="#071533" stroke-width="2" stroke-linejoin="round" paint-order="stroke"/>` +
            `<path d="${drops}" stroke="#e6f1ff" stroke-width="3" stroke-linecap="round"/><path d="M-70 44Q-62 8 -44 2 -54 18 -48 40ZM70 44Q62 8 44 2 54 18 48 40Z" fill="#dcebff" fill-opacity=".85"/>`, 0.88) +
        waves + foot(b, "#050d22", 0.55)
}

const CROWN = "M3 8L7.5 12 12 5 16.5 12 21 8 19 18H5ZM5 19.5H19V21.5H5Z"
const EYEMASK = `<path d="M3.5 13C6.500 11.6 9.5 12 12 13.4 14.5 12 17.500 11.6 20.5 13 20.4 16.6 18.300 18.4 15.6 18 13.6 17.7 13 16.6 12 16.6S10.4 17.700 8.4 18C5.700 18.4 3.6 16.6 3.5 13Z" fill="#17131f"/><path d="M6.6 14.6Q8.400 13.700 10 15.200 8.2 16.300 6.6 14.6ZM17.4 14.6Q15.600 13.700 14 15.200 15.8 16.300 17.4 14.6Z" fill="#fff"/>`
/** La corona, con lo que se lleva puesto: antifaz, silbato, saco y la pantalla del VAR en verde */
const LOOT = [
    `<path d="${CROWN}" fill="#d0a02c"/>${EYEMASK}`,
    `<path d="M2 7H14V10H15.500A5.800 5.800 0 1 1 9.700 15.800L2 12Z" fill="#6a4aa8"/><circle cx="15.500" cy="15.800" r="2.300" fill="#f3f4f8"/><path d="M16 5.500L17.500 2.500M19 7L21.500 5" stroke="#6a4aa8" stroke-width="1.400" stroke-linecap="round"/>`,
    `<path d="${CROWN}" fill="#d0a02c"/>`,
    `<path d="M8.500 2.500H15.500L14 6.500C18 9 20.500 13 20.500 17 20.500 20.500 18 21.500 12 21.500S3.500 20.500 3.500 17C3.500 13 6 9 10 6.500Z" fill="#d0a02c"/><path d="M15 11.500A4 4 0 1 0 15 17.500M7.500 13.500H12.500M7.500 15.600H12" fill="none" stroke="#fff" stroke-width="1.500" stroke-linecap="round"/>`,
    `<path d="${CROWN}" fill="#d0a02c"/>`,
    `<rect x="2" y="4" width="20" height="13" rx="1.800" fill="#2a2140"/><path d="M8 21H16M12 17V21" stroke="#2a2140" stroke-width="1.800"/><path d="M4.800 7.500L6.500 13 8.200 7.500M9.800 13L11.700 7.500 13.600 13M10.500 11.300H12.900M15.500 13V7.500H17.200A1.600 1.600 0 0 1 17.200 10.700H15.500M17 10.700L18.700 13" fill="none" stroke="#5ff09a" stroke-width="1.100"/>`,
]
const teamMadrid: Art = (b) => {
    const { w, h } = b
    let rays = ""
    for (let i = 0; i < 24; i += 2) rays += `M0 0L${n(Math.cos((i * Math.PI) / 12) * 400)} ${n(Math.sin((i * Math.PI) / 12) * 400)}L${n(Math.cos(((i + 1) * Math.PI) / 12) * 400)} ${n(Math.sin(((i + 1) * Math.PI) / 12) * 400)}Z`
    return grad("b", [[0, "#ffffff"], [1, "#d5d3e4"]]) + fill(b, "url(#b)") + around(b, `<path d="${rays}" fill="#8f7cc0" fill-opacity=".13"/>`) +
        `<path d="M0 ${n(h * 0.86)}L${w} ${n(h * 0.42)}V${n(h * 0.56)}L0 ${n(h)}Z" fill="#5b3f94" fill-opacity=".85"/><path d="M0 ${n(h * 0.835)}L${w} ${n(h * 0.395)}" stroke="#d0a02c" stroke-width="${n(b.u * 0.07)}"/>` +
        scatter({ ...b, u: b.u * 0.85 }, (i) => LOOT[i % 6]!, { turn: 14, gap: 1.5, seed: 71 }) +
        grad("o", [[0, "#ffe9a3"], [1, "#b57d17"]]) + around(b, `<path d="M-46 -30L-27 -6 -15 -46 0 -10 15 -46 27 -6 46 -30 38 26H-38Z" fill="url(#o)" stroke="#7d5410" stroke-width="1.500" stroke-linejoin="round"/><g fill="#fff6d6" stroke="#7d5410"><circle cx="-46" cy="-32" r="4.500"/><circle cx="-15" cy="-49" r="4.500"/><circle cx="15" cy="-49" r="4.500"/><circle cx="46" cy="-32" r="4.500"/></g><path d="M-41 8Q0 18 41 8L39 20Q0 30 -39 20Z" fill="#7b5cc0" stroke="#7d5410" stroke-width="1.200"/><path d="M-26 11l5 5.500-5 5.500-5-5.500ZM26 11l5 5.500-5 5.500-5-5.500ZM0 13l6 6.500-6 6.500-6-6.500Z" fill="#fff" stroke="#7d5410"/><path d="M-43 -22L-28 0M43 -22L28 0M-15 -38L-3 -8M15 -38L3 -8" stroke="#fff6d6" stroke-opacity=".6" stroke-width="2" stroke-linecap="round"/>`, 0.86) + foot(b, "#1c1430", 0.55)
}

/** Las torres de Gaudí contra un sol dorado */
const teamBarcelona: Art = (b) => {
    const spire = (x: number, top: number, wide: number) => {
        let holes = ""
        for (let y = top + 24; y < 60; y += 9) holes += `M${n(x - wide * 0.34)} ${y}v4.500M${n(x + wide * 0.34)} ${y}v4.500`
        return `<path d="M${n(x - wide)} 130V30C${n(x - wide)} ${n(top + 40)} ${n(x - wide * 0.35)} ${n(top + 16)} ${n(x - 1.3)} ${n(top + 4)}H${n(x + 1.300)}C${n(x + wide * 0.35)} ${n(top + 16)} ${n(x + wide)} ${n(top + 40)} ${n(x + wide)} 30V130Z" fill="url(#o)" stroke="#2a0b2e" stroke-width="1.200"/><path d="${holes}" stroke="#2a0b2e" stroke-opacity=".7" stroke-width="1.800" stroke-linecap="round"/><path d="M${x} ${top - 6}V${top + 5}M${x - 3.500} ${top - 2.500}H${x + 3.500}" stroke="#ffe08a" stroke-width="2"/>`
    }
    const towers = [[-68, -4], [68, -4], [-24, -46], [24, -46], [-52, -20], [52, -20], [-38, -40], [38, -40]] as const
    return satin(b, ["#a80f45", "#0b4ea2"], 1.3, "#ffd34d") + glow("d", "#ffc83a", 0.95) + disc(b, "d", 1.45) +
        grad("o", [[0, "#ffe6a0"], [0.45, "#d9912b"], [1, "#6d2a3a"]], `gradientUnits="userSpaceOnUse" x1="0" y1="-50" x2="0" y2="80"`) +
        around(b, towers.map(([x, top]) => spire(x, top, 7.5)).join(""), 0.88) + foot(b, "#0a0a24", 0.65)
}

/** Un zarpazo a cada lado, que rasga las rayas */
const teamAthletic: Art = (b) => {
    const claw = [-15, -5, 5, 15].map((x, i) => `<path d="M${x + 5} ${-44 + Math.abs(i - 1.500) * 7}C${x + 7} -12 ${x + 1} 16 ${x - 8} ${48 - Math.abs(i - 1.500) * 9} ${x - 6} 14 ${x - 1} -10 ${x + 5} ${-44 + Math.abs(i - 1.500) * 7}Z"/>`).join("")
    const both = `<g transform="translate(-44 0) rotate(8)">${claw}</g><g transform="translate(44 0) scale(-1 1) rotate(8)">${claw}</g>`
    return satin(b, ["#d3172c", "#f6f6f6"], 0.85, "#2a0206") + around(b, `<g fill="#fff" fill-opacity=".55" transform="translate(1.800 1.200)">${both}</g><g fill="#0d0d0f">${both}</g>`) +
        `<path d="M0 ${n(b.h * 0.8)}L${b.w} ${n(b.h * 0.72)}V${b.h}H0Z" fill="#111113"/><path d="M0 ${n(b.h * 0.785)}L${b.w} ${n(b.h * 0.705)}" stroke="#fff" stroke-width="${n(b.u * 0.06)}"/>` + foot(b)
}

/** Noche de feria: guirnaldas de farolillos */
const teamBetis: Art = (b) => {
    const { w, h, u } = b
    const lantern = (x: number, y: number, r: number, i: number) => {
        const [body, rib] = i % 3 === 1 ? ["#fdfdf6", "#0a8a49"] : i % 3 ? ["#f1c232", "#a26d12"] : ["#0fa958", "#e9fff2"]
        const id = `l${i % 3}`
        const use = `<use href="#${id}" transform="translate(${n(x)} ${n(y)}) scale(${Math.round(r * 10) / 100})"/>`
        return i > 2 ? use : `<defs><g id="${id}"><circle r="17" fill="#ffe89a" fill-opacity=".16"/><path d="M0 -14V-9" stroke="#1c2a20" stroke-width="1.200"/><circle r="10" fill="${body}"/><path d="M-10 0H10M-8.600 -5H8.600M-8.600 5H8.600" stroke="${rib}" stroke-width="1.100"/><path d="M-3.500 -10H3.500M-3.500 10H3.500" stroke="#1c2a20" stroke-width="2"/><path d="M-2 11V17M0 11V19M2 11V17" stroke="${rib}"/></g></defs>${use}`
    }
    let out = ""
    let i = 0
    for (const [y, dip, r] of [[0.02, 0.2, 0.36], [0.24, 0.2, 0.44], [0.5, 0.18, 0.4]] as const) {
        const span = u * 5
        for (let x = -span * (0.25 + y); x < w; x += span) {
            out += `<path d="M${n(x)} ${n(h * y)}q${n(span / 2)} ${n(h * dip)} ${n(span)} 0" fill="none" stroke="#1c2a20" stroke-width="${n(u * 0.04)}"/>`
            for (const t of [0.12, 0.37, 0.63, 0.88]) out += lantern(x + span * t, h * (y + 2 * dip * t * (1 - t)) + u * r * 1.35, u * r, i++)
        }
    }
    return satin(b, ["#00954c", "#f4f8f4"], 1.2, "#04351d") + grad("k", [[0, "#02240f", 0.62], [0.7, "#02240f", 0.25]]) + fill(b, "url(#k)") + out + foot(b, "#02170b", 0.6)
}

/** La Giralda y la Torre del Oro al atardecer */
const teamSevilla: Art = (b) => {
    let brick = ""
    for (let y = -6; y < 110; y += 15) brick += `M-6 ${y}v7M6 ${y}v7M-1.500 ${y + 1}h3v6h-3z`
    const giralda = `<g transform="translate(-45 6)"><path d="M0 -62V-56M-2.500 -59H2.500" stroke-width="2"/><path d="M-2.500 -56H2.500L3.500 -49H-3.500ZM-5 -49H5V-41H-5ZM-7.500 -41H7.500V-32H-7.500ZM-10 -32H10V-13H-10ZM-12 -13H12V130H-12Z"/><path d="M-6 -16V-25A2.500 2.500 0 0 1 -1 -25V-16M1 -16V-25A2.500 2.500 0 0 1 6 -25V-16" fill="#7c0a18"/><path d="${brick}" fill="none" stroke="#b01326" stroke-width="1.500"/></g>`
    const gold = `<g transform="translate(47 14)"><path d="M-3 -46Q0 -52 3 -46V-38H-3ZM-7 -38H7V-22H-7ZM-15 -22H15V130H-15Z"/><path d="M-15 -22v-4h4v4h4v-4h4v4h6v-4h4v4h4v-4h4v4" /><path d="M-9 -8v8M0 -8v8M9 -8v8M-9 14v8M0 14v8M9 14v8M-3 -33v6M3 -33v6" fill="none" stroke="#b01326" stroke-width="2"/></g>`
    // Azulejos
    const s = b.u * 1.5
    const tiles = `<pattern id="z" width="${n(s)}" height="${n(s)}" patternUnits="userSpaceOnUse"><g transform="scale(${Math.round(s * 5) / 100})" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width=".7"><path d="M4 4H16V16H4ZM10 1.500L18.500 10 10 18.500 1.500 10ZM0 0L4 4M20 0L16 4M0 20L4 16M20 20L16 16"/><circle cx="10" cy="10" r="2.500" fill="#fff" fill-opacity=".25"/></g></pattern>${fill(b, "url(#z)")}`
    return grad("b", [[0, "#8f0c1c"], [0.6, "#d4122a"], [1, "#5c0611"]]) + fill(b, "url(#b)") + glow("d", "#fff", 0.95) + tiles + disc(b, "d", 1.7) + disc(b, "d", 1) +
        around(b, `<g fill="#fff" stroke="#8f0c1c" stroke-width="1.200" stroke-linejoin="round">${giralda}${gold}</g>`, 0.88) + foot(b, "#2a0208", 0.65)
}

/** Valencia de día: el murciélago delante del sol, la ciudad, la senyera y los naranjos */
const teamValencia: Art = (b) => {
    const { w, h, u } = b
    const { x, y, r } = halo(b)
    const roll = dice(83)
    const wide = w > h * 1.2
    const ground = Math.min(y + r * 1.12, h * 0.8)
    /** Lo de los lados, sin salirse */
    const left = Math.min(r * 1.55, x - r * 0.24), right = Math.min(r * 1.5, w - x - r * 0.24)

    // Naranja y blanco: el sol, detrás de la cabeza, y sus rayos
    let rays = ""
    for (let i = 0; i < 20; i++) {
        const [a, half] = [(Math.PI * i) / 10, 0.07]
        const at = (deg: number) => `${n(x + Math.cos(deg) * w * 1.3)} ${n(y + Math.sin(deg) * w * 1.3)}`
        rays += `M${n(x)} ${n(y)}L${at(a - half)} ${at(a + half)}Z`
    }
    const clouds = (wide ? [[-2.3, -0.35, 0.5], [2.4, -0.5, 0.6], [3.4, 0, 0.42], [-3.5, 0.1, 0.4], [1.45, 0.05, 0.34]] : [[-0.95, 0.3, 0.3], [0.98, 0.18, 0.28]])
        .map(([dx, dy, s]) => `<path transform="translate(${n(x + dx! * r)} ${n(y + dy! * r)}) scale(${Math.round(r * s! * 20) / 1000})" d="M-46 12a13 13 0 0 1 4 -25A22 22 0 0 1 -2 -24 17 17 0 0 1 27 -13 13 13 0 0 1 44 12Z"/>`).join("")

    // El Micalet en piedra y, en blanco, el puente del jamonero, el Hemisfèric y el museo
    const place = (cx: number, k: number, svg: string) => `<g transform="translate(${n(cx)} ${n(ground)}) scale(${Math.round(r * k * 20) / 1000})">${svg}</g>`
    const micalet = `<path d="M-11 0V-52H-12.500V-56H-9.500V-72H-4.500V-79L0 -84 4.500 -79V-72H9.500V-56H12.500V-52H11V0Z" fill="#f0d3a0"/><path d="M3 0V-52H4V-56H3V-72H1V-83L4.500 -79V-72H9.500V-56H12.500V-52H11V0Z" fill="#c99a5b"/><path d="M-4 -57V-64a4 4 0 0 1 8 0V-57ZM-1.600 -26V-33a1.600 1.600 0 0 1 3.200 0V-26Z" fill="#5a3a22"/><path d="M-11 -20H11M-11 -38H11M-12.500 -53H12.500M-9.500 -69H9.500" stroke="#a87840" fill="none"/>`
    let cables = ""
    for (let i = 0; i < 11; i++) cables += `M${n(3.5 - i * 0.9 + i * i * 0.2)} ${n(-22 - i * 5.6)}L${n(-12 - i * 5.4)} -3`
    const bridge = `<path d="${cables}M-74 -3H12" fill="none" stroke="#fff" stroke-width=".9"/><path d="M-3 0Q-6 -48 20 -84 5 -46 6 0Z" fill="#fff"/><path d="M2 0Q0 -48 20 -84 5 -46 6 0Z" fill="#b9d3e6"/>`
    const eye = `<path d="M-46 0Q0 -58 46 0Z" fill="#fff"/><path d="M-34 0Q0 -40 34 0Z" fill="#2b6fa8"/><path d="M-16 0a16 15 0 0 1 32 0Z" fill="#e8f2f8"/><path d="M-26 -8L-34 -15M-13 -17L-17 -26M0 -20V-29M13 -17L17 -26M26 -8L34 -15" stroke="#9dbdd4" stroke-width="1.500" fill="none"/>`
    let ribs = ""
    for (let i = 0; i < 9; i++) ribs += `M${i * 13 - 60} 0Q${i * 13 - 58} -26 ${i * 13 - 46} -38 ${i * 13 - 51} -18 ${i * 13 - 53} 0Z`
    const museum = `<path d="M-58 0L-50 -24H58V0Z" fill="#7fb2d6"/><path d="${ribs}" fill="#fff"/>`
    const city = (x - r * 2.9 > 0 ? place(x - r * 2.9, 0.66, museum) : "") + place(x - left, 0.66, micalet) + (w - x > r * 2.6 ? place(x + r * 2.75, 0.66, eye) : "") + place(x + right, 0.66, bridge)

    // La senyera, al viento por la orilla
    const strip = r * 0.34, wave = r * 1.1
    const edge = (off: number) => {
        let d = ""
        for (let at = x - Math.ceil(x / wave) * wave, up = -1; at < w; at += wave, up = -up) d += `q${n(wave / 2)} ${n(up * strip * 0.45)} ${n(wave)} 0`
        return `M${n(x - Math.ceil(x / wave) * wave)} ${n(ground + strip * off)}${d}`
    }
    let bars = ""
    for (let i = 0; i < 4; i++) bars += edge(0.36 + i * 0.28)
    const senyera = `<g fill="none"><path d="${edge(0.78)}" stroke="#ffd21f" stroke-width="${n(strip * 1.28)}"/><path d="${bars}" stroke="#d3122a" stroke-width="${n(strip * 0.14)}"/></g>`
    let shine = ""
    const sea = ground + strip * 1.7
    for (let i = 0; i < Math.round((w * (h - sea)) / (u * u) * 1.3); i++) shine += `M${n(roll() * w)} ${n(sea + roll() * (h - sea))}h${n(u * (0.2 + roll() * 0.7))}`

    // Naranjas y azahar, colgando de las esquinas
    const leaf = (lx: number, ly: number, turn: number) => `<path transform="translate(${lx} ${ly}) rotate(${turn})" d="M0 0Q9 -9 22 0 9 9 0 0Z" fill="#1f8a45"/><path transform="translate(${lx} ${ly}) rotate(${turn})" d="M0 0Q9 9 22 0Z" fill="#14682f"/>`
    const orange = (ox: number, oy: number, s: number) => `<circle cx="${ox}" cy="${oy}" r="${s}" fill="url(#o)" stroke="#fff" stroke-width="1.300"/><circle cx="${ox}" cy="${n(oy - s * 0.86)}" r="1.400" fill="#14682f"/>`
    const flower = (fx: number, fy: number) => `<g transform="translate(${fx} ${fy})" fill="#fff">${[0, 72, 144, 216, 288].map((a) => `<ellipse cy="-4" rx="2.300" ry="4.200" transform="rotate(${a})"/>`).join("")}<circle r="1.700" fill="#ffd21f"/></g>`
    const branch = `<path d="M-6 6Q22 2 48 12M-2 2Q8 22 8 44" stroke="#6b4a2a" stroke-width="2.200" fill="none"/>${leaf(14, 4, -24)}${leaf(30, 7, 34)}${leaf(46, 12, 8)}${leaf(4, 20, 50)}${leaf(8, 40, 74)}${leaf(2, 10, 118)}${orange(24, 20, 10)}${orange(9, 34, 8.5)}${flower(41, 14)}${flower(16, 9)}`
    // Donde el murciélago deja sitio
    const k = Math.round((wide ? r * 0.92 : r * 0.56) * 20) / 1000
    const [near, far] = [!wide || x > r * 2, !wide || w - x > r * 2]
    const grove = `<defs><g id="n">${branch}</g></defs>${near ? `<use href="#n" transform="scale(${k})"/>` : ""}${far ? `<use href="#n" transform="translate(${w} 0) scale(${-k} ${k})"/>` : ""}`

    // El murciélago, con las alas abiertas delante del sol
    const wing = "M0 -20L6 -22Q15 -26 18 -37 20 -46 27 -50L28 -55 31 -50Q50 -46 57 -17 46 -15 46 6 35 1 30 19 21 10 13 21 8 14 0 24Z"
    const bones = "M28.500 -50Q48 -38 57 -17M28.500 -50Q43 -28 46 6M28.500 -50Q33 -20 30 19M28.500 -50Q20 -16 13 21M28.500 -50Q19 -36 6 -20"
    const half = `<path d="${wing}" fill="url(#w)" stroke="#fff" stroke-width="1.600" stroke-linejoin="round"/><path d="${bones}" fill="none" stroke="#0a0e1c" stroke-width="1.800" stroke-linecap="round"/>`
    const bat = `<g id="a">${half}</g><use href="#a" transform="scale(-1 1)"/>` +
        `<path d="M0 -21Q9 -19 9 -4 8 14 0 27 -8 14 -9 -4 -9 -19 0 -21Z" fill="#0a0e1c"/><path d="M-7.500 -29Q-11.500 -38 -8.500 -45 -4.500 -42 -3.500 -37.500 0 -39 3.500 -37.500 4.500 -42 8.500 -45 11.500 -38 7.500 -29 6 -21 0 -18 -6 -21 -7.500 -29Z" fill="#0a0e1c"/>`

    return `<defs>${grad("w", [[0, "#0d1430"], [1, "#24478f"]])}<radialGradient id="o" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#ffd27a"/><stop offset=".5" stop-color="#ff9420"/><stop offset="1" stop-color="#c94f00"/></radialGradient></defs>` +
        grad("b", [[0, "#f36a00"], [0.55, "#ff8d1a"], [1, "#ffbf5e"]], `gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${n(ground)}"`) + fill(b, "url(#b)") +
        `<path d="${rays}" fill="#fff" fill-opacity=".34"/>` + glow("d", "#fffaf0", 1) + disc(b, "d", 1.45) + `<g fill="#fff" fill-opacity=".85">${clouds}</g>` + city +
        grad("s", [[0, "#1c86b8"], [1, "#0b3a66"]]) + `<rect y="${n(ground)}" width="${w}" height="${n(h - ground)}" fill="url(#s)"/><path d="${shine}" stroke="#fff" stroke-opacity=".4" stroke-width="${n(u * 0.05)}" stroke-linecap="round"/>` +
        senyera + around(b, `<g transform="translate(0 5) scale(${wide ? 0.92 : 0.8})">${bat}</g>`) + grove + grad("e", [[Math.round((ground / h) * 100) / 100 + 0.04, "#04101f", 0], [1, "#04101f", 0.6]]) + fill(b, "url(#e)")
}

/** El Pilar desde el Ebro, con cierzo */
const teamZaragoza: Art = (b) => {
    const { w, h, u } = b
    const roll = dice(89)
    const tower = (x: number, up: number) => `<g transform="translate(${x} ${up})"><path d="M0 -46V-38" stroke-width="1.600"/><path d="M-1.500 -38H1.500L3 -31H-3ZM-4.500 -31H4.500Q6 -25 5 -21H-5Q-6 -25 -4.500 -31ZM-6.500 -21H6.500V-4H-6.500ZM-8 -4H8V90H-8Z"/><path d="M-2.200 -7V-15A2.200 2.200 0 0 1 2.200 -15V-7ZM-2.200 12V4A2.200 2.200 0 0 1 2.200 4V12ZM-2.200 30V22A2.200 2.200 0 0 1 2.200 22V30Z" fill="#1b4fa3" stroke="none"/></g>`
    const dome = (x: number, r: number) => `<path d="M${x} ${26 - r * 1.900}V${26 - r * 1.300}" stroke-width="1.600"/><path d="M${x - r} 28A${r} ${n(r * 1.250)} 0 0 1 ${x + r} 28Z" fill="url(#k)"/><path d="M${x - r * 0.5} 27Q${n(x - r * 0.45)} ${n(27 - r * 0.8)} ${x} ${n(27 - r * 1.200)}Q${n(x + r * 0.45)} ${n(27 - r * 0.8)} ${x + r * 0.5} 27" fill="none" stroke="#1b4fa3"/>`
    let wind = ""
    for (let i = 0; i < Math.round(w / u) + 3; i++) {
        const [x, y, s] = [roll() * w, h * (0.04 + roll() * 0.5), u * (0.8 + roll())]
        wind += `M${n(x)} ${n(y)}q${n(s)} ${n(-s * 0.35)} ${n(s * 1.800)} 0t${n(s * 0.9)} ${n(-s * 0.35)}q0 ${n(-s * 0.35)} ${n(-s * 0.35)} ${n(-s * 0.1)}`
    }
    let river = ""
    for (let k = 0; k < 4; k++) river += `<path d="M${n(-u * (k % 2 ? 0.7 : 0))} ${n(h * (0.74 + k * 0.075))}${`q${n(u * 0.35)} ${n(-u * 0.3)} ${n(u * 0.7)} 0t${n(u * 0.7)} 0`.repeat(Math.ceil(w / (u * 1.4)) + 1)}" fill="none" stroke="#fff" stroke-opacity="${0.75 - k * 0.15}" stroke-width="${n(u * 0.07)}"/>`
    // El puente de Piedra, de orilla a orilla
    const span = u * 2.2
    const [deck, foot0] = [h * 0.66, h * 0.79]
    let arches = `M0 ${n(deck)}H${w}V${n(foot0)}`
    const first = (halo(b).x % span) - span / 2
    for (let x = first + Math.ceil((w - first) / span) * span; x > -span; x -= span) arches += `H${n(x - span * 0.14)}V${n(foot0 - h * 0.02)}A${n(span * 0.36)} ${n(h * 0.075)} 0 0 0 ${n(x - span * 0.86)} ${n(foot0 - h * 0.02)}V${n(foot0)}`
    const bridge = `<path d="${arches}H0Z" fill="#d9c29a" stroke="#7a6238" stroke-width="${n(u * 0.035)}"/><path d="M0 ${n(deck)}H${w}" stroke="#f6e8cb" stroke-width="${n(u * 0.12)}"/>`
    return grad("b", [[0, "#1248a6"], [0.55, "#4f8fe0"], [1, "#0c2f74"]]) + fill(b, "url(#b)") + glow("d", "#fff", 0.6) + `<pattern id="k" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#f2c14b"/><path d="M0 0H3V3H0ZM3 3H6V6H3Z" fill="#2f8f6b"/><path d="M3 0H6V3H3Z" fill="#fff"/></pattern>` + disc(b, "d", 1.7) + `<path d="${wind}" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="${n(u * 0.055)}" stroke-linecap="round"/>` +
        around(b, `<g fill="#fbfcff" stroke="#123c85" stroke-width="1" stroke-linejoin="round">${dome(-62, 6)}${dome(62, 6)}${dome(-37, 7)}${dome(37, 7)}${dome(0, 24)}<path d="M-72 28H72V90H-72Z"/>${tower(-49, 0)}${tower(49, 0)}${tower(-25, -10)}${tower(25, -10)}</g>`, 0.86) +
        `<path d="M0 ${n(h * 0.72)}H${w}V${h}H0Z" fill="#0f3d91"/>` + river + bridge + foot(b, "#04122f", 0.55)
}

/** La franja, dos rayos y los bloques del barrio, con la ropa tendida */
const teamRayo: Art = (b) => {
    const { w, h, u } = b
    const { x, y, r } = halo(b)
    const roll = dice(107)
    // La franja cruza por detrás de la cabeza, con la misma caída en todas las formas
    const [lean, half] = [r * 1.5, r * 0.42]
    const reach = Math.max(w, h) * 1.2 / r
    const sash = (from: number, to: number) => `M${n(x - r * reach)} ${n(y - lean * reach * 0.6 + from)}L${n(x + r * reach)} ${n(y + lean * reach * 0.6 + from)}V${n(y + lean * reach * 0.6 + to)}L${n(x - r * reach)} ${n(y - lean * reach * 0.6 + to)}Z`
    let stitches = ""
    for (let i = u * 0.3; i < w; i += u * 0.3) stitches += `M${n(i)} 0V${h}`
    const bolt = `<path d="M8 -58L-20 2H-4L-14 46 22 -14H4L20 -58Z"/>`
    // Bloques: ventanas encendidas al azar y alguna cuerda con ropa
    let blocks = ""
    let lit = ""
    let clothes = ""
    for (let at = -u * 0.4, i = 0; at < w; i++) {
        const wide = u * (1.5 + roll() * 0.9)
        const top = h * (0.62 + roll() * 0.13)
        blocks += `M${n(at)} ${h}V${n(top)}H${n(at + wide * 0.3)}v${n(-u * 0.22)}h${n(u * 0.3)}v${n(u * 0.22)}H${n(at + wide)}V${h}Z`
        for (let row = top + u * 0.28; row < h; row += u * 0.5) for (let col = at + u * 0.2; col < at + wide - u * 0.3; col += u * 0.42) if (roll() > 0.45) lit += `M${n(col)} ${n(row)}h${n(u * 0.2)}v${n(u * 0.24)}h${n(-u * 0.2)}Z`
        if (i % 2) for (let k = 0; k < 4; k++) clothes += `<path d="M${n(at + wide + u * 0.09 + k * u * 0.22)} ${n(h * 0.79)}h${n(u * 0.16)}v${n(u * (0.2 + (k % 2) * 0.1))}h${n(-u * 0.16)}Z" fill="${["#e1251b", "#fff", "#ffd23f", "#e1251b"][k]}"/>`
        at += wide + (i % 2 ? u * 1 : u * 0.08)
        if (i % 2) clothes += `<path d="M${n(at - u)} ${n(h * 0.79)}h${n(u)}" stroke="#dfe5ee" stroke-width="${n(u * 0.03)}"/>`
    }
    return grad("b", [[0, "#ffffff"], [1, "#cfd5de"]]) + fill(b, "url(#b)") + `<path d="${stitches}" stroke="#8d97a6" stroke-opacity=".16" stroke-width="${n(u * 0.03)}"/>` +
        grad("s", [[0, "#f0382d"], [1, "#b90f12"]]) + `<path d="${sash(-half, half)}" fill="url(#s)"/><path d="${sash(-half * 1.2, -half * 1.12)}${sash(half * 1.12, half * 1.2)}" fill="#e1251b"/>` +
        glow("d", "#fff3b0", 0.4) + disc(b, "d", 1.25) + grad("o", [[0, "#fff3a6"], [0.5, "#ffd21f"], [1, "#f59a0a"]]) +
        around(b, `<g fill="url(#o)" stroke="#1d1a10" stroke-width="3" stroke-linejoin="round" paint-order="stroke"><g transform="translate(-38 0) rotate(8)">${bolt}</g><g transform="translate(40 -4) scale(-1 1) rotate(8)">${bolt}</g></g>`, 0.9) +
        `<path d="${blocks}" fill="#2a303b" stroke="#12151b" stroke-width="${n(u * 0.03)}"/><path d="${lit}" fill="#ffd76a"/>` + clothes + foot(b, "#07090d", 0.5)
}

// ── Cholismo: la pizarra del 1-0 ──

/** Letras de tiza, a trazos: [dibujo, ancho] sobre 14 de alto */
const CHALK: Record<string, [string, number]> = {
    P: ["M0 14V0H5A4 4 0 0 1 5 8H0", 9], A: ["M0 14L5 0 10 14M2 9H8", 10], R: ["M0 14V0H5A4 4 0 0 1 5 8H0M4 8L9 14", 9], T: ["M0 0H10M5 0V14", 10], I: ["M1 0V14", 2],
    D: ["M0 0V14H2.500A7 7 0 0 0 2.500 0Z", 9.5], O: ["M5.500 0A5.500 7 0 1 0 5.600 0Z", 11], "1": ["M0 3.500L4 0V14", 4], "0": ["M4.500 0A4.500 7 0 1 0 4.600 0Z", 9], "-": ["M0 7.500H6", 6], " ": ["", 5],
}
/** Una línea escrita a tiza que ocupa `wide`, con la altura de la letra que salga */
function chalk(text: string, x: number, y: number, wide: number, color = "#fff"): { svg: string; tall: number } {
    let at = 0
    let letters = ""
    for (const [i, c] of [...text].entries()) {
        const [d, size] = CHALK[c]!
        if (d) letters += `<path transform="translate(${n(at)} ${i % 3 - 1}) rotate(${(i % 2 ? 1 : -1) * 1.5})" d="${d}"/>`
        at += size + 3.500
    }
    const k = wide / (at - 3.5)
    return { svg: `<g transform="translate(${n(x)} ${n(y)}) scale(${Math.round(k * 1000) / 1000})" stroke="${color}" stroke-width="2">${letters}</g>`, tall: 14 * k }
}
export const cholismo: Art = (b) => {
    const { w, h, u } = b
    const { x, y, r } = halo(b)
    const roll = dice(101)
    const wide = w > h * 1.7
    const s = u * 0.05
    // El campo, con la portería propia abajo y todos metidos en ella
    const box = Math.min(w * 0.42, h * 0.9)
    const pitch = `M${n(x - box)} ${h}V${n(h * 0.58)}H${n(x + box)}V${h}M${n(x - box * 0.36)} ${n(h * 0.58)}Q${n(x)} ${n(h * 0.44)} ${n(x + box * 0.36)} ${n(h * 0.58)}`
    let team = ""
    for (let i = 0; i < 10; i++) {
        const k = u * 0.17
        const [px, py] = [x + box * (-0.88 + (i % 5) * 0.44) + (roll() - 0.5) * u * 0.3, h * (i < 5 ? 0.68 : 0.84) + (roll() - 0.5) * u * 0.3]
        team += `M${n(px - k)} ${n(py - k)}l${n(k * 2)} ${n(k * 2)}m0 ${n(-k * 2)}l${n(-k * 2)} ${n(k * 2)}`
    }
    // Los de blanco dan vueltas; el pelotazo, arriba
    let rivals = ""
    for (const dx of [-0.72, 0.72]) rivals += `<circle cx="${n(x + box * dx)}" cy="${n(h * 0.5)}" r="${n(u * 0.18)}"/>`
    // En la cabecera la frase va entre la cabeza y la media, y el resultado debajo
    const banner = w > h * 3
    const [sx, sy] = banner ? [w * 0.648, h * 0.56] : [x + r * 0.79, y]
    const score = chalk("1-0", sx - r * 0.21, sy - r * 0.12, r * 0.42, "#ffe45c")
    const ring = `<ellipse cx="${n(sx)}" cy="${n(sy - r * 0.12 + score.tall / 2)}" rx="${n(r * 0.33)}" ry="${n(score.tall * 0.95)}" transform="rotate(-6 ${n(sx)} ${n(sy)})" stroke="#ffe45c"/>`
    // De negro, corbata y pidiendo más ruido
    const boss = `<g transform="translate(${n(x - r * 0.76)} ${n(y + r * 0.02)}) scale(${Math.round(r * 9) / 1000})"><path d="M-14 -8L-26 -34M14 -8L26 -34M-29 -40l3 6 5-5M29 -40l-3 6-5-5" stroke-width="5"/><path d="M-14 -10Q0 -16 14 -10L12 34H-12Z" fill="#050706" stroke-width="2.400"/><path d="M-6 -12L0 0 6 -12M-9 34L-10 58H-14M9 34L10 58H14" stroke-width="2.600"/><path d="M-2.500 -8H2.500L4 14 0 19 -4 14Z" fill="#fff" stroke="none"/><circle cy="-25" r="10" fill="#1b3a30" stroke-width="2.400"/><path d="M-10 -28Q-6 -39 4 -36 11 -33 10 -26 2 -32 -10 -28Z" fill="#fff" stroke="none"/><ellipse cy="-20" rx="3.200" ry="4" fill="#fff" stroke="none"/><path d="M-38 -52l-5-6M38 -52l5-6M0 -46v-8" stroke-width="2.400"/></g>`
    const lines = wide
        ? (() => { const [tx, size] = [banner ? w * 0.577 : x + r * 1.2, w * 0.142]; const a = chalk("PARTIDO A", tx, h * 0.14, size); return a.svg + chalk("PARTIDO", tx, h * 0.14 + a.tall * 1.55, size).svg })()
        : chalk("PARTIDO A PARTIDO", w * 0.12, h * 0.075, w * 0.76).svg
    let dust = ""
    for (let i = 0; i < 5; i++) dust += `<ellipse cx="${n(roll() * w)}" cy="${n(roll() * h)}" rx="${n(u * (1.5 + roll() * 2))}" ry="${n(u * 0.5)}" transform="rotate(${n(-20 + roll() * 12)} ${n(w / 2)} ${n(h / 2)})" fill="#fff" fill-opacity=".045"/>`
    return grad("b", [[0, "#24493d"], [1, "#10241d"]]) + fill(b, "url(#b)") + dust +
        `<g fill="none" stroke="#fff" stroke-width="${n(s)}" stroke-linecap="round" stroke-linejoin="round"><g stroke-opacity=".5"><path d="${pitch}"/></g><path d="${team}" stroke="#ff7b6e" stroke-width="${n(s * 1.5)}"/><g stroke="#cfe6ff">${rivals}</g>${ring}${score.svg}${boss}${lines}</g>`
}

export const TEAM_ART = {
    teamMadrid, teamBarcelona, teamAtletico, teamAthletic, teamBetis, teamSevilla, teamValencia, teamZaragoza, teamRayo,
} satisfies Partial<Record<BackgroundKey, Art>>
