import { TOTM_SIZE, periodName, totmJoke, totmJokeText, totmName, type IMatchPlayer, type ITotm, type ITotmPick } from "@trueno-proclub-services/shared"
import { BASE, FONT, background, clip, crest, escapeXml, fitSize, getClub, mixWithWhite, num, svg, toJpeg, type Overlay, type ShareClub } from "./shareImage.service.js"
import { pitchLines, team } from "./shareMatch.service.js"

/** Imagen para compartir del TOTM del derbi: el once en el campo, cada uno con su escudo, el marcador del mes y la estrella */

const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
const starOf = (t: ITotm) => t.eleven.find((p) => p.playerId === t.star) ?? null

export const totmTitle = (t: ITotm) => totmName(t.period)
export function describeTotm(t: ITotm): string {
    const star = starOf(t)
    return [
        star && `Estrella: ${star.playerName} (${num(star.stats.rating, 1)})`,
        t.score.length > 1 && `${t.score.map((s) => `${s.name} ${s.wins}`).join(" - ")} en derbis`,
        ...t.jokes.slice(0, 1).map((j) => `${totmJoke(j.key).name}: ${j.playerName}, ${totmJokeText(j)}`),
    ].filter(Boolean).join(" · ")
}

/** Como un jugador de un partido, con lo que lleva en el mes */
const asPlayer = (p: ITotmPick, star: string | null) => ({
    playerId: p.playerId, playerName: p.playerName, position: p.position, rating: p.stats.rating, goals: p.stats.goals, assists: p.stats.assists, redCards: 0, manOfTheMatch: p.playerId === star,
}) as IMatchPlayer

export async function renderTotmImage(t: ITotm): Promise<Buffer> {
    const c = await getClub()
    // El de esta web, a la izquierda
    const same = (name: string) => (x: { name: string }) => x.name.toLowerCase() === name.trim().toLowerCase()
    const clubOf = (name: string): Pick<ShareClub, "logo" | "logoMono"> | undefined => (same(name)(c) ? c : c.otherClubs.find(same(name)))
    const score = [...t.score].sort((a, b) => Number(same(b.name)(c)) - Number(same(a.name)(c)))
    const crestOf = async (name: string, h: number) => { const club = clubOf(name); return club ? crest(club.logo, club.logoMono, h) : null }

    const X0 = 56, X1 = 536, MID = (X0 + X1) / 2, CREST_H = 104, CREST_TOP = 196
    const F = { x: 580, y: 36, w: 584, h: 548 }
    const photos = new Map(t.eleven.flatMap((p): [string, string][] => (p.imageUrl ? [[p.playerId, p.imageUrl]] : [])))
    const [eleven, left, right, ...badges] = await Promise.all([
        team(t.eleven.map((p) => asPlayer(p, t.star)), photos, {
            // Algo más abiertos que en un partido: los cinco del medio, con su escudo, no se pisan
            at: (depth, across) => ({ x: F.x + (0.5 + (across - 0.5) * 1.1) * F.w, y: F.y + 6 + (1 - depth) * (F.h - 18) }),
            size: 76, nameSize: 15, nameWidth: 120, zigzag: 0.075, ring: "#eceff5", fill: mixWithWhite(c.primary, 0.05),
        }),
        crestOf(score[0]?.name ?? "", CREST_H), crestOf(score[1]?.name ?? "", CREST_H),
        ...t.score.map(async (s) => ({ clubId: s.clubId, file: await crestOf(s.name, 24) })),
    ])
    const star = starOf(t)
    const month = capital(periodName(t.period)), sub = "TOTM DEL DERBI"
    const over = svg(`
        ${eleven.over}
        ${eleven.placed.map(({ x, y }) => `<circle cx="${x - 29}" cy="${y - 27}" r="17" fill="${BASE}"/>`).join("")}
        <text x="${X0}" y="84" font-family="${FONT}" font-size="${fitSize(sub, X1 - X0, 24, 0.84)}" font-weight="800" letter-spacing="4" fill="${mixWithWhite(c.primary, 0.45)}">${sub}</text>
        <text x="${X0 - 2}" y="150" font-family="${FONT}" font-size="${fitSize(month, X1 - X0, 58)}" font-weight="900" letter-spacing="-1" fill="#fff">${escapeXml(month)}</text>
        ${score.length > 1 ? `<text x="${MID}" y="${CREST_TOP + 84}" text-anchor="middle" font-family="${FONT}" font-size="${Math.max(...score.map((s) => s.wins)) > 9 ? 84 : 98}" font-weight="900" letter-spacing="-3" fill="#fff">${score.map((s) => s.wins).join("-")}</text>
        <text x="${MID}" y="${CREST_TOP + 128}" text-anchor="middle" font-family="${FONT}" font-size="20" font-weight="700" fill="#fff" fill-opacity="0.72">${t.matches.length} derbis · ${score.map((s) => s.goals).join("-")} en goles</text>` : ""}
        ${star ? `<line x1="${X0}" y1="368" x2="${X1}" y2="368" stroke="#fff" stroke-opacity="0.14" stroke-width="2"/>
        <text x="${X0}" y="418" font-family="${FONT}" font-size="22" font-weight="800" fill="#fbbf24">Estrella del derbi</text>
        <text x="${X0 - 2}" y="474" font-family="${FONT}" font-size="${fitSize(star.playerName, X1 - X0, 50)}" font-weight="900" letter-spacing="-1" fill="#fff">${escapeXml(star.playerName)}</text>
        <text x="${X0}" y="514" font-family="${FONT}" font-size="22" font-weight="700" fill="#fff" fill-opacity="0.8">${num(star.stats.rating, 2)} de media en ${star.stats.games} derbis</text>` : ""}
        ${t.eleven.length && t.eleven.length < TOTM_SIZE ? `<text x="${X0}" y="556" font-family="${FONT}" font-size="18" font-weight="600" fill="#fff" fill-opacity="0.6">${escapeXml(clip("Faltan puestos: nadie ha llegado al mínimo de derbis", X1 - X0, 18, 0.56))}</text>` : ""}`)

    const layers: Overlay[] = [{ input: background(c.primary, null), left: 0, top: 0 }, { input: svg(`${pitchLines(F)}${eleven.under}`), left: 0, top: 0 }, ...eleven.faces]
    for (const [file, x] of [[left, X0 + 62], [right, X1 - 62]] as const) if (file) layers.push({ input: file.data, left: Math.round(x - file.info.width / 2), top: CREST_TOP })
    layers.push({ input: over, left: 0, top: 0 })
    // El escudo con el que más ha jugado: los dos clubes son rojos, así que el color no los distingue
    for (const { p, x, y } of eleven.placed) {
        const clubId = t.eleven.find((e) => e.playerId === p.playerId)?.clubs[0]?.clubId
        const file = badges.find((b) => b.clubId === clubId)?.file
        if (file) layers.push({ input: file.data, left: Math.round(x - 29 - file.info.width / 2), top: Math.round(y - 27 - file.info.height / 2) })
    }
    return toJpeg(layers)
}
