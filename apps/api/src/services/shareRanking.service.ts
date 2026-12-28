import sharp from "sharp"
import {
    LEVEL_RING_PHOTO, SEASON, TITLE_RACES, backgroundSvg, isClosed, levelColor, levelRingSvg, lookOf, periodName, raceGames, raceNumber, raceUnit, raceValue, titlePodium, titleRace,
    type IRankingPlayer, type ITitlePeriod, type PlayerLook, type TitleRaceKey
} from "@trueno-proclub-services/shared"
import {
    BASE, FONT, OG_HEIGHT, OG_WIDTH, background, crest, escapeXml, fitSize, getClub, playerFace, svg, toJpeg, webUrl,
    type Overlay
} from "./shareImage.service.js"

/**
 * Imagen para compartir del ranking de títulos: el podio de uno (`?titulo=pichichi`) o todos a la vez. Los
 * mismos tres que en la web (`titlePodium`), con el aro y el color del nivel de cada uno.
 */
export interface PodiumPerson {
    playerId: string
    name: string
    imageUrl: string | null
    value: number
    games: number
    rank: number
    look: PlayerLook
}
export interface RankingShare {
    period: string
    /** solo uno; null: todos */
    race: TitleRaceKey | null
    podiums: Record<TitleRaceKey, PodiumPerson[]>
}

const RACES = TITLE_RACES.map((r) => r.key)
/** Las de la imagen con todos: caben siete. Las que son solo de la temporada tienen la suya */
const EVERY = RACES.filter((k) => !titleRace(k).seasonOnly)
const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
const when = (period: string) => (period === SEASON.key ? `Temporada ${SEASON.name}` : capital(periodName(period)))

/** Los podios con el nombre, la foto y el aspecto de ahora (del ranking del club) */
export function toRankingShare(data: ITitlePeriod, race: TitleRaceKey | null, players: readonly IRankingPlayer[]): RankingShare {
    const byId = new Map(players.map((p) => [p.playerId, p]))
    const podium = (key: TitleRaceKey): PodiumPerson[] => titlePodium(data.races[key] ?? { holder: null, table: [] }, data.period, key).map((r) => {
        const p = byId.get(r.playerId)
        return {
            playerId: r.playerId, name: p?.playerName ?? r.playerName, imageUrl: p?.imageUrl ?? null, value: r.value, games: r.gamesPlayed, rank: r.rank!,
            look: lookOf(p?.total ?? 0, p?.style)!,
        }
    })
    return { period: data.period, race, podiums: Object.fromEntries(RACES.map((k) => [k, (race ? race === k : EVERY.includes(k)) ? podium(k) : []])) as RankingShare["podiums"] }
}

export const rankingTitle = ({ period, race }: RankingShare) => `${race ? titleRace(race).name : "Ranking"} · ${when(period)}`
export function describeRanking({ period, race, podiums }: RankingShare): string {
    if (race) return podiums[race].map((p) => `${p.rank}.º ${p.name}, ${raceValue(race, p.value)}`).join(" · ") || `${titleRace(race).what}: aún no es de nadie`
    const led = EVERY.filter((k) => podiums[k].length).map((k) => `${titleRace(k).name}: ${podiums[k][0]!.name} (${raceValue(k, podiums[k][0]!.value)})`)
    return led.join(" · ") || `${EVERY.map((k) => titleRace(k).name).join(", ")}: ${isClosed(period) ? "sin dueño" : "aún sin dueño"}`
}

/** Cara redonda con su fondo (o el degradado del club) dentro del aro de su nivel, como LevelAvatar en la web */
async function avatar(p: PodiumPerson, size: number, primary: string): Promise<Buffer> {
    const inner = Math.round(size * LEVEL_RING_PHOTO), at = Math.round((size - inner) / 2)
    const face = (await playerFace(p.imageUrl, inner)) ?? (await playerFace(`${webUrl()}/players/placeholder_top_transp.png`, inner))
    const back = p.look.background
        ? await sharp(Buffer.from(backgroundSvg(p.look.background, "face"))).resize(inner, inner, { fit: "cover" }).png().toBuffer()
        : Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${inner}" height="${inner}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${primary}"/><stop offset="1" stop-color="${BASE}"/></linearGradient></defs><rect width="${inner}" height="${inner}" fill="url(#g)"/></svg>`)
    const circle = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${inner}" height="${inner}"><circle cx="${inner / 2}" cy="${inner / 2}" r="${inner / 2}" fill="#fff"/></svg>`)
    const disc = await sharp(back).ensureAlpha().composite([...(face ? [{ input: face }] : []), { input: circle, blend: "dest-in" as const }]).png().toBuffer()
    const ring = await sharp(Buffer.from(levelRingSvg(p.look.frame)), { density: 200 }).resize(size, size).png().toBuffer()
    return sharp({ create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
        .composite([{ input: disc, left: at, top: at }, { input: ring, left: 0, top: 0 }]).png().toBuffer()
}

interface PodiumBox {
    /** centro del podio y su suelo */
    cx: number
    floor: number
    /** ancho de cada escalón y hueco entre ellos */
    step: number
    gap: number
    /** del primero, el segundo y el tercero */
    heights: [number, number, number]
    faces: [number, number, number]
    /** 0: sin nombres */
    name: number
    value: number
    /** con las palabras («17 goles») bajo el número */
    race: TitleRaceKey
    units?: boolean
}
/** El primero en el centro, el segundo a su izquierda y el tercero a su derecha */
const PLACE = [0, -1, 1]
async function podiumLayers(people: PodiumPerson[], box: PodiumBox, primary: string): Promise<{ faces: Overlay[]; body: string }> {
    const { cx, floor, step, gap, heights, faces, name, value, race, units } = box
    const drawn = await Promise.all(people.map(async (p, i) => {
        const x = cx + PLACE[i]! * (step + gap), top = floor - heights[i]!, face = faces[i]!
        const tone = levelColor(p.look.frame).base
        const text = raceNumber(race, p.value)
        const size = fitSize(text, step - 10, i ? value * 0.82 : value, 0.6)
        const mid = top + heights[i]! / 2
        const unit = units ? raceUnit(race, p.value) : ""
        const nameSize = fitSize(p.name, step, name, 0.62)
        const nameY = top - name * 0.55
        return {
            face: { input: await avatar(p, face, primary), left: Math.round(x - face / 2), top: Math.round(top - (name ? name * 1.55 : 6) - face) },
            body: `
                <linearGradient id="s${cx}-${floor}-${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${tone}" stop-opacity="0.55"/><stop offset="1" stop-color="${tone}" stop-opacity="0.12"/></linearGradient>
                <rect x="${x - step / 2}" y="${top}" width="${step}" height="${heights[i]}" fill="url(#s${cx}-${floor}-${i})"/>
                <rect x="${x - step / 2}" y="${top}" width="${step}" height="${units ? 6 : 4}" fill="${tone}"/>
                ${name ? `<text x="${x}" y="${nameY}" text-anchor="middle" font-family="${FONT}" font-size="${nameSize}" font-weight="900" fill="#fff">${escapeXml(p.name)}</text>` : ""}
                <text x="${x}" y="${mid + size * (unit ? 0.2 : 0.38)}" text-anchor="middle" font-family="${FONT}" font-size="${size}" font-weight="900" letter-spacing="-1" fill="#fff">${text}</text>
                ${unit ? `<text x="${x}" y="${mid + size * 0.2 + 30}" text-anchor="middle" font-family="${FONT}" font-size="${fitSize(unit, step - 16, 22, 0.6)}" font-weight="700" fill="#fff" fill-opacity="0.8">${unit}</text>` : ""}`,
        }
    }))
    return { faces: drawn.map((d) => d.face), body: drawn.map((d) => d.body).join("") }
}

export async function renderRankingImage(share: RankingShare): Promise<Buffer> {
    const c = await getClub()
    const { race, podiums, period } = share
    const logo = await crest(c.logo, c.logoMono, race ? 60 : 92)
    const nobody = isClosed(period) ? "Se quedó sin dueño" : "Aún no es de nadie"
    const layers: Overlay[] = [{ input: background(c.primary, race ? OG_WIDTH - 390 : null), left: 0, top: 0 }]

    if (race) {
        const info = titleRace(race), X = 64, CX = 822, WIDTH = 380
        const people = podiums[race]
        const { faces, body } = await podiumLayers(people, { cx: CX, floor: OG_HEIGHT - 10, step: 216, gap: 10, heights: [200, 152, 118], faces: [250, 192, 176], name: 32, value: 76, race, units: true }, c.primary)
        const first = people[0]
        layers.push({ input: svg(`
            <text x="${X + (logo ? logo.info.width + 16 : 0)}" y="106" font-family="${FONT}" font-size="22" font-weight="800" letter-spacing="4" fill="#fff" fill-opacity="0.75">${escapeXml(c.name.toUpperCase())}</text>
            <text x="${X - 3}" y="262" font-family="${FONT}" font-size="${fitSize(info.name, WIDTH, 92, 0.6)}" font-weight="900" letter-spacing="-2" fill="#fff">${info.name}</text>
            <text x="${X}" y="310" font-family="${FONT}" font-size="30" font-weight="700" fill="#fff" fill-opacity="0.85">${escapeXml(when(period))}</text>
            ${first ? `
            <text x="${X}" y="500" font-family="${FONT}" font-size="${fitSize(first.name, WIDTH - 20, 44, 0.62)}" font-weight="900" fill="#fff">${escapeXml(first.name)}</text>
            <text x="${X}" y="540" font-family="${FONT}" font-size="25" font-weight="600" fill="#fff" fill-opacity="0.8">${isClosed(period) ? "Se lo llevó en" : "Lo lleva, con"} ${raceGames(race, first.games)}</text>`
        : `<text x="${CX}" y="340" text-anchor="middle" font-family="${FONT}" font-size="40" font-weight="800" fill="#fff" fill-opacity="0.7">${nobody}</text>`}
            ${body}`), left: 0, top: 0 }, ...faces)
        if (logo) layers.push({ input: logo.data, left: X, top: 98 - Math.round(logo.info.height / 2) })
        return toJpeg(layers)
    }

    // Ocho casillas, de cuatro en cuatro: la primera es el título y las otras siete, los podios. En tan poco sitio solo
    // cabe el nombre de quien lo lleva
    const CELL_W = 270, CELL_H = 276, GAP = 16, X0 = 36, Y0 = 24
    const at = (i: number) => ({ x: X0 + (i % 4) * (CELL_W + GAP), y: Y0 + Math.floor(i / 4) * (CELL_H + GAP) })
    const cells = await Promise.all(EVERY.map(async (key, i) => {
        const { x, y } = at(i + 1)
        const people = podiums[key], first = people[0]
        const { faces, body } = await podiumLayers(people, { cx: x + CELL_W / 2, floor: y + CELL_H, step: 82, gap: 4, heights: [62, 48, 38], faces: [120, 86, 82], name: 0, value: 34, race: key }, c.primary)
        return {
            faces, body: `
                <rect x="${x}" y="${y}" width="${CELL_W}" height="${CELL_H}" rx="18" fill="#fff" fill-opacity="0.06"/>
                <text x="${x + 18}" y="${y + 36}" font-family="${FONT}" font-size="26" font-weight="900" fill="#fff">${titleRace(key).name}</text>
                ${first ? `<text x="${x + 18}" y="${y + 64}" font-family="${FONT}" font-size="${fitSize(first.name, CELL_W - 36, 21, 0.6)}" font-weight="700" fill="#fff" fill-opacity="0.85">${escapeXml(first.name)}</text>${body}`
        : `<text x="${x + CELL_W / 2}" y="${y + CELL_H / 2 + 22}" text-anchor="middle" font-family="${FONT}" font-size="21" font-weight="700" fill="#fff" fill-opacity="0.65">${nobody}</text>`}`,
        }
    }))
    const { x, y } = at(0)
    const logoH = logo?.info.height ?? 0
    layers.push({ input: svg(`
        <text x="${x + 4}" y="${y + logoH + 66}" font-family="${FONT}" font-size="58" font-weight="900" letter-spacing="-2" fill="#fff">Ranking</text>
        <text x="${x + 6}" y="${y + logoH + 106}" font-family="${FONT}" font-size="${fitSize(when(period), CELL_W - 16, 27, 0.58)}" font-weight="700" fill="#fff" fill-opacity="0.85">${escapeXml(when(period))}</text>
        <text x="${x + 6}" y="${y + logoH + 142}" font-family="${FONT}" font-size="${fitSize(c.name, CELL_W - 16, 21, 0.7)}" font-weight="800" fill="#fff" fill-opacity="0.7">${escapeXml(c.name)}</text>
        ${cells.map((cell) => cell.body).join("")}`), left: 0, top: 0 }, ...cells.flatMap((cell) => cell.faces))
    if (logo) layers.push({ input: logo.data, left: x + 6, top: y + 6 })
    return toJpeg(layers)
}
