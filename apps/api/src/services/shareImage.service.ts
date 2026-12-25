import sharp from "sharp"
import { CHEMISTRY_MIN_GAMES, chemistryKind, type ChemistryKind, type IClubMember, type IMatch, type IMatchClub, type IMatchPlayer, type IPlayerStats, type Mate } from "@trueno-proclub-services/shared"

/**
 * Vistas previas de enlaces de fichas, partidos y química (og:image), al estilo de las de la web
 * (apps/web/src/lib/ogImage.ts): banda oscura con luces del color del club, las líneas de medio
 * campo y una franja del color abajo. Los datos del club (nombre, color, escudos) salen del
 * /club.json que publica la web en su build (`WEB_URL`), así no se repiten aquí.
 * Sin fuentes propias: librsvg pinta con las del sistema (en la imagen Docker, FreeSans).
 */

export const OG_WIDTH = 1200
export const OG_HEIGHT = 630

const WEB_URL = (process.env.WEB_URL || (process.env.DEVMODE ? "http://localhost:4321" : "https://city.casemuro.stream")).replace(/\/+$/, "")
export const webUrl = () => WEB_URL

const FONT = "'Segoe UI', 'DejaVu Sans', 'FreeSans', Arial, sans-serif"
const BASE = "#0b0c10"
const MARGIN = 72

export interface ShareClub {
    id: string
    name: string
    primary: string
    logo: string
    logoMono: boolean
    otherClubs: { id: string; name: string; logo: string; logoMono: boolean }[]
}

// ── Datos del club (de la web), con caché ──

const CLUB_TTL = 60 * 60 * 1000
let club: { data: ShareClub; at: number } | null = null

/** El club de la web; si no se puede leer, uno mínimo (las imágenes salen igual, sin escudo) */
export async function getClub(): Promise<ShareClub> {
    if (club && Date.now() - club.at < CLUB_TTL) return club.data
    try {
        const res = await fetch(`${WEB_URL}/club.json`, { signal: AbortSignal.timeout(5000) })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        club = { data: (await res.json()) as ShareClub, at: Date.now() }
    } catch (err) {
        console.error(`[share] No se pudo leer ${WEB_URL}/club.json:`, err)
        if (!club) return { id: "", name: "", primary: "#c80d0d", logo: "", logoMono: false, otherClubs: [] }
    }
    return club!.data
}

// ── Imágenes de fuera (escudos y fotos), con caché ──

const MAX_REMOTE = 300
const remote = new Map<string, Buffer | null>()

/** Descarga una imagen; null si falla (y se recuerda, para no reintentar cada vez) */
async function fetchImage(url: string): Promise<Buffer | null> {
    if (!url) return null
    if (remote.has(url)) return remote.get(url)!
    let data: Buffer | null = null
    try {
        const res = await fetch(url, { signal: AbortSignal.timeout(6000) })
        if (res.ok) data = Buffer.from(await res.arrayBuffer())
    } catch { /* sin imagen */ }
    if (remote.size >= MAX_REMOTE) remote.delete(remote.keys().next().value!)
    remote.set(url, data)
    return data
}

/** Un escudo a `height` px; los de un solo color, en blanco (en su color se pierden sobre lo oscuro) */
async function crest(url: string, mono: boolean, height: number) {
    const file = await fetchImage(url)
    if (!file) return null
    const resized = sharp(file).resize({ height, fit: "inside" }).ensureAlpha()
    if (!mono) return resized.png().toBuffer({ resolveWithObject: true })
    const { data: alpha, info } = await resized.clone().extractChannel("alpha").raw().toBuffer({ resolveWithObject: true })
    return sharp({ create: { width: info.width, height: info.height, channels: 3, background: "#ffffff" } })
        .joinChannel(alpha, { raw: { width: info.width, height: info.height, channels: 1 } })
        .png()
        .toBuffer({ resolveWithObject: true })
}

// ── Utilidades de dibujo ──

type Overlay = Parameters<ReturnType<typeof sharp>["composite"]>[0][number]

export const escapeXml = (text: string) => text.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`)

/** Tamaño para que un texto en negrita quepa en `width` (~0,64 em por carácter, ancho de DejaVu) */
const fitSize = (text: string, width: number, max: number, perChar = 0.64) =>
    Math.round(Math.min(max, width / (Math.max(text.length, 1) * perChar)))

const mixWithWhite = (hex: string, amount: number) => {
    const n = parseInt(hex.replace("#", ""), 16)
    const ch = (shift: number) => Math.round(((n >> shift) & 255) * (1 - amount) + 255 * amount)
    return `rgb(${ch(16)}, ${ch(8)}, ${ch(0)})`
}

const host = () => WEB_URL.replace(/^https?:\/\//, "")

const svg = (body: string) =>
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${OG_WIDTH}" height="${OG_HEIGHT}">${body}</svg>`)

/** Fondo común: base oscura, luces del club, medio campo suave y la franja de abajo */
function background(primary: string, fieldX: number) {
    const W = OG_WIDTH, H = OG_HEIGHT
    return svg(`
        <defs>
            <linearGradient id="base" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stop-color="${primary}" stop-opacity="0.28"/>
                <stop offset="0.55" stop-color="${BASE}" stop-opacity="0"/>
            </linearGradient>
            <radialGradient id="glowA" cx="0.95" cy="0" r="0.75">
                <stop offset="0" stop-color="${primary}" stop-opacity="0.75"/>
                <stop offset="1" stop-color="${primary}" stop-opacity="0"/>
            </radialGradient>
            <radialGradient id="glowB" cx="0.05" cy="1" r="0.6">
                <stop offset="0" stop-color="${primary}" stop-opacity="0.4"/>
                <stop offset="1" stop-color="${primary}" stop-opacity="0"/>
            </radialGradient>
        </defs>
        <rect width="${W}" height="${H}" fill="${BASE}"/>
        <rect width="${W}" height="${H}" fill="url(#base)"/>
        <rect width="${W}" height="${H}" fill="url(#glowA)"/>
        <rect width="${W}" height="${H}" fill="url(#glowB)"/>
        <g fill="none" stroke="#fff" stroke-opacity="0.06" stroke-width="3">
            <line x1="${fieldX}" y1="0" x2="${fieldX}" y2="${H}"/>
            <circle cx="${fieldX}" cy="${H / 2}" r="150"/>
            <rect x="24" y="24" width="${W - 48}" height="${H - 48}" rx="28"/>
        </g>
        <rect x="0" y="${H - 10}" width="${W}" height="10" fill="${primary}"/>`)
}

const FOOTER_Y = OG_HEIGHT - 50
const footer = (path: string) =>
    `<text x="${OG_WIDTH - MARGIN}" y="${FOOTER_Y}" text-anchor="end" font-family="${FONT}" font-size="24" font-weight="700" fill="#fff" fill-opacity="0.55">${escapeXml(`${host()}/${path}`)}</text>`

/** JPEG y no PNG: con la foto, el PNG pasaba de 500 KB y WhatsApp no enseña vistas previas tan pesadas */
const toJpeg = (layers: Overlay[]) =>
    sharp({ create: { width: OG_WIDTH, height: OG_HEIGHT, channels: 3, background: BASE } })
        .composite(layers)
        .jpeg({ quality: 84, mozjpeg: true, chromaSubsampling: "4:4:4" })
        .toBuffer()

/** Números con coma decimal, como en la web */
const num = (n: number, decimals = 0) => n.toLocaleString("es-ES", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })

// ── Ficha ──

const POSITION_LABEL: Record<string, string> = { goalkeeper: "Portero", defender: "Defensa", midfielder: "Centrocampista", forward: "Delantero" }

export interface PlayerSummary {
    name: string
    games: number
    rating: number | null
    goals: number
    assists: number
    mvp: number
    winRate: number | null
    /** posiciones de más a menos partidos, con su parte */
    positions: { label: string; share: number }[]
}

/** Totales de la ficha (oficiales y amistosos juntos, como «Todos» en la web) */
export function summarizePlayer(member: IClubMember, stats: { official: IPlayerStats[]; friendly: IPlayerStats[] }): PlayerSummary {
    const all = [...stats.official, ...stats.friendly]
    const sum = (key: keyof IPlayerStats) => all.reduce((acc, s) => acc + (Number(s[key]) || 0), 0)
    const games = sum("gamesPlayed")
    const byPos = new Map<string, number>()
    for (const s of all) byPos.set(s.position, (byPos.get(s.position) ?? 0) + (s.gamesPlayed || 0))
    const positions = [...byPos.entries()]
        .filter(([, n]) => n > 0)
        .sort((a, b) => b[1] - a[1])
        .map(([pos, n]) => ({ label: POSITION_LABEL[pos] ?? pos, share: games ? n / games : 0 }))
    return {
        name: member.playerName,
        games,
        rating: games ? sum("ratingSum") / games : null,
        goals: sum("goals"),
        assists: sum("assists"),
        mvp: sum("manOfTheMatch"),
        winRate: games ? sum("wins") / games : null,
        positions,
    }
}

export function describePlayer(p: PlayerSummary) {
    const parts = [
        p.positions[0]?.label,
        `${p.games} ${p.games === 1 ? "partido" : "partidos"}`,
        p.rating !== null ? `media ${num(p.rating, 1)}` : null,
        `${p.goals} ${p.goals === 1 ? "gol" : "goles"}`,
        `${p.assists} ${p.assists === 1 ? "asistencia" : "asistencias"}`,
        p.winRate !== null ? `${Math.round(p.winRate * 100)} % de victorias` : null,
    ]
    return parts.filter(Boolean).join(" · ")
}

/** Foto recortada en el busto, con un borde fundido (el derecho, o el izquierdo si va a ese lado) */
async function playerPhoto(url: string | null | undefined, W = 520, side: "left" | "right" = "left") {
    const file = (url && (await fetchImage(url))) || (await fetchImage(`${WEB_URL}/players/placeholder_top_transp.png`))
    if (!file) return null
    const H = OG_HEIGHT - 10
    // Más alta que la caja, desde arriba: se queda la cabeza y los hombros
    const photo = await sharp(file).resize({ width: W, height: Math.round(H * 1.3), fit: "cover", position: "top" }).extract({ left: 0, top: 0, width: W, height: H }).ensureAlpha().png().toBuffer()
    const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
        <defs><linearGradient id="f" ${side === "left" ? 'x1="0" x2="1"' : 'x1="1" x2="0"'} y1="0" y2="0">
            <stop offset="0.6" stop-color="#fff" stop-opacity="1"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
        </linearGradient></defs>
        <rect width="${W}" height="${H}" fill="url(#f)"/></svg>`)
    return sharp(photo).composite([{ input: mask, blend: "dest-in" }]).png().toBuffer()
}

export async function renderPlayerImage(member: IClubMember, p: PlayerSummary): Promise<Buffer> {
    const c = await getClub()
    const accent = mixWithWhite(c.primary, 0.45)
    const [photo, logo] = await Promise.all([playerPhoto(member.imageUrl), crest(c.logo, c.logoMono, 44)])

    const textX = 560
    const width = OG_WIDTH - textX - MARGIN
    const nameSize = fitSize(p.name, width, 92)
    const positions = p.positions.slice(0, 2).map((x) => `${x.label} ${Math.round(x.share * 100)} %`).join("   ·   ")
    const stats = [
        { label: "PARTIDOS", value: num(p.games) },
        { label: "GOLES", value: num(p.goals) },
        { label: "ASIST.", value: num(p.assists) },
        { label: "MVP", value: num(p.mvp) },
        { label: "VICTORIAS", value: p.winRate !== null ? `${Math.round(p.winRate * 100)}%` : "–" },
    ]
    const colW = width / stats.length
    // El club va abajo (sin dominio: no cabrían los dos y ya sale en la vista previa); arriba a la
    // derecha está la media en grande
    const LOGO_TOP = FOOTER_Y - 34
    const kickerX = logo ? textX + logo.info.width + 14 : textX

    const text = svg(`
        ${p.rating !== null ? `
        <text x="${OG_WIDTH - MARGIN + 8}" y="${196}" text-anchor="end" font-family="${FONT}" font-size="180" font-weight="900" letter-spacing="-8" fill="#fff" fill-opacity="0.16">${num(p.rating, 1)}</text>
        <text x="${OG_WIDTH - MARGIN}" y="${234}" text-anchor="end" font-family="${FONT}" font-size="20" font-weight="800" letter-spacing="6" fill="#fff" fill-opacity="0.5">DE MEDIA</text>` : ""}
        <text x="${kickerX}" y="${FOOTER_Y}" font-family="${FONT}" font-size="22" font-weight="800" letter-spacing="4" fill="${accent}">${escapeXml(c.name.toUpperCase())}</text>
        <text x="${textX - 3}" y="${318}" font-family="${FONT}" font-size="${nameSize}" font-weight="900" letter-spacing="-2" fill="#fff">${escapeXml(p.name)}</text>
        <text x="${textX}" y="${366}" font-family="${FONT}" font-size="28" font-weight="600" fill="#fff" fill-opacity="0.75">${escapeXml(positions)}</text>
        <line x1="${textX}" y1="${400}" x2="${OG_WIDTH - MARGIN}" y2="${400}" stroke="#fff" stroke-opacity="0.12" stroke-width="2"/>
        ${stats.map((s, i) => `
            <text x="${textX + colW * i}" y="${464}" font-family="${FONT}" font-size="50" font-weight="900" fill="#fff">${escapeXml(s.value)}</text>
            <text x="${textX + colW * i}" y="${494}" font-family="${FONT}" font-size="16" font-weight="800" letter-spacing="2" fill="#fff" fill-opacity="0.55">${s.label}</text>`).join("")}
        `)

    const layers: Overlay[] = [{ input: background(c.primary, OG_WIDTH - 230), left: 0, top: 0 }]
    if (photo) layers.push({ input: photo, left: 0, top: 0 })
    if (logo) layers.push({ input: logo.data, left: textX, top: LOGO_TOP })
    layers.push({ input: text, left: 0, top: 0 })
    return toJpeg(layers)
}

// ── Partido ──

const TYPE_LABEL: Record<string, string> = { league: "Liga", playoff: "Playoff", friendly: "Amistoso" }
const RESULT: Record<string, { label: string; bg: string; fg: string }> = {
    win: { label: "VICTORIA", bg: "#22c55e", fg: "#052e16" },
    tie: { label: "EMPATE", bg: "#e5e7eb", fg: "#111827" },
    loose: { label: "DERROTA", bg: "#ef4444", fg: "#ffffff" },
}

/** Nuestro club y el rival (igual que matchSides en la web) */
export const matchSides = (m: IMatch): { ours: IMatchClub; rival: IMatchClub } =>
    m.localTeam ? { ours: m.localClub, rival: m.awayClub } : { ours: m.awayClub, rival: m.localClub }

const scorers = (club: IMatchClub) => club.players.filter((p) => p.goals > 0).sort((a, b) => b.goals - a.goals)
const scorerText = (p: IMatchPlayer) => (p.goals > 1 ? `${p.playerName} ×${p.goals}` : p.playerName)

export const matchDate = (m: IMatch) =>
    new Date(m.timestamp * 1000).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Madrid" })

export function describeMatch(m: IMatch) {
    const { ours, rival } = matchSides(m)
    const goals = scorers(ours).map(scorerText).join(", ")
    const mvp = [...ours.players, ...rival.players].find((p) => p.manOfTheMatch)
    return [
        `${TYPE_LABEL[m.matchType] ?? m.matchType}, ${matchDate(m)}`,
        goals ? `Goles: ${goals}` : null,
        mvp ? `MVP: ${mvp.playerName}` : null,
    ].filter(Boolean).join(" · ")
}

export const matchTitle = (m: IMatch) => {
    const { ours, rival } = matchSides(m)
    return `${ours.name} ${ours.matchStats.goals}-${rival.matchStats.goals} ${rival.name}`
}

/** Escudo genérico (de los rivales de fuera no tenemos): un escudo con sus iniciales */
const genericCrest = (cx: number, top: number, name: string) => {
    const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("")
    const w = 150, h = 180, x = cx - w / 2
    return `
        <path d="M${x} ${top + 18} L${cx} ${top} L${x + w} ${top + 18} L${x + w} ${top + 95} C${x + w} ${top + 140} ${cx + 40} ${top + 168} ${cx} ${top + h} C${cx - 40} ${top + 168} ${x} ${top + 140} ${x} ${top + 95} Z"
            fill="#fff" fill-opacity="0.07" stroke="#fff" stroke-opacity="0.35" stroke-width="4"/>
        <text x="${cx}" y="${top + 110}" text-anchor="middle" font-family="${FONT}" font-size="60" font-weight="900" fill="#fff" fill-opacity="0.85">${escapeXml(initials)}</text>`
}

export async function renderMatchImage(m: IMatch): Promise<Buffer> {
    const c = await getClub()
    const accent = mixWithWhite(c.primary, 0.45)
    const { ours, rival } = matchSides(m)
    const derby = c.otherClubs.find((o) => o.name.toLowerCase() === rival.name.trim().toLowerCase())
    const CREST_H = 190, CREST_TOP = 112
    const LEFT = 250, RIGHT = OG_WIDTH - 250, CENTER = OG_WIDTH / 2
    const [ourCrest, rivalCrest] = await Promise.all([
        crest(c.logo, c.logoMono, CREST_H),
        derby ? crest(derby.logo, derby.logoMono, CREST_H) : Promise.resolve(null),
    ])

    const result = m.voided ? { label: "NULO", bg: "#6b7280", fg: "#ffffff" } : RESULT[m.result] ?? RESULT.tie
    const note = m.winnerByPen && ours.penaltiesScore !== undefined && rival.penaltiesScore !== undefined
        ? `${ours.penaltiesScore}-${rival.penaltiesScore} en los penaltis`
        : m.winnerByDnf ? "Por abandono" : ""
    const kicker = [TYPE_LABEL[m.matchType] ?? m.matchType, derby ? "Derbi" : null, matchDate(m)].filter(Boolean).join("  ·  ").toUpperCase()
    const nameLine = (name: string, cx: number) =>
        `<text x="${cx}" y="${CREST_TOP + CREST_H + 58}" text-anchor="middle" font-family="${FONT}" font-size="${fitSize(name, 400, 40)}" font-weight="900" fill="#fff">${escapeXml(name)}</text>`
    const scorerLines = (club: IMatchClub, cx: number) => {
        const list = scorers(club)
        const lines = list.slice(0, 3).map(scorerText)
        if (list.length > 3) lines[2] = `${lines[2]} y ${list.length - 3} más`
        return lines.map((l, i) => `<text x="${cx}" y="${CREST_TOP + CREST_H + 100 + i * 32}" text-anchor="middle" font-family="${FONT}" font-size="24" font-weight="600" fill="#fff" fill-opacity="0.7">${escapeXml(l)}</text>`).join("")
    }
    const score = `${ours.matchStats.goals}-${rival.matchStats.goals}`
    const chipW = result.label.length * 17 + 48

    const text = svg(`
        <text x="${CENTER}" y="${MARGIN + 12}" text-anchor="middle" font-family="${FONT}" font-size="24" font-weight="800" letter-spacing="5" fill="${accent}">${escapeXml(kicker)}</text>
        ${ourCrest ? "" : genericCrest(LEFT, CREST_TOP + 5, ours.name)}
        ${rivalCrest ? "" : genericCrest(RIGHT, CREST_TOP + 5, rival.name)}
        ${nameLine(ours.name, LEFT)}
        ${nameLine(rival.name, RIGHT)}
        ${scorerLines(ours, LEFT)}
        ${scorerLines(rival, RIGHT)}
        <text x="${CENTER}" y="${300}" text-anchor="middle" font-family="${FONT}" font-size="${score.length > 3 ? 150 : 170}" font-weight="900" letter-spacing="-4" fill="#fff">${escapeXml(score)}</text>
        <rect x="${CENTER - chipW / 2}" y="${334}" width="${chipW}" height="46" rx="23" fill="${result.bg}"/>
        <text x="${CENTER}" y="${366}" text-anchor="middle" font-family="${FONT}" font-size="22" font-weight="900" letter-spacing="3" fill="${result.fg}">${result.label}</text>
        ${note ? `<text x="${CENTER}" y="${418}" text-anchor="middle" font-family="${FONT}" font-size="22" font-weight="600" fill="#fff" fill-opacity="0.7">${escapeXml(note)}</text>` : ""}
        ${footer("partido")}`)

    const layers: Overlay[] = [{ input: background(c.primary, CENTER), left: 0, top: 0 }]
    if (ourCrest) layers.push({ input: ourCrest.data, left: Math.round(LEFT - ourCrest.info.width / 2), top: CREST_TOP })
    if (rivalCrest) layers.push({ input: rivalCrest.data, left: Math.round(RIGHT - rivalCrest.info.width / 2), top: CREST_TOP })
    layers.push({ input: text, left: 0, top: 0 })
    return toJpeg(layers)
}

// ── Química ──

export interface ChemistryPair {
    /** de quién es la ficha: los números son suyos, con y sin el otro */
    member: IClubMember
    mate: Mate
    mateImage: string | null
    /** su mejor socio, con quien más le cuesta, o uno cualquiera */
    rank: "best" | "worst" | null
    /** solo oficiales / amistosos, si se ha compartido con ese filtro */
    scope: "all" | "official" | "friendly"
}

const TONE: Record<ChemistryKind, string> = { good: "#22c55e", bad: "#ef4444", even: "#8b93a5" }
const KIND_LABEL: Record<ChemistryKind, string> = { good: "Buena química", bad: "Mala química", even: "Ni fu ni fa" }
const RANK_LABEL = { best: "Su mejor socio", worst: "Con quien más le cuesta" } as const
const SCOPE_LABEL = { all: "", official: "oficiales", friendly: "amistosos" } as const

const HEART = "m11.645 20.91-.007-.003-.022-.012a15.247 15.247 0 0 1-.383-.218 25.18 25.18 0 0 1-4.244-3.17C4.688 15.36 2.25 12.174 2.25 8.25 2.25 5.322 4.714 3 7.688 3A5.5 5.5 0 0 1 12 5.052 5.5 5.5 0 0 1 16.313 3c2.973 0 5.437 2.322 5.437 5.25 0 3.925-2.438 7.111-4.739 9.256a25.175 25.175 0 0 1-4.244 3.17 15.247 15.247 0 0 1-.383.219l-.022.012-.007.004-.003.001a.752.752 0 0 1-.704 0l-.003-.001Z"
const LINK = "M13.19 8.688a4.5 4.5 0 0 1 1.242 7.244l-4.5 4.5a4.5 4.5 0 0 1-6.364-6.364l1.757-1.757m13.35-.622 1.757-1.757a4.5 4.5 0 0 0-6.364-6.364l-4.5 4.5a4.5 4.5 0 0 0 1.242 7.244"

const together = (p: ChemistryPair) =>
    [`${p.mate.games} ${p.mate.games === 1 ? "partido" : "partidos"}`, SCOPE_LABEL[p.scope], "juntos"].filter(Boolean).join(" ")

/** «+18 % que sin Fulano» (como en la pestaña Química) */
const deltaText = ({ mate }: ChemistryPair) => {
    if (mate.winRateWithout === null) return "Siempre han jugado juntos"
    const v = Math.round(mate.winDelta)
    return v === 0 ? `Igual que sin ${mate.playerName}` : `${v > 0 ? "+" : "−"}${Math.abs(v)} % que sin ${mate.playerName}`
}

export const chemistryTitle = (p: ChemistryPair) =>
    `${p.member.playerName} + ${p.mate.playerName}: ${(p.rank ? RANK_LABEL[p.rank] : KIND_LABEL[chemistryKind(p.mate)]).toLowerCase()}`

export function describeChemistry(p: ChemistryPair) {
    const { mate } = p
    return [
        `${Math.round(mate.winRate)} % de victorias en ${together(p)}`,
        mate.winRateWithout !== null ? `${Math.round(mate.winRateWithout)} % sin ${mate.playerName}` : null,
        `nota de ${p.member.playerName}: ${num(mate.rating, 1)}${mate.ratingWithout !== null ? ` (${num(mate.ratingWithout, 1)} sin ${mate.playerName})` : ""}`,
    ].filter(Boolean).join(" · ")
}

/** Los dos bustos a los lados y, en medio, el corazón y el % de victorias juntos (lo que queda si se recorta en cuadrado) */
export async function renderChemistryImage(p: ChemistryPair): Promise<Buffer> {
    const c = await getClub()
    const { mate } = p
    const kind = chemistryKind(mate)
    const tone = TONE[kind], soft = mixWithWhite(tone, 0.35)
    const W = OG_WIDTH, H = OG_HEIGHT, CENTER = W / 2, PHOTO_W = 430
    const [left, right, logo] = await Promise.all([
        playerPhoto(p.member.imageUrl, PHOTO_W, "left"),
        playerPhoto(p.mateImage, PHOTO_W, "right"),
        crest(c.logo, c.logoMono, 38),
    ])

    const kicker = (p.rank ? RANK_LABEL[p.rank] : KIND_LABEL[kind]).toUpperCase()
    const delta = deltaText(p)
    const deltaSize = fitSize(delta, 440, 30, 0.6)
    const few = mate.games < CHEMISTRY_MIN_GAMES
    const nameSize = (name: string) => fitSize(name, 330, 46)
    // El club, abajo en el centro: escudo y nombre
    const clubName = c.name.toUpperCase()
    const clubW = clubName.length * 17 + (logo ? logo.info.width + 12 : 0)
    const clubX = CENTER - clubW / 2

    const shade = svg(`
        <defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0.6" stop-color="${BASE}" stop-opacity="0"/><stop offset="0.95" stop-color="${BASE}" stop-opacity="0.92"/>
        </linearGradient></defs>
        <rect width="${W}" height="${H - 10}" fill="url(#s)"/>`)

    const text = svg(`
        <text x="${CENTER}" y="${76}" text-anchor="middle" font-family="${FONT}" font-size="${fitSize(kicker, 400, 24, 0.86)}" font-weight="800" letter-spacing="4" fill="${soft}">${escapeXml(kicker)}</text>
        <circle cx="${CENTER}" cy="${160}" r="54" fill="${tone}" stroke="${BASE}" stroke-width="8"/>
        <g transform="translate(${CENTER - 32} ${160 - 32 + (kind === "even" ? 0 : 2)}) scale(2.667)">
            ${kind === "even"
        ? `<path d="${LINK}" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
        : `<path d="${HEART}" fill="#fff"/>${kind === "bad" ? `<path d="M12 5.2 10.4 9.4l3 2.4-2.2 3.6 1 2.6" fill="none" stroke="${tone}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>` : ""}`}
        </g>
        <text x="${CENTER}" y="${356}" text-anchor="middle" font-family="${FONT}" font-size="140" font-weight="900" letter-spacing="-5" fill="#fff">${Math.round(mate.winRate)}%</text>
        <text x="${CENTER + 2}" y="${394}" text-anchor="middle" font-family="${FONT}" font-size="20" font-weight="800" letter-spacing="4" fill="#fff" fill-opacity="0.7">VICTORIAS JUNTOS</text>
        <text x="${CENTER}" y="${444}" text-anchor="middle" font-family="${FONT}" font-size="${deltaSize}" font-weight="900" fill="${kind === "even" ? "#fff" : soft}">${escapeXml(delta)}</text>
        <text x="${CENTER}" y="${480}" text-anchor="middle" font-family="${FONT}" font-size="22" font-weight="600" fill="#fff" fill-opacity="0.75">${escapeXml(few ? `Solo ${together(p)}` : together(p))}</text>
        <text x="${MARGIN - 16}" y="${FOOTER_Y}" font-family="${FONT}" font-size="${nameSize(p.member.playerName)}" font-weight="900" letter-spacing="-1" fill="#fff">${escapeXml(p.member.playerName)}</text>
        <text x="${W - MARGIN + 16}" y="${FOOTER_Y}" text-anchor="end" font-family="${FONT}" font-size="${nameSize(mate.playerName)}" font-weight="900" letter-spacing="-1" fill="#fff">${escapeXml(mate.playerName)}</text>
        <text x="${clubX + (logo ? logo.info.width + 12 : 0)}" y="${FOOTER_Y}" font-family="${FONT}" font-size="20" font-weight="800" letter-spacing="3" fill="${mixWithWhite(c.primary, 0.45)}">${escapeXml(clubName)}</text>`)

    // Las luces, del color de la química; la franja de abajo, del club
    const layers: Overlay[] = [{ input: background(tone, CENTER), left: 0, top: 0 }]
    if (left) layers.push({ input: left, left: 0, top: 0 })
    if (right) layers.push({ input: right, left: W - PHOTO_W, top: 0 })
    layers.push({ input: shade, left: 0, top: 0 }, { input: svg(`<rect y="${H - 10}" width="${W}" height="10" fill="${c.primary}"/>`), left: 0, top: 0 })
    if (logo) layers.push({ input: logo.data, left: Math.round(clubX), top: FOOTER_Y - 29 })
    layers.push({ input: text, left: 0, top: 0 })
    return toJpeg(layers)
}
