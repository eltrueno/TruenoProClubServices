import { MATCH_LIST_PLAYER_FIELDS, isShortMatch, toMatchListItem, type IMatch, type IMatchListItem } from "@trueno-proclub-services/shared"
import { MatchModel } from "@trueno-proclub-services/shared/models"
import dotenv from 'dotenv'
dotenv.config()

const CLUBID: number = Number(process.env.CLUBID || '101456');

const getById = async (id: number) => {
    return MatchModel.findOne({ matchId: id })
}

/**
 * Las listas van sin los eventos de cada jugador (`matchEvents`, `matchEventsRaw`): eran un tercio de la
 * respuesta (dos tercios ya comprimida) y las webs no los usan. En `/matches/:id` sí van.
 */
const LIST_FIELDS = ["localClub", "awayClub"].flatMap((c) => [`-${c}.players.matchEvents`, `-${c}.players.matchEventsRaw`])
/** Con `lean()` no se aplican los valores por defecto del esquema: los de los partidos viejos se ponen aquí */
const withDefaults = (list: IMatch[]) => list.map((m) => ({ winnerByPen: false, localTeam: true, voided: false, voidedBy: null, ...m }))
const listMatches = async (filter: Record<string, unknown>, limit?: number, order: 1 | -1 = -1) => {
    const query = MatchModel.find(filter).select(LIST_FIELDS).sort({ timestamp: order })
    return withDefaults(await (limit ? query.limit(limit) : query).lean<IMatch[]>())
}

/** Los campos de la lista ligera (`?view=list`): el resto ni se lee de la base */
const LIGHT_FIELDS = ["matchId", "matchType", "timestamp", "result", "winnerByDnf", "winnerByPen", "localTeam", "voided", "voidedBy",
    ...["localClub", "awayClub"].flatMap((c) => [`${c}.id`, `${c}.name`, `${c}.matchStats`, `${c}.penaltiesScore`, ...MATCH_LIST_PLAYER_FIELDS.map((f) => `${c}.players.${f}`)])]
/** Los partidos con lo justo para una lista (ver matchList.ts en shared) */
const getLight = async (order: 1 | -1, limit?: number): Promise<IMatchListItem[]> => {
    const query = MatchModel.find({}).select(LIGHT_FIELDS).sort({ timestamp: order })
    return (await (limit ? query.limit(limit) : query).lean<IMatch[]>()).map(toMatchListItem)
}

const getLatestByMatchTypeLimit = async (matchType: "league" | "playoff", limit: number) => {
    return listMatches({ matchType }, limit)
}

/** Los partidos en los que un jugador ha jugado con nosotros (de local o de visitante) */
const playedBy = (playerId: string) => ({
    $or: [
        { "localClub.id": CLUBID, "localClub.players.playerId": playerId },
        { "awayClub.id": CLUBID, "awayClub.players.playerId": playerId }
    ]
})

const getLatestByPlayer = (playerId: string, limit: number) => listMatches(playedBy(playerId), limit)

/** Todos los partidos de un jugador, del más nuevo al más viejo, solo con lo que pide la química */
const getForChemistry = async (playerId: string) => {
    const players = (club: string) => ["playerId", "playerName", "rating", "secondsPlayed"].map((f) => `${club}.players.${f}`)
    return withDefaults(await MatchModel.find(playedBy(playerId)).select(["matchId", "matchType", "timestamp", "result", "localTeam", "voided", ...players("localClub"), ...players("awayClub")])
        .sort({ timestamp: -1 }).lean<IMatch[]>())
}

const getLatestLimit = (limit: number) => listMatches({}, limit)

/** Todos, del más viejo al más nuevo */
const getAll = () => listMatches({}, undefined, 1)

/**
 * Marca o desmarca un partido como nulo a mano (panel admin). Queda como `voidedBy: "admin"`
 * para que el automático no lo vuelva a tocar. El recálculo de stats lo pide el controlador.
 */
const setVoided = async (matchId: number, voided: boolean) => {
    const match = await MatchModel.findOne({ matchId })
    if (!match) return null
    match.voided = voided
    match.voidedBy = "admin"
    await match.save()
    return match
}

/** Vuelve al criterio automático (nadie llega a 15'): deshace lo que marcó un admin */
const resetVoided = async (matchId: number) => {
    const match = await MatchModel.findOne({ matchId })
    if (!match) return null
    const short = isShortMatch(match)
    match.voided = short
    match.voidedBy = short ? "auto" : null
    await match.save()
    return match
}

export { getById, getLatestByMatchTypeLimit, getLatestByPlayer, getForChemistry, getLatestLimit, getAll, getLight, setVoided, resetVoided }