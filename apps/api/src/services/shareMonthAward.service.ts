import { MONTH_AWARD, levelColor, periodName, type IMonthWinner } from "@trueno-proclub-services/shared"
import { FONT, FOOTER_Y, MARGIN, OG_HEIGHT, OG_WIDTH, background, crest, escapeXml, fitSize, getClub, num, playerCard, svg, toJpeg, type Overlay } from "./shareImage.service.js"

/** Imagen para compartir del jugador del mes: su carta, con el marco de ese premio, y lo que hizo en el mes */

const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

export const monthAwardTitle = (w: IMonthWinner) => `${w.playerName}, ${MONTH_AWARD.name} · ${capital(periodName(w.period))}`
export const describeMonthAward = (w: IMonthWinner) =>
    `Elegido por la comunidad con ${w.votes} de ${count(w.voters, "voto", "votos")}: ${[count(w.games, "partido", "partidos"), count(w.goals, "gol", "goles"), count(w.assists, "asistencia", "asistencias"), `${num(w.rating, 2)} de media`].join(" · ")}`

const CARD_W = 384, CARD_H = 512

export async function renderMonthAwardImage(w: IMonthWinner): Promise<Buffer> {
    const c = await getClub()
    const [player, logo] = await Promise.all([playerCard(w.imageUrl, { frame: "monthPlayer", background: w.look.background }, c.primary, CARD_W), crest(c.logo, c.logoMono, 44)])
    const X = 556, WIDTH = OG_WIDTH - X - MARGIN, { light } = levelColor("monthPlayer")
    const stats = [["PARTIDOS", num(w.games)], ["GOLES", num(w.goals)], ["ASIST.", num(w.assists)], ["MVP", num(w.motm)], ["MEDIA", num(w.rating, 2)]] as const
    const col = WIDTH / stats.length, size = Math.min(...stats.map(([, value]) => fitSize(value, col - 12, 50)))
    const text = svg(`
        <text x="${X}" y="124" font-family="${FONT}" font-size="30" font-weight="900" letter-spacing="5" fill="#8fb8ff">${MONTH_AWARD.name.toUpperCase()}</text>
        <text x="${X}" y="170" font-family="${FONT}" font-size="34" font-weight="700" fill="#fff" fill-opacity="0.85">${escapeXml(capital(periodName(w.period)))}</text>
        <text x="${X - 3}" y="288" font-family="${FONT}" font-size="${fitSize(w.playerName, WIDTH, 92)}" font-weight="900" letter-spacing="-2" fill="#fff">${escapeXml(w.playerName)}</text>
        <text x="${X}" y="336" font-family="${FONT}" font-size="28" font-weight="700" fill="${light}">${w.votes} de ${count(w.voters, "voto", "votos")}</text>
        <line x1="${X}" y1="376" x2="${OG_WIDTH - MARGIN}" y2="376" stroke="#fff" stroke-opacity="0.14" stroke-width="2"/>
        ${stats.map(([label, value], i) => `
            <text x="${X + col * i}" y="442" font-family="${FONT}" font-size="${size}" font-weight="900" fill="#fff">${value}</text>
            <text x="${X + col * i}" y="472" font-family="${FONT}" font-size="16" font-weight="800" letter-spacing="2" fill="#fff" fill-opacity="0.65">${label}</text>`).join("")}
        <text x="${logo ? X + logo.info.width + 14 : X}" y="${FOOTER_Y}" font-family="${FONT}" font-size="22" font-weight="800" letter-spacing="4" fill="#fff" fill-opacity="0.75">${escapeXml(c.name.toUpperCase())}</text>`)
    const layers: Overlay[] = [{ input: background(c.primary, OG_WIDTH - 230), left: 0, top: 0 }, { input: player, left: 100, top: Math.round((OG_HEIGHT - CARD_H) / 2) }, { input: text, left: 0, top: 0 }]
    if (logo) layers.push({ input: logo.data, left: X, top: FOOTER_Y - 34 })
    return toJpeg(layers)
}
