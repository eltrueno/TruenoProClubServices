import { compareMetrics, compareRow, compareScore, sumPlayerStats, type IClubMember, type IPlayerStats } from "@trueno-proclub-services/shared"
import {
    BASE, FONT, FOOTER_Y, MARGIN, OG_HEIGHT, OG_WIDTH, crest, escapeXml, fitSize, getClub, levelTag, mixWithWhite, playerPhoto, svg, toJpeg,
    type Overlay, type Standing
} from "./shareImage.service.js"

/**
 * Imagen para compartir del comparador: los dos bustos frente a frente, el marcador de «ventajas» y las
 * stats más vistosas enfrentadas. Mismas cuentas que la pestaña Comparador (playerCompare, en shared).
 */

export type StatGroups = { official: IPlayerStats[]; friendly: IPlayerStats[] }
export interface ComparePair {
    a: { member: IClubMember; stats: StatGroups; standing?: Standing }
    b: { member: IClubMember; stats: StatGroups; standing?: Standing }
    /** solo oficiales / amistosos, si se ha compartido con ese filtro */
    scope: "all" | "official" | "friendly"
}

/** Azul del segundo jugador, el mismo que en la web */
const B_COLOR = "#5b8def"
const FIELD_ROWS = ["rating", "goals", "assists", "passRate", "tackleRate", "winRate"]
const GOALKEEPER_ROWS = ["rating", "saves", "cleanSheetRate", "passRate", "goals", "winRate"]

/** Su posición: en la que más ha jugado, contando todo (como la ficha) */
const mainPosition = ({ official, friendly }: StatGroups) => {
    const games = new Map<string, number>()
    for (const s of [...official, ...friendly]) games.set(s.position, (games.get(s.position) ?? 0) + (s.gamesPlayed || 0))
    return [...games.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] ?? ""
}

export function comparePlayers(p: ComparePair) {
    const totals = (s: StatGroups) => sumPlayerStats(p.scope === "all" ? [...s.official, ...s.friendly] : s[p.scope])
    const a = totals(p.a.stats), b = totals(p.b.stats)
    const goalkeeper = [p.a, p.b].some((x) => mainPosition(x.stats) === "goalkeeper")
    const rows = compareMetrics("perGame", goalkeeper).map((m) => compareRow(m, a, b))
    const shown = (goalkeeper ? GOALKEEPER_ROWS : FIELD_ROWS).map((key) => rows.find((r) => r.key === key)!)
    return { rows, shown, score: compareScore(rows), games: { a: a.gamesPlayed, b: b.gamesPlayed } }
}

export const compareTitle = (p: ComparePair) => `${p.a.member.playerName} contra ${p.b.member.playerName}`

export function describeCompare(p: ComparePair) {
    const { rows, score } = comparePlayers(p)
    const [a, b] = [p.a.member.playerName, p.b.member.playerName]
    const lead = score.a === score.b ? `Empate a ${score.a} ventajas` : score.a > score.b ? `Gana ${a} ${score.a}-${score.b}` : `Gana ${b} ${score.b}-${score.a}`
    const row = (key: string, label: string) => { const r = rows.find((x) => x.key === key)!; return `${label}: ${r.aText} y ${r.bText}` }
    return [`${lead} en ${rows.length} stats`, row("rating", "nota"), row("goals", "goles por partido"), row("winRate", "victorias")].join(" · ")
}

export async function renderCompareImage(p: ComparePair): Promise<Buffer> {
    const c = await getClub()
    const { rows, shown, score, games } = comparePlayers(p)
    const W = OG_WIDTH, H = OG_HEIGHT, CENTER = W / 2, PHOTO_W = 420
    const A = mixWithWhite(c.primary, 0.12), A_SOFT = mixWithWhite(c.primary, 0.45), B_SOFT = mixWithWhite(B_COLOR, 0.3)
    const L = MARGIN - 22, R = W - MARGIN + 22, TAG_TOP = FOOTER_Y - 122
    const [left, right, logo, tagA, tagB] = await Promise.all([
        playerPhoto(p.a.member.imageUrl, PHOTO_W, "left"),
        playerPhoto(p.b.member.imageUrl, PHOTO_W, "right"),
        crest(c.logo, c.logoMono, 34),
        levelTag(p.a.standing, L, TAG_TOP, { size: 44, width: 320, plate: true }),
        levelTag(p.b.standing, R, TAG_TOP, { size: 44, width: 320, anchor: "end", plate: true }),
    ])

    const scope = p.scope === "official" ? " · OFICIALES" : p.scope === "friendly" ? " · AMISTOSOS" : ""
    // Filas del centro: valor, nombre y valor, con la barra debajo creciendo hacia cada lado
    const HALF = 206, TOP = 262, STEP = 49
    const table = shown.map((r, i) => {
        const y = TOP + i * STEP, bar = HALF - 4
        const value = (text: string, side: "a" | "b") => {
            const wins = r.win === side
            return `<text x="${side === "a" ? CENTER - HALF : CENTER + HALF}" y="${y}" text-anchor="${side === "a" ? "start" : "end"}" font-family="${FONT}" font-size="27" font-weight="900"
                fill="${wins ? (side === "a" ? A_SOFT : B_SOFT) : "#fff"}" fill-opacity="${wins || r.win === null ? 1 : 0.6}">${escapeXml(text)}</text>`
        }
        const wa = Math.max(6, (bar * r.aPct) / 100), wb = Math.max(6, (bar * r.bPct) / 100)
        return `${value(r.aText, "a")}${value(r.bText, "b")}
            <text x="${CENTER}" y="${y - 2}" text-anchor="middle" font-family="${FONT}" font-size="17" font-weight="800" letter-spacing="1.5" fill="#fff" fill-opacity="0.8">${escapeXml(r.label.toUpperCase())}</text>
            <rect x="${CENTER - HALF}" y="${y + 9}" width="${bar}" height="7" rx="3.5" fill="#fff" fill-opacity="0.12"/>
            <rect x="${CENTER + 4}" y="${y + 9}" width="${bar}" height="7" rx="3.5" fill="#fff" fill-opacity="0.12"/>
            <rect x="${CENTER - 4 - wa}" y="${y + 9}" width="${wa}" height="7" rx="3.5" fill="${A}" fill-opacity="${r.win === "b" ? 0.55 : 1}"/>
            <rect x="${CENTER + 4}" y="${y + 9}" width="${wb}" height="7" rx="3.5" fill="${B_COLOR}" fill-opacity="${r.win === "a" ? 0.55 : 1}"/>`
    }).join("")

    const name = (text: string, x: number, anchor: "start" | "end") =>
        `<text x="${x}" y="${FOOTER_Y - 22}" text-anchor="${anchor}" font-family="${FONT}" font-size="${fitSize(text, 320, 44)}" font-weight="900" letter-spacing="-1" fill="#fff">${escapeXml(text)}</text>`
    const played = (n: number, x: number, anchor: "start" | "end", color: string) =>
        `<text x="${x}" y="${FOOTER_Y + 8}" text-anchor="${anchor}" font-family="${FONT}" font-size="20" font-weight="800" letter-spacing="2" fill="${color}">${n} ${n === 1 ? "PARTIDO" : "PARTIDOS"}</text>`
    const clubName = c.name.toUpperCase(), logoW = logo ? logo.info.width + 12 : 0
    const clubX = CENTER - (clubName.length * 15.5 + logoW) / 2

    const under = svg(`
        <defs>
            <radialGradient id="r" cx="1" cy="0.1" r="0.75"><stop offset="0" stop-color="${B_COLOR}" stop-opacity="0.8"/><stop offset="1" stop-color="${B_COLOR}" stop-opacity="0"/></radialGradient>
            <radialGradient id="l" cx="0" cy="0.1" r="0.75"><stop offset="0" stop-color="${c.primary}" stop-opacity="0.95"/><stop offset="1" stop-color="${c.primary}" stop-opacity="0"/></radialGradient>
        </defs>
        <rect width="${W}" height="${H}" fill="${BASE}"/>
        <rect width="${W}" height="${H}" fill="url(#l)"/><rect width="${W}" height="${H}" fill="url(#r)"/>`)
    const shade = svg(`
        <defs>
            <linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0.6" stop-color="${BASE}" stop-opacity="0"/><stop offset="0.9" stop-color="${BASE}" stop-opacity="0.94"/></linearGradient>
            <linearGradient id="m" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${BASE}" stop-opacity="0"/><stop offset="0.2" stop-color="${BASE}" stop-opacity="0.8"/><stop offset="0.8" stop-color="${BASE}" stop-opacity="0.8"/><stop offset="1" stop-color="${BASE}" stop-opacity="0"/></linearGradient>
        </defs>
        <rect x="${CENTER - 290}" width="580" height="${H}" fill="url(#m)"/>
        <rect width="${W}" height="${H}" fill="url(#s)"/>
        <rect y="${H - 10}" width="${CENTER}" height="10" fill="${c.primary}"/><rect x="${CENTER}" y="${H - 10}" width="${CENTER}" height="10" fill="${B_COLOR}"/>`)
    const text = svg(`
        <text x="${CENTER}" y="60" text-anchor="middle" font-family="${FONT}" font-size="22" font-weight="800" letter-spacing="5" fill="#fff" fill-opacity="0.75">CARA A CARA${scope}</text>
        <text x="${CENTER}" y="168" text-anchor="middle" font-family="${FONT}" font-size="${score.a > 9 || score.b > 9 ? 104 : 118}" font-weight="900" letter-spacing="-3"><tspan fill="${A_SOFT}">${score.a}</tspan><tspan fill="#fff" fill-opacity="0.35">-</tspan><tspan fill="${B_SOFT}">${score.b}</tspan></text>
        <text x="${CENTER}" y="204" text-anchor="middle" font-family="${FONT}" font-size="18" font-weight="700" fill="#fff" fill-opacity="0.75">ventajas en ${rows.length} stats${score.ties ? ` · ${score.ties} ${score.ties === 1 ? "empate" : "empates"}` : ""}</text>
        ${table}
        ${name(p.a.member.playerName, L, "start")}${name(p.b.member.playerName, R, "end")}
        ${played(games.a, L, "start", A_SOFT)}${played(games.b, R, "end", B_SOFT)}
        <text x="${clubX + logoW}" y="${FOOTER_Y + 4}" font-family="${FONT}" font-size="18" font-weight="800" letter-spacing="3" fill="#fff" fill-opacity="0.8">${escapeXml(clubName)}</text>`)

    const layers: Overlay[] = [{ input: under, left: 0, top: 0 }]
    if (left) layers.push({ input: left, left: 0, top: 0 })
    if (right) layers.push({ input: right, left: W - PHOTO_W, top: 0 })
    layers.push({ input: shade, left: 0, top: 0 })
    if (logo) layers.push({ input: logo.data, left: Math.round(clubX), top: FOOTER_Y - 20 })
    layers.push({ input: svg(tagA.text + tagB.text), left: 0, top: 0 }, ...tagA.layers, ...tagB.layers, { input: text, left: 0, top: 0 })
    return toJpeg(layers)
}
