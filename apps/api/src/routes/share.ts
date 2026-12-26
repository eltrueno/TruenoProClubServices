import { Router, type Request, type Response, type NextFunction } from "express"
import { chemistry, toChemistryMatches, type IMatch, type IPlayerStats } from "@trueno-proclub-services/shared"
import * as ClubMemberService from "../services/clubMember.service.js"
import * as PlayerStatsService from "../services/playerStats.service.js"
import { getById as getMatchById, getForChemistry } from "../services/match.service.js"
import * as Share from "../services/shareImage.service.js"

/**
 * Enlaces para compartir fichas y partidos con vista previa. La web es estática y los bots de las
 * vistas previas (WhatsApp, Discord, Twitter…) no ejecutan JS, así que una ficha compartida
 * enseñaba la imagen general del club. Estos enlaces viven en el api:
 *   /share/jugador/:playerId y /share/partido/:matchId → HTML mínimo con las etiquetas og/twitter
 *     (título, descripción e imagen propios) que manda a la persona a la página de la web;
 *   /share/quimica/:playerId[/:mateId] → lo mismo para la química de un jugador con otro (sin el otro,
 *     con su mejor socio);
 *   /og/jugador/:playerId.jpg, /og/quimica/:playerId/:mateId.jpg y /og/partido/:matchId.jpg → la imagen (ver shareImage.service; .png
 *     sigue valiendo para enlaces viejos, pero es JPEG).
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

const escapeHtml = (text: string) => text.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`)

/** URL pública del api tal como la ha pedido el bot (detrás del proxy: X-Forwarded-*) */
const publicBase = (req: Request) => {
    const proto = String(req.headers["x-forwarded-proto"] ?? req.protocol).split(",")[0].trim()
    const host = String(req.headers["x-forwarded-host"] ?? req.get("host") ?? "").split(",")[0].trim()
    return `${proto}://${host}`
}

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

// ── Jugador ──

const loadPlayer = async (playerId: string) => {
    const [member, stats] = await Promise.all([ClubMemberService.getMerged(playerId), PlayerStatsService.getByPlayerId(playerId)])
    if (!member) return null
    // Sin `type` devuelve los dos grupos (documentos de mongoose: se leen igual que los objetos)
    return { member, summary: Share.summarizePlayer(member, stats as unknown as { official: IPlayerStats[]; friendly: IPlayerStats[] }) }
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
        image: `${base}/og/jugador/${playerId}.jpg?v=${data.summary.games}`,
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
        const playerId = String(req.params.file).replace(/\.(png|jpe?g)$/, "")
        if (!/^\d+$/.test(playerId)) return next(new Error("ERROR_BAD_REQUEST"))
        const data = await loadPlayer(playerId)
        if (!data) return next(new Error("ERROR_NOT_FOUND"))
        const key = `jugador:${playerId}:${data.summary.games}:${data.member.imageUrl ?? ""}:${data.member.playerName}`
        const png = await cachedImage(key, () => Share.renderPlayerImage(data.member, data.summary))
        sendImage(res, png, 600)
    } catch (err) {
        console.error(err)
        next(new Error("ERROR_GETTING_MEMBER"))
    }
})

// ── Química ──

type Scope = Share.ChemistryPair["scope"]
const scopeOf = (req: Request): Scope => (req.query.tipo === "official" || req.query.tipo === "friendly" ? req.query.tipo : "all")

/**
 * La química de un jugador con otro, con las mismas cuentas que la pestaña de la ficha (`chemistry` en
 * shared). Sin `mateId`, con su mejor socio o, si aún no hay ranking, con quien más ha jugado. null si
 * no existe o no han coincidido.
 */
const loadChemistry = async (playerId: string, mateId: string | null, scope: Scope) => {
    if (!/^\d+$/.test(playerId) || (mateId !== null && !/^\d+$/.test(mateId))) return null
    const [member, all] = await Promise.all([ClubMemberService.getMerged(playerId), getForChemistry(playerId)])
    if (!member) return null
    const matches = toChemistryMatches(all.filter((m) => scope === "all" || (m.matchType === "friendly") === (scope === "friendly")))
    const ranking = chemistry(matches, playerId)
    const everyone = chemistry(matches, playerId, { minGames: 1 }).all
    const mate = mateId
        ? everyone.find((m) => m.playerId === mateId)
        : ranking.best[0] ?? [...everyone].sort((a, b) => b.games - a.games)[0]
    if (!mate) return null
    const other = await ClubMemberService.getMerged(mate.playerId)
    const rank = ranking.best[0]?.playerId === mate.playerId ? "best" : ranking.worst[0]?.playerId === mate.playerId ? "worst" : null
    const pair: Share.ChemistryPair = { member, mate, mateImage: other?.imageUrl ?? null, rank, scope }
    // Todo lo que cambia la imagen: los partidos de uno con y sin el otro, el puesto, las fotos y los nombres
    const version = [ranking.games, mate.games, mate.wins, mate.winRateWithout?.toFixed(1), mate.rating.toFixed(2), rank].join("-")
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
        const data = await loadChemistry(String(req.params.playerId), String(req.params.file).replace(/\.(png|jpe?g)$/, ""), scope)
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

// ── Partido ──

const loadMatch = async (raw: string) => {
    const id = Number(raw)
    if (!Number.isInteger(id) || id <= 0) return null
    const doc = await getMatchById(id)
    return doc ? (doc.toObject() as IMatch & { updatedAt?: Date }) : null
}

router.get("/share/partido/:matchId", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const matchId = String(req.params.matchId)
        const target = `${Share.webUrl()}/partido?id=${encodeURIComponent(matchId)}`
        const match = await loadMatch(matchId)
        if (!match) return res.redirect(302, target)
        const club = await Share.getClub()
        const base = publicBase(req)
        const version = match.updatedAt ? new Date(match.updatedAt).getTime() : 0
        sendHtml(res, sharePage({
            title: `${Share.matchTitle(match)} · ${club.name}`,
            description: Share.describeMatch(match),
            image: `${base}/og/partido/${match.matchId}.jpg?v=${version}`,
            imageAlt: Share.matchTitle(match),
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
        const match = await loadMatch(String(req.params.file).replace(/\.(png|jpe?g)$/, ""))
        if (!match) return next(new Error("ERROR_NOT_FOUND"))
        const key = `partido:${match.matchId}:${match.updatedAt ? new Date(match.updatedAt).getTime() : 0}:${match.voided ? 1 : 0}`
        const png = await cachedImage(key, () => Share.renderMatchImage(match))
        sendImage(res, png, 86400)
    } catch (err) {
        console.error(err)
        next(new Error("ERROR_GETTING_MATCHES"))
    }
})

export default router
