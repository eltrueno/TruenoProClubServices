import { createHash } from "node:crypto"
import { Router, type Request, type Response, type NextFunction } from "express"
import { ACCOUNT_ACHIEVEMENT_DEFINITIONS, MONTH_AWARD, SEASON, achievementPath, chemistry, emptyTitlePeriod, isMonth, isTotmPeriod, maskHidden, monthAwardPath, monthOf, raceBySlug, titleRace, titleRankingPath, toChemistryMatches, totmPath, type IAchievementProgressValue, type IMatch, type IPlayerStats } from "@trueno-proclub-services/shared"
import { hiddenPlayerIds } from "@trueno-proclub-services/shared/models"
import { publicBase } from "../services/publicBase.js"
import { getRanking } from "../services/ranking.service.js"
import * as ClubMemberService from "../services/clubMember.service.js"
import * as PlayerStatsService from "../services/playerStats.service.js"
import { getById as getMatchById, getForChemistry } from "../services/match.service.js"
import * as AchievementsService from "../services/achievements.service.js"
import * as AccountAchievementsService from "../services/accountAchievements.service.js"
import * as Share from "../services/shareImage.service.js"
import * as ShareMatch from "../services/shareMatch.service.js"
import * as ShareCompare from "../services/shareCompare.service.js"
import * as ShareAchievement from "../services/shareAchievement.service.js"
import * as ShareRanking from "../services/shareRanking.service.js"
import * as ShareMonthAward from "../services/shareMonthAward.service.js"
import * as ShareTotm from "../services/shareTotm.service.js"
import { getMonthAward } from "../services/monthAward.service.js"
import { getTotm, getTotms } from "../services/totm.service.js"
import { getClubPeriod } from "../services/titles.service.js"

/**
 * Enlaces para compartir fichas y partidos con vista previa. La web es estática y los bots de las
 * vistas previas (WhatsApp, Discord, Twitter…) no ejecutan JS, así que una ficha compartida
 * enseñaba la imagen general del club. Estos enlaces viven en el api:
 *   /share/jugador/:playerId y /share/partido/:matchId → HTML mínimo con las etiquetas og/twitter
 *     (título, descripción e imagen propios) que manda a la persona a la página de la web;
 *   /share/quimica/:playerId[/:mateId] → lo mismo para la química de un jugador con otro (sin el otro,
 *     con su mejor socio);
 *   /share/comparar/:playerId/:otherId → uno contra otro (la pestaña Comparador);
 *   /share/logro/:playerId/:achievementId → un logro en la ficha de un jugador;
 *   /share/ranking[/:periodo[/:titulo]] → el ranking de títulos del club, entero o uno solo (o, con
 *     jugador-del-mes, el ganador de ese mes);
 *   /share/totm[/:mes] → el TOTM del derbi de ese mes o, sin mes, el último. El que se está jugando no tiene: va a la web;
 *   /og/… con la misma ruta y .jpg → la imagen de cada una (ver shareImage.service; .png sigue valiendo
 *     para enlaces viejos, pero es JPEG).
 * `?url=`: la URL de la web con la que se compartió (la manda el Worker de apps/share-preview cuando el
 * bot pide la página normal): va como og:url y canónica, si es de WEB_URL.
 * Las imágenes se guardan en memoria por versión de los datos (partidos jugados del jugador,
 * última edición del partido), así que solo se vuelven a dibujar si algo cambia.
 */

const router = Router()

// ── Caché de imágenes ──

const MAX_CACHED = 200
const cache = new Map<string, Buffer>()
const remember = (key: string, png: Buffer) => {
    if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value!)
    cache.set(key, png)
    return png
}
/** Las que se están dibujando: si varios bots piden la misma a la vez, se dibuja una sola vez */
const drawing = new Map<string, Promise<Buffer>>()
const cachedImage = (key: string, draw: () => Promise<Buffer>): Promise<Buffer> => {
    const ready = cache.get(key)
    if (ready) return Promise.resolve(ready)
    let pending = drawing.get(key)
    if (!pending) {
        pending = draw().then((png) => remember(key, png)).finally(() => drawing.delete(key))
        drawing.set(key, pending)
    }
    return pending
}

// ── Utilidades ──

/** Versión corta de unos datos, para `?v=` y la caché: si cambia algo de lo que se dibuja, cambia ella */
const versionOf = (...parts: unknown[]) => createHash("sha1").update(JSON.stringify(parts)).digest("hex").slice(0, 10)
/** Súbelo al cambiar el dibujo de la ficha: las apps guardan la imagen por su dirección */
const PLAYER_DESIGN = 2
const withoutExtension = (file: string) => file.replace(/\.(png|jpe?g)$/, "")

const escapeHtml = (text: string) => text.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`)

/** Página para compartir: etiquetas para el bot y, para la persona, salto a la web */
function sharePage(opts: { title: string; description: string; image: string; imageAlt: string; url: string; target: string; siteName: string; color: string }) {
    const { title, description, image, imageAlt, url, target, siteName, color } = opts
    const web = Share.webUrl()
    const t = escapeHtml(title), d = escapeHtml(description), tg = escapeHtml(target)
    return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${t}</title>
<link rel="canonical" href="${escapeHtml(url)}">
<meta name="theme-color" content="${escapeHtml(color)}">
<link rel="icon" type="image/png" href="${escapeHtml(web)}/favicon.png">
<link rel="apple-touch-icon" href="${escapeHtml(web)}/apple-touch-icon.png">
<meta name="description" content="${d}">
<meta name="robots" content="noindex">
<meta property="og:type" content="website">
<meta property="og:locale" content="es_ES">
<meta property="og:site_name" content="${escapeHtml(siteName)}">
<meta property="og:title" content="${t}">
<meta property="og:description" content="${d}">
<meta property="og:url" content="${escapeHtml(url)}">
<meta property="og:image" content="${escapeHtml(image)}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="${Share.OG_WIDTH}">
<meta property="og:image:height" content="${Share.OG_HEIGHT}">
<meta property="og:image:alt" content="${escapeHtml(imageAlt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${t}">
<meta name="twitter:description" content="${d}">
<meta name="twitter:image" content="${escapeHtml(image)}">
<meta http-equiv="refresh" content="0; url=${tg}">
<script>location.replace(${JSON.stringify(target)})</script>
</head>
<body><h1><a href="${tg}">${t}</a></h1><p>${d}</p></body>
</html>`
}

const sendHtml = (res: Response, html: string) => {
    res.set("Content-Type", "text/html; charset=utf-8")
    res.set("Cache-Control", "public, max-age=300")
    res.send(html)
}

/** La URL de la página: la de la web que manda el Worker (`?url=`), si es de este club; si no, esta */
const pageUrl = (req: Request) => {
    const fromWeb = typeof req.query.url === "string" ? req.query.url : ""
    if (fromWeb.startsWith(`${Share.webUrl()}/`)) return fromWeb
    return `${publicBase(req)}${req.originalUrl.split("?")[0]}`
}

const sendImage = (res: Response, png: Buffer, maxAge: number) => {
    res.set("Content-Type", "image/jpeg")
    res.set("Cache-Control", `public, max-age=${maxAge}`)
    res.send(png)
}

type Scope = Share.ChemistryPair["scope"]
const scopeOf = (req: Request): Scope => (req.query.tipo === "official" || req.query.tipo === "friendly" ? req.query.tipo : "all")

/** Los CasePuntos y el estilo de un jugador, para su nivel y su título; si falla, la imagen sale sin ellos */
const standingOf = (playerId: string): Promise<NonNullable<Share.Standing> | null> => getRanking()
    .then((r) => r.players.find((p) => p.playerId === playerId))
    .then((row) => (row ? { points: row.total, style: row.style ?? null } : null))
    .catch(() => null)

/** Quien no quiere salir en las webs no tiene nada que compartir, y en lo de los demás va sin nombre (middleware/hidePlayers) */
const isHidden = async (...ids: string[]) => { const hidden = await hiddenPlayerIds(); return ids.some((id) => hidden.has(id)) }
const masked = async <T>(value: T): Promise<T> => maskHidden(value, await hiddenPlayerIds())

// ── Jugador ──

const loadPlayer = async (playerId: string) => {
    if (await isHidden(playerId)) return null
    const [member, stats, row] = await Promise.all([
        ClubMemberService.getMerged(playerId),
        PlayerStatsService.getByPlayerId(playerId),
        standingOf(playerId),
    ])
    if (!member) return null
    // Sin `type` devuelve los dos grupos (documentos de mongoose: se leen igual que los objetos)
    const points = row?.points ?? null
    // Cambia con su aspecto: la imagen guardada (aquí y en los bots) deja de valer
    const look = [row?.style?.background, row?.style?.title, row?.style?.subMonths].map((x) => x ?? "").join("-")
    return { member, points, style: row?.style ?? null, look, summary: Share.summarizePlayer(member, stats as unknown as { official: IPlayerStats[]; friendly: IPlayerStats[] }) }
}

/** La página de compartir de una ficha (`target`: a dónde va la persona; por defecto, a la ficha) */
const sendPlayerPage = async (req: Request, res: Response, playerId: string, target = `${Share.webUrl()}/jugador?id=${encodeURIComponent(playerId)}`) => {
    const data = /^\d+$/.test(playerId) ? await loadPlayer(playerId) : null
    if (!data) return res.redirect(302, target)
    const club = await Share.getClub()
    const base = publicBase(req)
    sendHtml(res, sharePage({
        title: `${data.summary.name} · ${club.name}`,
        description: Share.describePlayer(data.summary),
        // ?v=: si cambian sus números, la URL de la imagen cambia y los bots no tiran de la vieja
        image: `${base}/og/jugador/${playerId}.jpg?v=${PLAYER_DESIGN}-${data.summary.games}-${data.points ?? 0}-${encodeURIComponent(data.look)}`,
        imageAlt: `Ficha de ${data.summary.name} en ${club.name}`,
        url: pageUrl(req),
        target,
        siteName: club.name,
        color: club.primary,
    }))
}

router.get("/share/jugador/:playerId", async (req: Request, res: Response, next: NextFunction) => {
    try {
        await sendPlayerPage(req, res, String(req.params.playerId))
    } catch (err) {
        console.error(err)
        next(new Error("ERROR_GETTING_MEMBER"))
    }
})

router.get("/og/jugador/:file", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const playerId = withoutExtension(String(req.params.file))
        if (!/^\d+$/.test(playerId)) return next(new Error("ERROR_BAD_REQUEST"))
        const data = await loadPlayer(playerId)
        if (!data) return next(new Error("ERROR_NOT_FOUND"))
        const key = `jugador:${playerId}:${data.summary.games}:${data.points}:${data.look}:${data.member.imageUrl ?? ""}:${data.member.playerName}`
        const png = await cachedImage(key, () => Share.renderPlayerImage(data.member, data.summary, data.points, data.style))
        sendImage(res, png, 600)
    } catch (err) {
        console.error(err)
        next(new Error("ERROR_GETTING_MEMBER"))
    }
})

// ── Química ──


/**
 * La química de un jugador con otro, con las mismas cuentas que la pestaña de la ficha (`chemistry` en
 * shared). Sin `mateId`, con su mejor socio o, si aún no hay ranking, con quien más ha jugado. null si
 * no existe o no han coincidido.
 */
const loadChemistry = async (playerId: string, mateId: string | null, scope: Scope) => {
    if (!/^\d+$/.test(playerId) || (mateId !== null && !/^\d+$/.test(mateId)) || await isHidden(playerId)) return null
    const [member, all] = await Promise.all([ClubMemberService.getMerged(playerId), getForChemistry(playerId).then(masked)])
    if (!member) return null
    const matches = toChemistryMatches(all.filter((m) => scope === "all" || (m.matchType === "friendly") === (scope === "friendly")))
    const ranking = chemistry(matches, playerId)
    const everyone = chemistry(matches, playerId, { minGames: 1 }).all
    const mate = mateId
        ? everyone.find((m) => m.playerId === mateId)
        : ranking.best[0] ?? [...everyone].sort((a, b) => b.games - a.games)[0]
    if (!mate) return null
    const mateHidden = await isHidden(mate.playerId)
    const [other, standing, mateStanding] = await Promise.all([mateHidden ? null : ClubMemberService.getMerged(mate.playerId), standingOf(playerId), mateHidden ? null : standingOf(mate.playerId)])
    const rank = ranking.best[0]?.playerId === mate.playerId ? "best" : ranking.worst[0]?.playerId === mate.playerId ? "worst" : null
    const pair: Share.ChemistryPair = { member, mate, mateImage: other?.imageUrl ?? null, standing, mateStanding, rank, scope }
    // Todo lo que cambia la imagen: los partidos de uno con y sin el otro, el puesto y sus niveles (las fotos y los nombres, en la clave)
    const version = [ranking.games, mate.games, mate.wins, mate.winRateWithout?.toFixed(1), mate.rating.toFixed(2), rank, versionOf(standing, mateStanding)].join("-")
    return { pair, version }
}

router.get("/share/quimica/:playerId/:mateId?", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const playerId = String(req.params.playerId)
        const scope = scopeOf(req)
        const data = await loadChemistry(playerId, req.params.mateId ?? null, scope)
        const query = new URLSearchParams({ id: playerId, tab: "chemistry" })
        if (data && req.params.mateId) query.set("con", data.pair.mate.playerId)
        if (scope !== "all") query.set("tipo", scope)
        const target = `${Share.webUrl()}/jugador?${query}`
        // No han coincidido (o no existe): la vista previa de su ficha
        if (!data) return await sendPlayerPage(req, res, playerId, target)
        const club = await Share.getClub()
        const title = Share.chemistryTitle(data.pair)
        const image = new URLSearchParams({ v: data.version, ...(scope !== "all" && { tipo: scope }) })
        sendHtml(res, sharePage({
            title: `${title} · ${club.name}`,
            description: Share.describeChemistry(data.pair),
            image: `${publicBase(req)}/og/quimica/${playerId}/${data.pair.mate.playerId}.jpg?${image}`,
            imageAlt: `Química de ${title}`,
            url: pageUrl(req),
            target,
            siteName: club.name,
            color: club.primary,
        }))
    } catch (err) {
        console.error(err)
        next(new Error("ERROR_GETTING_MEMBER"))
    }
})

router.get("/og/quimica/:playerId/:file", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const scope = scopeOf(req)
        const data = await loadChemistry(String(req.params.playerId), withoutExtension(String(req.params.file)), scope)
        if (!data) return next(new Error("ERROR_NOT_FOUND"))
        const { member, mate, mateImage } = data.pair
        const key = `quimica:${member.playerId}:${mate.playerId}:${scope}:${data.version}:${member.imageUrl ?? ""}:${mateImage ?? ""}:${member.playerName}:${mate.playerName}`
        const image = await cachedImage(key, () => Share.renderChemistryImage(data.pair))
        sendImage(res, image, 600)
    } catch (err) {
        console.error(err)
        next(new Error("ERROR_GETTING_MEMBER"))
    }
})

// ── Comparador ──

/** Los dos jugadores con sus stats; null si alguno no existe o son el mismo */
const loadCompare = async (playerId: string, otherId: string, scope: Scope) => {
    if (!/^\d+$/.test(playerId) || !/^\d+$/.test(otherId) || playerId === otherId || await isHidden(playerId, otherId)) return null
    const load = async (id: string) => {
        const [member, stats, standing] = await Promise.all([ClubMemberService.getMerged(id), PlayerStatsService.getByPlayerId(id), standingOf(id)])
        return member && { member, standing, stats: stats as unknown as ShareCompare.StatGroups }
    }
    const [a, b] = await Promise.all([load(playerId), load(otherId)])
    if (!a || !b) return null
    const pair: ShareCompare.ComparePair = { a, b, scope }
    const { rows, games } = ShareCompare.comparePlayers(pair)
    const faces = [a, b].map((x) => [x.member.playerName, x.member.imageUrl, x.standing])
    return { pair, version: versionOf(rows, games, faces, scope) }
}

router.get("/share/comparar/:playerId/:otherId", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const playerId = String(req.params.playerId), otherId = String(req.params.otherId)
        const scope = scopeOf(req)
        const query = new URLSearchParams({ id: playerId, tab: "compare", vs: otherId, ...(scope !== "all" && { tipo: scope }) })
        const target = `${Share.webUrl()}/jugador?${query}`
        const data = await loadCompare(playerId, otherId, scope)
        // El otro no existe: la vista previa de su ficha
        if (!data) return await sendPlayerPage(req, res, playerId, target)
        const club = await Share.getClub()
        const title = ShareCompare.compareTitle(data.pair)
        const image = new URLSearchParams({ v: data.version, ...(scope !== "all" && { tipo: scope }) })
        sendHtml(res, sharePage({
            title: `${title} · ${club.name}`,
            description: ShareCompare.describeCompare(data.pair),
            image: `${publicBase(req)}/og/comparar/${playerId}/${otherId}.jpg?${image}`,
            imageAlt: `Comparación: ${title}`,
            url: pageUrl(req),
            target,
            siteName: club.name,
            color: club.primary,
        }))
    } catch (err) {
        console.error(err)
        next(new Error("ERROR_GETTING_MEMBER"))
    }
})

router.get("/og/comparar/:playerId/:file", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const playerId = String(req.params.playerId), otherId = withoutExtension(String(req.params.file))
        const data = await loadCompare(playerId, otherId, scopeOf(req))
        if (!data) return next(new Error("ERROR_NOT_FOUND"))
        const image = await cachedImage(`comparar:${playerId}:${otherId}:${data.version}`, () => ShareCompare.renderCompareImage(data.pair))
        sendImage(res, image, 600)
    } catch (err) {
        console.error(err)
        next(new Error("ERROR_GETTING_MEMBER"))
    }
})

// ── Logro ──

/**
 * Un logro (de club o de cuenta) en la ficha de un jugador: la definición, si lo tiene y lo que lleva.
 * null si no existe el jugador o el logro, o si es de cuenta y el jugador no la tiene vinculada.
 */
const loadAchievement = async (playerId: string, achievementId: string) => {
    if (!/^\d+$/.test(playerId) || !/^\w+$/.test(achievementId) || await isHidden(playerId)) return null
    const member = await ClubMemberService.getMerged(playerId)
    if (!member) return null
    const ofAccount = ACCOUNT_ACHIEVEMENT_DEFINITIONS.some((d) => d._id === achievementId)
    if (ofAccount && !member.userId) return null

    type Unlock = { achievementId: string, reached?: number | null, unlockedAt: Date | string }
    const load = async (): Promise<{ unlocks: Unlock[], progress: Record<string, IAchievementProgressValue> } | null> => {
        if (ofAccount) {
            const account = await AccountAchievementsService.getFor(member.userId!, playerId)
            return account && { unlocks: account.achievements as unknown as Unlock[], progress: account.progress ?? {} }
        }
        const unlocks = await AchievementsService.getUnlockedByPlayerId(playerId) as Unlock[]
        return { unlocks, progress: await AchievementsService.getProgressFor(playerId, unlocks) }
    }
    const [definitions, data, standing] = await Promise.all([
        ofAccount ? AccountAchievementsService.getDefinitions() : AchievementsService.getAllDefinitions(),
        load(),
        standingOf(playerId),
    ])
    const def = definitions.find((d) => d._id === achievementId)
    if (!def || !data) return null

    const mine = data.unlocks.filter((u) => u.achievementId === achievementId)
    const last = mine.map((u) => new Date(u.unlockedAt).getTime()).sort((a, b) => b - a)[0]
    const achievement: ShareAchievement.PlayerAchievement = {
        member, def, standing,
        unlocked: mine.length > 0,
        unlockedAt: last ? new Date(last) : undefined,
        reached: Math.max(0, ...mine.map((u) => u.reached ?? 0)) || undefined,
        progress: data.progress[achievementId],
    }
    const { unlocked, reached, progress } = achievement
    return { achievement, version: versionOf(def, unlocked, last, reached, progress, member.playerName, member.imageUrl, standing) }
}

router.get("/share/logro/:playerId/:achievementId", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const playerId = String(req.params.playerId), achievementId = String(req.params.achievementId)
        const target = `${Share.webUrl()}${achievementPath(playerId, achievementId)}`
        const data = await loadAchievement(playerId, achievementId)
        // Un logro que no existe (o de una cuenta sin vincular): la vista previa de su ficha
        if (!data) return await sendPlayerPage(req, res, playerId, target)
        const club = await Share.getClub()
        const title = ShareAchievement.achievementTitle(data.achievement)
        sendHtml(res, sharePage({
            title: `${title} · ${club.name}`,
            description: ShareAchievement.describeAchievement(data.achievement),
            image: `${publicBase(req)}/og/logro/${playerId}/${achievementId}.jpg?v=${data.version}`,
            imageAlt: title,
            url: pageUrl(req),
            target,
            siteName: club.name,
            color: club.primary,
        }))
    } catch (err) {
        console.error(err)
        next(new Error("ERROR_GETTING_MEMBER"))
    }
})

router.get("/og/logro/:playerId/:file", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const playerId = String(req.params.playerId), achievementId = withoutExtension(String(req.params.file))
        const data = await loadAchievement(playerId, achievementId)
        if (!data) return next(new Error("ERROR_NOT_FOUND"))
        const image = await cachedImage(`logro:${playerId}:${achievementId}:${data.version}`, () => ShareAchievement.renderAchievementImage(data.achievement))
        sendImage(res, image, 600)
    } catch (err) {
        console.error(err)
        next(new Error("ERROR_GETTING_MEMBER"))
    }
})

// ── Ranking de títulos ──

/** `mes` (el de ahora), `temporada` o YYYY-MM, y el título (`pichichi`…) o todos. null si no existe o ese mes no se jugó */
const loadRankingShare = async (when: string, slug?: string) => {
    const race = raceBySlug(slug)
    if (slug && !race) return null
    // El que solo es de la temporada, siempre con ella
    const period = race && titleRace(race.key).seasonOnly ? SEASON.key : when === "mes" ? monthOf(Date.now()) : when === "temporada" ? SEASON.key : when
    const [found, players] = await Promise.all([
        isMonth(period) || period === SEASON.key ? getClubPeriod(Number(process.env.CLUBID), period).then(masked) : null,
        getRanking().then((r) => r.players).catch(() => []),
    ])
    // El mes de ahora y la temporada existen aunque no se haya jugado nada
    const data = found ?? (period === SEASON.key || period === monthOf(Date.now()) ? emptyTitlePeriod(period) : null)
    if (!data) return null
    const share = ShareRanking.toRankingShare(data, race?.key ?? null, players)
    return { share, path: titleRankingPath(period, race?.key, { fixed: when !== "mes" }), version: versionOf(share) }
}

/** El jugador de un mes (YYYY-MM), o el vigente (`mes`); null si no hay */
const loadMonthWinner = async (when: string) => {
    const { current, winners } = await getMonthAward().then(masked)
    const winner = when === "mes" ? current : winners.find((w) => w.period === when)
    return winner ? { winner, version: versionOf(winner) } : null
}

router.get("/share/ranking/:when?/:race?", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { when = "mes", race } = req.params
        if (race === MONTH_AWARD.slug) {
            const found = await loadMonthWinner(when)
            if (!found) return res.redirect(302, `${Share.webUrl()}/ranking`)
            const club = await Share.getClub()
            const { winner, version } = found, title = ShareMonthAward.monthAwardTitle(winner)
            return sendHtml(res, sharePage({
                title, description: ShareMonthAward.describeMonthAward(winner),
                image: `${publicBase(req)}/og/ranking/${winner.period}/${race}.jpg?v=${version}`, imageAlt: title,
                url: pageUrl(req), target: `${Share.webUrl()}${monthAwardPath(winner.period)}`, siteName: club.name, color: club.primary,
            }))
        }
        const data = await loadRankingShare(when, race)
        if (!data) return res.redirect(302, `${Share.webUrl()}/ranking`)
        const club = await Share.getClub()
        const title = ShareRanking.rankingTitle(data.share)
        sendHtml(res, sharePage({
            title: `${title} · ${club.name}`,
            description: ShareRanking.describeRanking(data.share),
            image: `${publicBase(req)}/og/ranking/${when}${race ? `/${race}` : ""}.jpg?v=${data.version}`,
            imageAlt: `${title} de ${club.name}`,
            url: pageUrl(req),
            target: `${Share.webUrl()}${data.path}`,
            siteName: club.name,
            color: club.primary,
        }))
    } catch (err) {
        console.error(err)
        next(new Error("ERROR_GETTING_TITLES"))
    }
})

const rankingImage = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { when, race } = req.params
        if (race && withoutExtension(race) === MONTH_AWARD.slug) {
            const found = await loadMonthWinner(String(when))
            if (!found) return next(new Error("ERROR_NOT_FOUND"))
            return sendImage(res, await cachedImage(`jugador-del-mes:${found.winner.period}:${found.version}`, () => ShareMonthAward.renderMonthAwardImage(found.winner)), 600)
        }
        const data = await loadRankingShare(withoutExtension(String(when)), race && withoutExtension(race))
        if (!data) return next(new Error("ERROR_NOT_FOUND"))
        const image = await cachedImage(`ranking:${data.share.period}:${data.share.race}:${data.version}`, () => ShareRanking.renderRankingImage(data.share))
        sendImage(res, image, 600)
    } catch (err) {
        console.error(err)
        next(new Error("ERROR_GETTING_TITLES"))
    }
}
router.get("/og/ranking/:when", rankingImage)
router.get("/og/ranking/:when/:race", rankingImage)

// ── TOTM del derbi ──

/** El de un mes; sin él, el último. null si no existe, no tiene once o aún se está jugando */
const loadTotm = async (period?: string) => {
    const found = period ? await getTotm(period) : (await getTotms()).latest
    // El del mes en juego no tiene imagen propia: va la general de la web
    if (!found?.closedAt || !found.eleven.length) return null
    const totm = await masked(found)
    return { totm, version: versionOf(totm) }
}

router.get("/share/totm/:period?", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { period } = req.params
        const data = await loadTotm(period)
        const target = `${Share.webUrl()}${totmPath(isTotmPeriod(period) ? period : null)}`
        if (!data) return res.redirect(302, target)
        const club = await Share.getClub()
        const title = ShareTotm.totmTitle(data.totm)
        sendHtml(res, sharePage({
            title: `${title} · ${club.name}`, description: ShareTotm.describeTotm(data.totm),
            image: `${publicBase(req)}/og/totm/${data.totm.period}.jpg?v=${data.version}`, imageAlt: title,
            url: pageUrl(req), target, siteName: club.name, color: club.primary,
        }))
    } catch (err) {
        console.error(err)
        next(new Error("ERROR_GETTING_TOTM"))
    }
})

router.get("/og/totm/:file", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const data = await loadTotm(withoutExtension(String(req.params.file)))
        if (!data) return next(new Error("ERROR_NOT_FOUND"))
        sendImage(res, await cachedImage(`totm:${data.totm.period}:${data.version}`, () => ShareTotm.renderTotmImage(data.totm)), 600)
    } catch (err) {
        console.error(err)
        next(new Error("ERROR_GETTING_TOTM"))
    }
})

// ── Partido ──

const loadMatch = async (raw: string) => {
    const id = Number(raw)
    if (!Number.isInteger(id) || id <= 0) return null
    const doc = await getMatchById(id)
    if (!doc) return null
    const original = doc.toObject() as IMatch & { updatedAt?: Date }
    const match = await masked(original)
    // Las fotos de los que salen en el campo: si alguien estrena la suya, la imagen también cambia
    const photos = await ClubMemberService.getImages([...match.localClub.players, ...match.awayClub.players].map((p) => p.playerId))
    return { match, photos, version: versionOf(match.updatedAt, match.voided, [...photos], ...(match === original ? [] : [[...match.localClub.players, ...match.awayClub.players].map((p) => p.playerName)])) }
}

router.get("/share/partido/:matchId", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const matchId = String(req.params.matchId)
        const target = `${Share.webUrl()}/partido?id=${encodeURIComponent(matchId)}`
        const data = await loadMatch(matchId)
        if (!data) return res.redirect(302, target)
        const { match, version } = data
        const club = await Share.getClub()
        const base = publicBase(req)
        sendHtml(res, sharePage({
            title: `${ShareMatch.matchTitle(match)} · ${club.name}`,
            description: ShareMatch.describeMatch(match, !!ShareMatch.derbyRival(club, match)),
            image: `${base}/og/partido/${match.matchId}.jpg?v=${version}`,
            imageAlt: ShareMatch.matchTitle(match),
            url: pageUrl(req),
            target,
            siteName: club.name,
            color: club.primary,
        }))
    } catch (err) {
        console.error(err)
        next(new Error("ERROR_GETTING_MATCHES"))
    }
})

router.get("/og/partido/:file", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const data = await loadMatch(withoutExtension(String(req.params.file)))
        if (!data) return next(new Error("ERROR_NOT_FOUND"))
        const png = await cachedImage(`partido:${data.match.matchId}:${data.version}`, () => ShareMatch.renderMatchImage(data.match, data.photos))
        sendImage(res, png, 86400)
    } catch (err) {
        console.error(err)
        next(new Error("ERROR_GETTING_MATCHES"))
    }
})

export default router
