import {
    ACHIEVEMENT_HIDDEN_ICON, ACHIEVEMENT_RARITY_LABELS, achievementIcon, achievementOwnershipLabel, achievementRatio, achievementRemainingLabel, casePoints,
    type AchievementRarity, type IAchievementDefinitionWithStats, type IAchievementProgressValue, type IClubMember
} from "@trueno-proclub-services/shared"
import {
    BASE, FONT, FOOTER_Y, OG_HEIGHT, OG_WIDTH, clip, crest, escapeXml, fitSize, getClub, levelTag, mixWithWhite, num, playerPhoto, svg, toJpeg,
    type Overlay, type Standing
} from "./shareImage.service.js"

/**
 * Imagen para compartir de un logro de un jugador: la medalla de la web (el color de su rareza, el aro y
 * el icono) junto a su busto. Conseguido, con brillo; si no, apagada y con el aro hasta donde va.
 * Los ocultos no se destripan nunca: quien abre el enlace puede no tenerlo.
 */

export interface PlayerAchievement {
    member: IClubMember
    def: IAchievementDefinitionWithStats
    unlocked: boolean
    /** la última vez, en los que se repiten */
    unlockedAt?: Date | string
    /** hasta dónde va en los que se repiten (250 goles) */
    reached?: number
    progress?: IAchievementProgressValue
    /** su nivel y su título */
    standing?: Standing
}

/** Color de cada rareza, el mismo que en la medalla de la web (AchievementDetail.vue) */
const TONE: Record<AchievementRarity, string> = { common: "#94a3b8", rare: "#0ea5e9", epic: "#8b5cf6", legendary: "#f59e0b" }

const achievementName = ({ def, reached }: PlayerAchievement) => (def.hidden ? "Logro oculto" : reached ? `${def.name}: ${num(reached)}` : def.name)
const date = (d: Date | string) => new Date(d).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Madrid" })
const owners = ({ def }: PlayerAchievement) =>
    achievementOwnershipLabel(def.unlockedCount, def.unlockedPercent, def.type === "account" ? { one: "cuenta", many: "cuentas" } : { one: "jugador", many: "jugadores" })
/** «Le faltan 7 victorias»; de los ocultos no se dice nada */
const remaining = ({ def, progress, unlocked }: PlayerAchievement) =>
    !def.hidden && progress && (!unlocked || def.mode === "infinite") ? achievementRemainingLabel(def, progress) : ""
const description = ({ def }: PlayerAchievement) => (def.hidden ? "Es secreto: hay que conseguirlo para saber qué es." : def.description ?? "")

export const achievementTitle = (a: PlayerAchievement) =>
    `${a.member.playerName} ${a.unlocked ? "ha conseguido" : "va a por"} ${a.def.hidden ? "un logro oculto" : `«${achievementName(a)}»`}`

export const describeAchievement = (a: PlayerAchievement) => [
    description(a).replace(/\.$/, ""),
    `${ACHIEVEMENT_RARITY_LABELS[a.def.rarity]}, ${casePoints(a.def.points)}`,
    a.unlocked && a.unlockedAt ? `Conseguido el ${date(a.unlockedAt)}` : remaining(a),
    owners(a),
].filter(Boolean).join(" · ")

/** Texto en líneas de `width` px como mucho; si no cabe en `max`, la última se corta */
const wrap = (text: string, width: number, size: number, max: number) => {
    const chars = Math.floor(width / (size * 0.54))
    const lines: string[] = [""]
    for (const word of text.split(/\s+/)) {
        const last = lines[lines.length - 1]!
        if (last && last.length + word.length + 1 > chars) lines.push(word)
        else lines[lines.length - 1] = last ? `${last} ${word}` : word
    }
    return lines.length <= max ? lines : [...lines.slice(0, max - 1), clip(lines.slice(max - 1).join(" "), width, size, 0.54)]
}

/** Motas de luz de los épicos y legendarios: posición (respecto al centro de la medalla) y radio */
const MOTES = [[-158, -52, 4], [-146, 70, 6], [-96, -140, 5], [112, -136, 4], [172, -96, 6], [240, -128, 4], [150, 112, 5], [-112, 122, 3]]

export async function renderAchievementImage(a: PlayerAchievement): Promise<Buffer> {
    const c = await getClub()
    const { def, unlocked } = a
    const W = OG_WIDTH, H = OG_HEIGHT, X = 72, PHOTO_W = 500
    const tone = TONE[def.rarity], soft = mixWithWhite(tone, 0.4)
    const [photo, logo, tag] = await Promise.all([
        playerPhoto(a.member.imageUrl, PHOTO_W, "right"),
        crest(c.logo, c.logoMono, 38),
        levelTag(a.standing, W - 48, FOOTER_Y - 100, { size: 46, width: PHOTO_W - 90, anchor: "end", plate: true }),
    ])

    // Medalla: cara de 172 px y aro alrededor. El aro es el progreso, como en la web
    const CX = X + 116, CY = 178, RING = 110, FACE = 92, ICON = 100
    const ratio = !def.hidden && a.progress ? achievementRatio(def, a.progress) : unlocked ? 1 : 0
    const circle = 2 * Math.PI * RING
    const pair = def.hidden ? ACHIEVEMENT_HIDDEN_ICON : achievementIcon(def)
    const special = unlocked && (def.rarity === "epic" || def.rarity === "legendary")

    // A la derecha de la medalla, rareza y puntos; debajo, nombre, descripción y de quién es
    const RIGHT = CX + RING + 44, WIDTH = W - PHOTO_W + 40 - X
    const name = achievementName(a)
    const nameSize = fitSize(name, WIDTH, 70, 0.6)
    const nameLines = nameSize < 46 ? wrap(name, WIDTH, 46, 2) : [name]
    const nameFont = nameSize < 46 ? 46 : nameSize
    const NAME_Y = nameLines.length > 1 ? 350 : 368
    const descY = NAME_Y + (nameLines.length - 1) * 50 + 44
    const desc = wrap(description(a), WIDTH, 27, 2)
    const statusY = descY + desc.length * 35 + 20
    const status = unlocked ? (a.unlockedAt ? `Conseguido el ${date(a.unlockedAt)}` : "Conseguido") : remaining(a) || "Todavía no lo tiene"
    const rarity = ACHIEVEMENT_RARITY_LABELS[def.rarity].toUpperCase()
    const clubX = X + (logo ? logo.info.width + 14 : 0)

    const under = svg(`
        <defs>
            <radialGradient id="g" gradientUnits="userSpaceOnUse" cx="${CX}" cy="${CY}" r="620"><stop offset="0" stop-color="${tone}" stop-opacity="${unlocked ? 0.62 : 0.22}"/><stop offset="1" stop-color="${tone}" stop-opacity="0"/></radialGradient>
            <radialGradient id="p" cx="1" cy="0.2" r="0.6"><stop offset="0" stop-color="${tone}" stop-opacity="${unlocked ? 0.7 : 0.3}"/><stop offset="1" stop-color="${tone}" stop-opacity="0"/></radialGradient>
        </defs>
        <rect width="${W}" height="${H}" fill="${BASE}"/><rect width="${W}" height="${H}" fill="url(#g)"/><rect width="${W}" height="${H}" fill="url(#p)"/>`)
    const over = svg(`
        <defs>
            <linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0.6" stop-color="${BASE}" stop-opacity="0"/><stop offset="0.92" stop-color="${BASE}" stop-opacity="0.9"/></linearGradient>
            <linearGradient id="face" x1="0.15" y1="0" x2="0.85" y2="1"><stop offset="0" stop-color="${mixWithWhite(tone, 0.35)}"/><stop offset="0.55" stop-color="${tone}"/><stop offset="1" stop-color="${tone}" stop-opacity="0.75"/></linearGradient>
            <clipPath id="disc"><circle cx="${CX}" cy="${CY}" r="${FACE}"/></clipPath>
            <filter id="blur" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="26"/></filter>
        </defs>
        <rect x="${W - PHOTO_W}" width="${PHOTO_W}" height="${H}" fill="url(#s)"/>
        <rect y="${H - 10}" width="${W}" height="10" fill="${tone}"/>

        ${unlocked ? `<circle cx="${CX}" cy="${CY}" r="${RING}" fill="${tone}" fill-opacity="0.75" filter="url(#blur)"/>` : ""}
        ${special ? MOTES.map(([x, y, r]) => `<circle cx="${CX + x!}" cy="${CY + y!}" r="${r}" fill="${soft}" fill-opacity="0.85"/>`).join("") : ""}
        <circle cx="${CX}" cy="${CY}" r="${FACE}" fill="${BASE}"/>
        <circle cx="${CX}" cy="${CY}" r="${FACE}" fill="${unlocked ? "url(#face)" : "#23262e"}"/>
        ${unlocked ? `<path d="M${CX - 20} ${CY - FACE - 10} h44 l-70 ${FACE * 2 + 20} h-44 Z" fill="#fff" fill-opacity="0.16" clip-path="url(#disc)"/>` : ""}
        <circle cx="${CX}" cy="${CY}" r="${RING}" fill="none" stroke="#fff" stroke-opacity="0.16" stroke-width="11"/>
        ${ratio > 0 ? `<circle cx="${CX}" cy="${CY}" r="${RING}" fill="none" stroke="${unlocked ? soft : tone}" stroke-width="11" stroke-linecap="round" stroke-dasharray="${circle * ratio} ${circle}" transform="rotate(-90 ${CX} ${CY})"/>` : ""}
        <g transform="translate(${CX - ICON / 2} ${CY - ICON / 2}) scale(${ICON / 24})" ${unlocked ? 'fill="#fff"' : 'fill="none" stroke="#c3c8d2" stroke-width="1.5"'}>${unlocked ? pair.solid : pair.outline}</g>
        ${!unlocked && ratio > 0 ? `<rect x="${CX - 48}" y="${CY + RING - 18}" width="96" height="38" rx="19" fill="${BASE}" stroke="#fff" stroke-opacity="0.25" stroke-width="2"/>
        <text x="${CX}" y="${CY + RING + 9}" text-anchor="middle" font-family="${FONT}" font-size="22" font-weight="900" fill="#fff">${Math.round(ratio * 100)} %</text>` : ""}

        <text x="${RIGHT}" y="${CY - 32}" font-family="${FONT}" font-size="20" font-weight="800" letter-spacing="5" fill="#fff" fill-opacity="0.7">${unlocked ? "LOGRO CONSEGUIDO" : "LOGRO PENDIENTE"}</text>
        <text x="${RIGHT - 2}" y="${CY + 22}" font-family="${FONT}" font-size="${fitSize(rarity, W - PHOTO_W - RIGHT + 60, 50, 0.78)}" font-weight="900" letter-spacing="1" fill="${soft}">${rarity}</text>
        <text x="${RIGHT}" y="${CY + 60}" font-family="${FONT}" font-size="25" font-weight="800" fill="#fff" fill-opacity="0.85">${casePoints(def.points)}</text>

        ${nameLines.map((l, i) => `<text x="${X - 2}" y="${NAME_Y + i * 50}" font-family="${FONT}" font-size="${nameFont}" font-weight="900" letter-spacing="-1" fill="#fff">${escapeXml(l)}</text>`).join("")}
        ${desc.map((l, i) => `<text x="${X}" y="${descY + i * 35}" font-family="${FONT}" font-size="27" font-weight="600" fill="#fff" fill-opacity="0.8">${escapeXml(l)}</text>`).join("")}
        <text x="${X}" y="${statusY}" font-family="${FONT}" font-size="22" font-weight="800" fill="${soft}">${escapeXml(status)}</text>
        <text x="${X}" y="${statusY + 31}" font-family="${FONT}" font-size="21" font-weight="600" fill="#fff" fill-opacity="0.65">${escapeXml(owners(a))}</text>

        ${tag.text}
        <text x="${clubX}" y="${FOOTER_Y + 4}" font-family="${FONT}" font-size="20" font-weight="800" letter-spacing="4" fill="#fff" fill-opacity="0.75">${escapeXml(c.name.toUpperCase())}</text>
        <text x="${W - 48}" y="${FOOTER_Y + 4}" text-anchor="end" font-family="${FONT}" font-size="${fitSize(a.member.playerName, PHOTO_W - 90, 50)}" font-weight="900" letter-spacing="-1" fill="#fff">${escapeXml(a.member.playerName)}</text>`)

    const layers: Overlay[] = [{ input: under, left: 0, top: 0 }]
    if (photo) layers.push({ input: photo, left: W - PHOTO_W, top: 0 })
    layers.push({ input: over, left: 0, top: 0 }, ...tag.layers)
    if (logo) layers.push({ input: logo.data, left: X, top: FOOTER_Y - 25 })
    return toJpeg(layers)
}
