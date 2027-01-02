import sharp from "sharp"
import { ACHIEVEMENT_CATEGORY_ICONS, type IMatch, type IMatchClub, type IMatchPlayer } from "@trueno-proclub-services/shared"
import {
    BASE, FONT, OG_HEIGHT, OG_WIDTH, background, clip, crest, escapeXml, fitSize, getClub, mixWithWhite, num, playerFace, svg, toJpeg,
    type Overlay, type ShareClub
} from "./shareImage.service.js"
import { ASSIST_ICON, GOAL_ICON } from "./shareIcons.js"

/**
 * Imagen para compartir de un partido: el marcador, el resumen y los jugadores en el campo (colocados
 * como en la pestaña Jugadores de la web), con su nota, sus goles y sus asistencias.
 * - Normal: a la izquierda, el resultado; a la derecha, nuestro once.
 * - Derbi (el rival es otro club de la comunidad): mismo estilo, pero con los dos equipos frente a frente
 *   en un campo a todo lo ancho, los dos escudos (también enormes, de fondo) y una luz de cada club.
 */

const TYPE_LABEL: Record<string, string> = { league: "Liga", playoff: "Playoff", friendly: "Amistoso" }
const RESULT: Record<string, { label: string; bg: string; fg: string }> = {
    win: { label: "VICTORIA", bg: "#22c55e", fg: "#052e16" },
    tie: { label: "EMPATE", bg: "#e5e7eb", fg: "#111827" },
    loose: { label: "DERROTA", bg: "#ef4444", fg: "#ffffff" },
}
const AMBER = "#fbbf24"

// ── Textos ──

/** Nuestro club y el rival (igual que matchSides en la web) */
export const matchSides = (m: IMatch): { ours: IMatchClub; rival: IMatchClub } =>
    m.localTeam ? { ours: m.localClub, rival: m.awayClub } : { ours: m.awayClub, rival: m.localClub }

/** El otro club de la comunidad, si el partido es un derbi */
export const derbyRival = (club: ShareClub, m: IMatch) => {
    const name = matchSides(m).rival.name.trim().toLowerCase()
    return club.otherClubs.find((o) => o.name.toLowerCase() === name) ?? null
}

const scorers = (club: IMatchClub) => club.players.filter((p) => p.goals > 0).sort((a, b) => b.goals - a.goals)
const scorerText = (p: IMatchPlayer) => (p.goals > 1 ? `${p.playerName} ×${p.goals}` : p.playerName)

export const matchDate = (m: IMatch) =>
    new Date(m.timestamp * 1000).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Madrid" })

export function describeMatch(m: IMatch, derby = false) {
    const { ours, rival } = matchSides(m)
    const goals = scorers(ours).map(scorerText).join(", ")
    const mvp = [...ours.players, ...rival.players].find((p) => p.manOfTheMatch)
    return [
        `${derby ? "Derbi" : TYPE_LABEL[m.matchType] ?? m.matchType}, ${matchDate(m)}`,
        goals ? `Goles: ${goals}` : null,
        mvp ? `MVP: ${mvp.playerName}` : null,
    ].filter(Boolean).join(" · ")
}

export const matchTitle = (m: IMatch) => {
    const { ours, rival } = matchSides(m)
    return `${ours.name} ${ours.matchStats.goals}-${rival.matchStats.goals} ${rival.name}`
}

const resultOf = (m: IMatch) => (m.voided ? { label: "NULO", bg: "#6b7280", fg: "#ffffff" } : RESULT[m.result] ?? RESULT.tie)
const noteOf = (m: IMatch) => {
    const { ours, rival } = matchSides(m)
    if (m.winnerByPen && ours.penaltiesScore !== undefined && rival.penaltiesScore !== undefined) return `${ours.penaltiesScore}-${rival.penaltiesScore} en los penaltis`
    return m.winnerByDnf ? "Por abandono" : ""
}

/** El resumen: lo de los dos equipos, uno al lado del otro */
const summary = (ours: IMatchClub, rival: IMatchClub) => {
    const pct = (ok: number, of: number) => (of ? Math.round((ok / of) * 100) : 0)
    const a = ours.matchStats, b = rival.matchStats
    return [
        { label: "TIROS", a: a.shots, b: b.shots, unit: "" },
        { label: "% PASE", a: pct(a.passesSuccess, a.passesMade), b: pct(b.passesSuccess, b.passesMade), unit: "%" },
        { label: "ENTRADAS", a: a.tackleSuccess, b: b.tackleSuccess, unit: "" },
    ]
}

// ── Piezas ──

const chip = (cx: number, top: number, r: ReturnType<typeof resultOf>, size = 20) => {
    const w = r.label.length * size * 0.8 + size * 2, h = size * 2
    return `<rect x="${cx - w / 2}" y="${top}" width="${w}" height="${h}" rx="${h / 2}" fill="${r.bg}"/>
        <text x="${cx + 1}" y="${top + h / 2 + size * 0.36}" text-anchor="middle" font-family="${FONT}" font-size="${size}" font-weight="900" letter-spacing="2" fill="${r.fg}">${r.label}</text>`
}

/** Escudo genérico (de los rivales de fuera no tenemos): un escudo con sus iniciales, de `h` px de alto */
const genericCrest = (cx: number, top: number, h: number, name: string) => {
    const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => [...w][0]!.toUpperCase()).join("")
    return `<g transform="translate(${cx - (h * 150) / 360} ${top}) scale(${h / 180})">
        <path d="M0 18 L75 0 L150 18 L150 95 C150 140 115 168 75 180 C35 168 0 140 0 95 Z" fill="#fff" fill-opacity="0.07" stroke="#fff" stroke-opacity="0.35" stroke-width="4"/>
        <text x="75" y="110" text-anchor="middle" font-family="${FONT}" font-size="60" font-weight="900" fill="#fff" fill-opacity="0.85">${escapeXml(initials)}</text></g>`
}

/** Un icono de 24×24 llevado a `size` px */
const icon = (body: string, x: number, y: number, size: number, fill = "#fff") =>
    `<g transform="translate(${x} ${y}) scale(${size / 24})" fill="${fill}">${body}</g>`

const ratingTone = (r: number) =>
    r >= 8 ? { bg: "#22c55e", fg: "#052e16" } : r >= 7 ? { bg: "#a3e635", fg: "#1a2e05" } : r >= 6 ? { bg: "#fbbf24", fg: "#422006" } : { bg: "#ef4444", fg: "#ffffff" }

// ── Jugadores en el campo ──

/** Profundidad de cada línea, de la portería propia (0) a la del rival (1) */
const DEPTH: Record<string, number> = { goalkeeper: 0.1, defender: 0.33, midfielder: 0.62, forward: 0.87 }

interface TeamStyle {
    /** de (profundidad, a lo ancho), las dos de 0 a 1, a píxeles */
    at: (depth: number, across: number) => { x: number; y: number }
    size: number
    nameSize: number
    nameWidth: number
    /** cuánto se separan en zigzag las líneas de 5 o más (en profundidad) */
    zigzag: number
    /** borde de la ficha y relleno (tras la foto o las iniciales) */
    ring: string
    fill: string
}

/**
 * Un equipo sobre el campo, repartido por líneas (EA solo da la posición general, así que en cada una van
 * repartidos a lo ancho). Devuelve las capas en orden: círculos, caras y, encima, notas y nombres.
 */
export async function team(players: IMatchPlayer[], photos: Map<string, string>, t: TeamStyle): Promise<{ under: string; faces: Overlay[]; over: string; placed: { p: IMatchPlayer; x: number; y: number }[] }> {
    const lines = new Map<string, IMatchPlayer[]>()
    for (const p of players) lines.set(p.position, [...(lines.get(p.position) ?? []), p])
    const placed = [...lines.entries()].flatMap(([pos, list]) => list.map((p, i) => {
        const wave = list.length >= 5 ? (i % 2 ? -t.zigzag : t.zigzag) : 0
        // Uno al lado del otro (no en zigzag ni en columna), el nombre no puede pisar el del vecino
        const gap = Math.abs(t.at(0, 1 / (list.length + 1)).x - t.at(0, 0).x)
        const room = gap && !wave ? Math.min(t.nameWidth, gap - 3) : t.nameWidth
        return { p, room, ...t.at((DEPTH[pos] ?? 0.5) + wave, (i + 1) / (list.length + 1)) }
    }))
    const r = t.size / 2
    const images = await Promise.all(placed.map(({ p }) => playerFace(photos.get(p.playerId), t.size)))

    const under = placed.map(({ p, x, y }, i) => `
        <circle cx="${x}" cy="${y + 4}" r="${r + 4}" fill="#000" fill-opacity="0.35"/>
        <circle cx="${x}" cy="${y}" r="${r + 3}" fill="${t.ring}"/>
        <circle cx="${x}" cy="${y}" r="${r}" fill="${t.fill}"/>
        ${images[i] ? "" : `<text x="${x}" y="${y + r * 0.27}" text-anchor="middle" font-family="${FONT}" font-size="${r * 0.76}" font-weight="900" fill="#fff">${escapeXml([...p.playerName].slice(0, 2).join("").toUpperCase())}</text>`}`).join("")

    const over = placed.map(({ p, x, y, room }) => {
        const tone = ratingTone(p.rating), f = t.size * 0.25, h = f * 1.42
        const rating = num(p.rating, 1), rw = rating.length * f * 0.52 + f * 0.75
        // Goles, asistencias y roja, en una pastilla a la izquierda
        const items = [
            ...(p.goals ? [{ body: GOAL_ICON, n: p.goals }] : []),
            ...(p.assists ? [{ body: ASSIST_ICON, n: p.assists }] : []),
            ...(p.redCards ? [{ body: null, n: 1 }] : []),
        ]
        const widths = items.map((it) => (it.body ? h * 0.8 : h * 0.5) + (it.n > 1 ? f * 0.68 : 0))
        const aw = widths.reduce((s, w) => s + w, 0) + (items.length + 1) * f * 0.25
        let ax = x - r * 0.42 - aw + f * 0.25
        const ay = y + r - h * 0.72
        const actions = items.map((it, i) => {
            const at = ax
            ax += widths[i] + f * 0.25
            return `${it.body ? icon(it.body, at, ay + h * 0.1, h * 0.8) : `<rect x="${at}" y="${ay + h * 0.18}" width="${h * 0.44}" height="${h * 0.64}" rx="2" fill="#ef4444"/>`}
                ${it.n > 1 ? `<text x="${at + h * 0.86}" y="${ay + h * 0.76}" font-family="${FONT}" font-size="${f}" font-weight="900" fill="#fff">${it.n}</text>` : ""}`
        }).join("")
        const name = clip(p.playerName, room, t.nameSize, 0.6)
        const nw = name.length * t.nameSize * 0.57 + t.nameSize, ny = y + r + h * 0.4
        return `
            <rect x="${x - nw / 2}" y="${ny}" width="${nw}" height="${t.nameSize * 1.45}" rx="${t.nameSize * 0.35}" fill="#000" fill-opacity="0.72"/>
            <text x="${x}" y="${ny + t.nameSize * 1.06}" text-anchor="middle" font-family="${FONT}" font-size="${t.nameSize}" font-weight="700" fill="#fff">${escapeXml(name)}</text>
            ${items.length ? `<rect x="${x - r * 0.42 - aw}" y="${ay}" width="${aw}" height="${h}" rx="${h * 0.28}" fill="#0b0c10" fill-opacity="0.92"/>${actions}` : ""}
            <rect x="${x + r * 0.22}" y="${ay}" width="${rw}" height="${h}" rx="${h * 0.28}" fill="${tone.bg}"/>
            <text x="${x + r * 0.22 + rw / 2}" y="${ay + h * 0.76}" text-anchor="middle" font-family="${FONT}" font-size="${f}" font-weight="900" fill="${tone.fg}">${rating}</text>
            ${p.manOfTheMatch ? `<circle cx="${x + r * 0.78}" cy="${y - r * 0.78}" r="${t.size * 0.21}" fill="#0b0c10"/>${icon(ACHIEVEMENT_CATEGORY_ICONS.collection.solid, x + r * 0.78 - t.size * 0.145, y - r * 0.78 - t.size * 0.145, t.size * 0.29, AMBER)}` : ""}`
    }).join("")

    const faces = placed.flatMap(({ x, y }, i): Overlay[] => (images[i] ? [{ input: images[i]!, left: Math.round(x - r), top: Math.round(y - r) }] : []))
    return { under, faces, over, placed }
}

interface Rect { x: number; y: number; w: number; h: number }
/** El campo en vertical, visto desde arriba */
export const pitchLines = (F: Rect) => `
    <defs><clipPath id="field"><rect x="${F.x}" y="${F.y}" width="${F.w}" height="${F.h}" rx="18"/></clipPath></defs>
    <rect x="${F.x}" y="${F.y}" width="${F.w}" height="${F.h}" rx="18" fill="#000" fill-opacity="0.32"/>
    <g clip-path="url(#field)">${Array.from({ length: 5 }, (_, i) => `<rect x="${F.x}" y="${F.y + (F.h / 10) * (i * 2)}" width="${F.w}" height="${F.h / 10}" fill="#fff" fill-opacity="0.025"/>`).join("")}</g>
    <g fill="none" stroke="#fff" stroke-opacity="0.16" stroke-width="2.5">
        <rect x="${F.x}" y="${F.y}" width="${F.w}" height="${F.h}" rx="18"/>
        <line x1="${F.x}" y1="${F.y + F.h / 2}" x2="${F.x + F.w}" y2="${F.y + F.h / 2}"/>
        <circle cx="${F.x + F.w / 2}" cy="${F.y + F.h / 2}" r="66"/>
        <path d="M${F.x + F.w * 0.27} ${F.y} v70 h${F.w * 0.46} v-70 M${F.x + F.w * 0.27} ${F.y + F.h} v-70 h${F.w * 0.46} v70"/></g>`

export async function renderMatchImage(m: IMatch, photos: Map<string, string>): Promise<Buffer> {
    const c = await getClub()
    const derby = derbyRival(c, m)
    return derby ? renderDerby(m, photos, c, derby) : renderNormal(m, photos, c)
}

// ── Partido normal ──

async function renderNormal(m: IMatch, photos: Map<string, string>, c: ShareClub) {
    const { ours, rival } = matchSides(m)
    const accent = mixWithWhite(c.primary, 0.45)
    // Columna del resultado, y el campo a la derecha
    const X0 = 56, X1 = 536, MID = (X0 + X1) / 2, LEFT = X0 + 74, RIGHT = X1 - 74
    const F = { x: 596, y: 36, w: 556, h: 548 }
    const CREST_H = 112, CREST_TOP = 104
    const [ourCrest, eleven] = await Promise.all([
        crest(c.logo, c.logoMono, CREST_H),
        team(ours.players, photos, {
            at: (depth, across) => ({ x: F.x + across * F.w, y: F.y + 6 + (1 - depth) * (F.h - 18) }),
            size: 70, nameSize: 15, nameWidth: 128, zigzag: 0.075, ring: mixWithWhite(c.primary, 0.15), fill: mixWithWhite(c.primary, 0.05),
        }),
    ])

    const score = `${ours.matchStats.goals}-${rival.matchStats.goals}`
    const note = noteOf(m)
    const kicker = `${TYPE_LABEL[m.matchType] ?? m.matchType}  ·  ${matchDate(m)}`.toUpperCase()
    const name = (text: string, cx: number) =>
        `<text x="${cx}" y="${CREST_TOP + CREST_H + 34}" text-anchor="middle" font-family="${FONT}" font-size="${fitSize(text, 218, 23, 0.66)}" font-weight="900" fill="#fff">${escapeXml(text)}</text>`
    const goals = scorers(ours)
    const goalLine = goals.slice(0, 3).map(scorerText).join(", ") + (goals.length > 3 ? ` y ${goals.length - 3} más` : "")
    const stats = summary(ours, rival)

    const under = svg(`${pitchLines(F)}${eleven.under}`)

    const over = svg(`
        ${eleven.over}
        <text x="${MID}" y="72" text-anchor="middle" font-family="${FONT}" font-size="${fitSize(kicker, X1 - X0, 21, 0.84)}" font-weight="800" letter-spacing="3" fill="${accent}">${escapeXml(kicker)}</text>
        ${ourCrest ? "" : genericCrest(LEFT, CREST_TOP, CREST_H, ours.name)}
        ${genericCrest(RIGHT, CREST_TOP, CREST_H, rival.name)}
        <text x="${MID}" y="${CREST_TOP + 92}" text-anchor="middle" font-family="${FONT}" font-size="${score.length > 3 ? 88 : 106}" font-weight="900" letter-spacing="-3" fill="#fff">${score}</text>
        ${name(ours.name, LEFT + 20)}${name(rival.name, RIGHT - 20)}
        ${chip(MID, 274, resultOf(m), 21)}
        ${note ? `<text x="${MID}" y="344" text-anchor="middle" font-family="${FONT}" font-size="20" font-weight="700" fill="#fff" fill-opacity="0.75">${escapeXml(note)}</text>` : ""}
        ${goalLine ? `${icon(GOAL_ICON, X0, 368, 26)}
        <text x="${X0 + 38}" y="389" font-family="${FONT}" font-size="${fitSize(goalLine, X1 - X0 - 38, 23, 0.66)}" font-weight="700" fill="#fff">${escapeXml(goalLine)}</text>` : ""}
        ${stats.map((s, i) => {
        const y = 440 + i * 52, w = X1 - X0, share = s.a + s.b ? s.a / (s.a + s.b) : 0.5, cut = Math.min(w - 12, Math.max(12, w * share))
        return `
            <text x="${X0}" y="${y}" font-family="${FONT}" font-size="24" font-weight="900" fill="#fff">${s.a}${s.unit}</text>
            <text x="${MID}" y="${y - 2}" text-anchor="middle" font-family="${FONT}" font-size="16" font-weight="800" letter-spacing="3" fill="#fff" fill-opacity="0.6">${s.label}</text>
            <text x="${X1}" y="${y}" text-anchor="end" font-family="${FONT}" font-size="24" font-weight="900" fill="#fff" fill-opacity="0.75">${s.b}${s.unit}</text>
            <rect x="${X0}" y="${y + 10}" width="${cut - 3}" height="7" rx="3.5" fill="${mixWithWhite(c.primary, 0.12)}"/>
            <rect x="${X0 + cut + 3}" y="${y + 10}" width="${w - cut - 3}" height="7" rx="3.5" fill="#fff" fill-opacity="0.28"/>`
    }).join("")}`)

    const layers: Overlay[] = [{ input: background(c.primary, null), left: 0, top: 0 }, { input: under, left: 0, top: 0 }, ...eleven.faces]
    if (ourCrest) layers.push({ input: ourCrest.data, left: Math.round(LEFT - ourCrest.info.width / 2), top: CREST_TOP })
    layers.push({ input: over, left: 0, top: 0 })
    return toJpeg(layers)
}

// ── Derbi ──

/** Un escudo enorme y casi transparente, para el fondo */
const watermark = async (file: { data: Buffer; info: { width: number; height: number } } | null, opacity: number) =>
    file && sharp(file.data).composite([{
        input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${file.info.width}" height="${file.info.height}"><rect width="100%" height="100%" fill="#fff" fill-opacity="${opacity}"/></svg>`),
        blend: "dest-in",
    }]).png().toBuffer()

async function renderDerby(m: IMatch, photos: Map<string, string>, c: ShareClub, other: ShareClub["otherClubs"][number]) {
    const { ours, rival } = matchSides(m)
    const W = OG_WIDTH, H = OG_HEIGHT, CENTER = W / 2
    const X0 = 48, X1 = W - 48
    const F = { x: X0, y: 200, w: X1 - X0, h: 330 }
    const CREST_H = 128, CREST_TOP = 52, CREST_X = 196
    const BIG = 600
    // Los dos clubes son granates: las fichas del rival van en claro para no confundirlas con las nuestras
    const theirs = other.primary ?? c.primary
    const style = { size: 52, nameSize: 13, nameWidth: 119, zigzag: 0.085 }
    const PAD = 10, half = F.w / 2 - 16
    const across = (a: number) => F.y - 8 + a * F.h
    const [ourCrest, rivalCrest, ourBig, rivalBig, left, right] = await Promise.all([
        crest(c.logo, c.logoMono, CREST_H),
        crest(other.logo, other.logoMono, CREST_H),
        crest(c.logo, c.logoMono, BIG).then((f) => watermark(f, 0.1)),
        crest(other.logo, other.logoMono, BIG).then((f) => watermark(f, 0.07)),
        team(ours.players, photos, { ...style, ring: mixWithWhite(c.primary, 0.15), fill: mixWithWhite(c.primary, 0.05), at: (d, a) => ({ x: F.x + PAD + d * half, y: across(a) }) }),
        team(rival.players, photos, { ...style, ring: "#e5e7eb", fill: "#4b4f5a", at: (d, a) => ({ x: F.x + F.w - PAD - d * half, y: across(a) }) }),
    ])

    const glow = (id: string, cx: number, color: string) =>
        `<radialGradient id="${id}" cx="${cx}" cy="0" r="0.62"><stop offset="0" stop-color="${color}" stop-opacity="0.8"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`
    const back = svg(`
        <defs>${glow("a", 0, c.primary)}${glow("b", 1, theirs)}</defs>
        <rect width="${W}" height="${H}" fill="${BASE}"/>
        <rect width="${W}" height="${H}" fill="url(#a)"/><rect width="${W}" height="${H}" fill="url(#b)"/>`)
    const under = svg(`
        <defs><clipPath id="field"><rect x="${F.x}" y="${F.y}" width="${F.w}" height="${F.h}" rx="18"/></clipPath>
            <linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0.45" stop-color="${BASE}" stop-opacity="0"/><stop offset="0.85" stop-color="${BASE}"/></linearGradient></defs>
        <rect width="${W}" height="${H}" fill="url(#fade)"/>
        <rect x="${F.x}" y="${F.y}" width="${F.w}" height="${F.h}" rx="18" fill="#000" fill-opacity="0.42"/>
        <g clip-path="url(#field)">${Array.from({ length: 6 }, (_, i) => `<rect x="${F.x + (F.w / 12) * (i * 2)}" y="${F.y}" width="${F.w / 12}" height="${F.h}" fill="#fff" fill-opacity="0.025"/>`).join("")}</g>
        <g fill="none" stroke="#fff" stroke-opacity="0.16" stroke-width="2.5">
            <rect x="${F.x}" y="${F.y}" width="${F.w}" height="${F.h}" rx="18"/>
            <line x1="${CENTER}" y1="${F.y}" x2="${CENTER}" y2="${F.y + F.h}"/>
            <circle cx="${CENTER}" cy="${F.y + F.h / 2}" r="58"/>
            <path d="M${F.x} ${F.y + F.h * 0.24} h84 v${F.h * 0.52} h-84 M${F.x + F.w} ${F.y + F.h * 0.24} h-84 v${F.h * 0.52} h84"/>
        </g>
        ${left.under}${right.under}
        <rect y="${H - 10}" width="${CENTER}" height="10" fill="${c.primary}"/><rect x="${CENTER}" y="${H - 10}" width="${CENTER}" height="10" fill="${other.logoMono ? "#e5e7eb" : theirs}"/>`)

    // Nombre y goleadores, por fuera de cada escudo
    const textW = CENTER - CREST_X - CREST_H / 2 - 16 - X0
    const side = (club: IMatchClub, x: number, anchor: "start" | "end") => {
        const list = scorers(club)
        const rows = list.slice(0, 3).map(scorerText)
        if (list.length > 3) rows[2] = `${rows[2]} y ${list.length - 3} más`
        return `<text x="${x}" y="88" text-anchor="${anchor}" font-family="${FONT}" font-size="${fitSize(club.name, textW, 30, 0.7)}" font-weight="900" fill="#fff">${escapeXml(club.name)}</text>
            ${rows.map((r, i) => `<text x="${x}" y="${120 + i * 27}" text-anchor="${anchor}" font-family="${FONT}" font-size="20" font-weight="600" fill="#fff" fill-opacity="0.75">${escapeXml(clip(r, textW, 20, 0.6))}</text>`).join("")}`
    }
    const score = `${ours.matchStats.goals}-${rival.matchStats.goals}`
    const kicker = ["Derbi", matchDate(m), noteOf(m)].filter(Boolean).join("  ·  ").toUpperCase()
    const COL = 330, GAP = (F.w - COL * 3) / 2

    const over = svg(`
        ${left.over}${right.over}
        <text x="${CENTER}" y="42" text-anchor="middle" font-family="${FONT}" font-size="${fitSize(kicker, 760, 20, 0.84)}" font-weight="800" letter-spacing="4" fill="${mixWithWhite(c.primary, 0.45)}">${escapeXml(kicker)}</text>
        ${ourCrest ? "" : genericCrest(CENTER - CREST_X, CREST_TOP, CREST_H, ours.name)}
        ${rivalCrest ? "" : genericCrest(CENTER + CREST_X, CREST_TOP, CREST_H, rival.name)}
        ${side(ours, X0, "start")}${side(rival, X1, "end")}
        <text x="${CENTER}" y="138" text-anchor="middle" font-family="${FONT}" font-size="${score.length > 3 ? 82 : 100}" font-weight="900" letter-spacing="-3" fill="#fff">${score}</text>
        ${chip(CENTER, 152, resultOf(m), 17)}
        ${summary(ours, rival).map((s, i) => {
        const x = F.x + i * (COL + GAP), y = 570, cut = Math.min(COL - 12, Math.max(12, s.a + s.b ? (COL * s.a) / (s.a + s.b) : COL / 2))
        return `
            <text x="${x}" y="${y}" font-family="${FONT}" font-size="22" font-weight="900" fill="#fff">${s.a}${s.unit}</text>
            <text x="${x + COL / 2}" y="${y - 2}" text-anchor="middle" font-family="${FONT}" font-size="15" font-weight="800" letter-spacing="3" fill="#fff" fill-opacity="0.6">${s.label}</text>
            <text x="${x + COL}" y="${y}" text-anchor="end" font-family="${FONT}" font-size="22" font-weight="900" fill="#fff">${s.b}${s.unit}</text>
            <rect x="${x}" y="${y + 10}" width="${cut - 3}" height="7" rx="3.5" fill="${mixWithWhite(c.primary, 0.12)}"/>
            <rect x="${x + cut + 3}" y="${y + 10}" width="${COL - cut - 3}" height="7" rx="3.5" fill="#e5e7eb" fill-opacity="0.8"/>`
    }).join("")}`)

    const layers: Overlay[] = [{ input: back, left: 0, top: 0 }]
    // Los escudos del fondo asoman por los lados (sharp no admite capas que se salgan: se recortan)
    const cut = 140
    for (const [big, atLeft] of [[ourBig, true], [rivalBig, false]] as const) {
        if (!big) continue
        const { width = 0 } = await sharp(big).metadata()
        const input = await sharp(big).extract({ left: atLeft ? cut : 0, top: 0, width: width - cut, height: BIG }).toBuffer()
        layers.push({ input, left: atLeft ? 0 : W - (width - cut), top: 10 })
    }
    layers.push({ input: under, left: 0, top: 0 }, ...left.faces, ...right.faces)
    if (ourCrest) layers.push({ input: ourCrest.data, left: Math.round(CENTER - CREST_X - ourCrest.info.width / 2), top: CREST_TOP })
    if (rivalCrest) layers.push({ input: rivalCrest.data, left: Math.round(CENTER + CREST_X - rivalCrest.info.width / 2), top: CREST_TOP })
    layers.push({ input: over, left: 0, top: 0 })
    return toJpeg(layers)
}
