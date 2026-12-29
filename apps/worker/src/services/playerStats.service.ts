import { countsForPlayerStats, countsForStats, type IAchievementProgress, type IAchievementUnlocked, type IMatch, type IMatchPlayer, type IPlayerStats } from "@trueno-proclub-services/shared"
import { AchievementProgressModel, MatchModel, PlayerStatsOfficialModel, PlayerStatsFriendlyModel } from "@trueno-proclub-services/shared/models"
import { evaluateAchievements, matchDefinitions, processAchievements, replaceUnlocks, totwUnlocks, unlockBase } from "./achievement.service.js"
import { advanceProgress, matchMetrics, progressMetrics } from "./achievementMetrics.js"
import { Model } from "mongoose"
import { setWorkerStatus } from "./workerStatus.service.js"

/**
 * Returns the right stats model based on match type:
 * league + playoff → official
 * friendly → friendly
 */
function getStatsModel(matchType: string): Model<IPlayerStats> {
    return matchType === "friendly" ? PlayerStatsFriendlyModel : PlayerStatsOfficialModel
}

const SUMMABLE_FIELDS = [
    "gamesPlayed", "minutesPlayed", "wins", "losses", "ties", "goals", "assists", "shots", "redCards",
    "passesMade", "passesSuccess", "ratingSum", "tacklesMade", "tacklesSuccess", "cleanSheets",
    "goalsConceded", "manOfTheMatch", "hattricks", "pokers", "saves"
] as const
type StatField = typeof SUMMABLE_FIELDS[number]

const emptyTotals = () => Object.fromEntries(SUMMABLE_FIELDS.map((f) => [f, 0])) as Record<StatField, number>

/**
 * Totales de un jugador en el club: todas sus posiciones y todos sus partidos, oficiales y
 * amistosos juntos (los logros son del jugador, no de la posición ni del tipo de partido).
 */
async function getPlayerTotals(playerId: string) {
    const docs = (await Promise.all([
        PlayerStatsOfficialModel.find({ playerId }).lean(),
        PlayerStatsFriendlyModel.find({ playerId }).lean()
    ])).flat()
    if (docs.length === 0) return null
    const totals: Record<string, number> = {}
    for (const field of SUMMABLE_FIELDS) {
        totals[field] = docs.reduce((acc, d) => acc + (Number(d[field]) || 0), 0)
    }
    return totals
}

/** Los nuestros a los que les cuenta un partido (con menos de 15' se guarda en el partido, pero no altera stats ni logros) */
const countingPlayers = (match: IMatch, clubId: number): IMatchPlayer[] => {
    const isLocal = Number(match.localClub.id) === Number(clubId)
    return (isLocal ? match.localClub.players : match.awayClub.players).filter((p) => p.playerId && countsForPlayerStats(p))
}

/** Lo que suma un partido a las stats de un jugador */
const statsIncrement = (match: IMatch, player: IMatchPlayer): Record<StatField, number> => ({
    gamesPlayed: 1,
    minutesPlayed: Math.round((player.secondsPlayed || 0) / 60),
    wins: match.result === "win" ? 1 : 0,
    losses: match.result === "loose" ? 1 : 0,
    ties: match.result === "tie" ? 1 : 0,
    goals: player.goals || 0,
    assists: player.assists || 0,
    shots: player.shots || 0,
    redCards: player.redCards || 0,
    passesMade: player.passesMade || 0,
    passesSuccess: player.passesSuccess || 0,
    ratingSum: player.rating || 0,
    tacklesMade: player.tacklesMade || 0,
    tacklesSuccess: player.tacklesSuccess || 0,
    cleanSheets: player.cleanSheet ? 1 : 0,
    goalsConceded: player.goalsConceded || 0,
    saves: player.saves || 0,
    manOfTheMatch: player.manOfTheMatch ? 1 : 0,
    hattricks: player.goals === 3 ? 1 : 0,
    pokers: player.goals >= 4 ? 1 : 0,
})

/** Las métricas con las que se miran sus logros después de un partido (ya sumado en `totals`) */
const achievementMetricsFor = (match: IMatch, player: IMatchPlayer, clubId: number, totals: Record<string, number>, progress: IAchievementProgress) => ({
    cumulative: {
        ...totals, ...progressMetrics(progress),
        // Gol en su primer partido (el que se acaba de sumar)
        debutGoal: totals.gamesPlayed === 1 && (player.goals || 0) >= 1 ? 1 : 0,
    },
    match: matchMetrics(match, player, clubId)
})

/**
 * Called after inserting a new match.
 * Increments stats for each of our club's players
 */
const accumulateStatsFromMatch = async (match: IMatch, clubId: number, skipAchievements = false, silentAchievements = false) => {
    // Partido nulo: se guarda pero no suma nada a nadie
    if (!countsForStats(match)) return
    const StatsModel = getStatsModel(match.matchType)

    for (const player of countingPlayers(match, clubId)) {
        await StatsModel.updateOne(
            { playerId: player.playerId, position: player.position },
            {
                $inc: statsIncrement(match, player),
                // playerName se refresca en cada partido: siempre el último gamertag visto
                $set: { playerName: player.playerName },
                $setOnInsert: { playerId: player.playerId, position: player.position }
            },
            { upsert: true }
        )

        // Rachas y calendario: el estado avanza con cada partido que cuenta, se evalúen o no los logros
        const previous = await AchievementProgressModel.findOne({ playerId: player.playerId }, { _id: 0, createdAt: 0, updatedAt: 0 }).lean()
        const progress = advanceProgress(previous, match, player, clubId)
        await AchievementProgressModel.updateOne({ playerId: player.playerId }, { $set: progress }, { upsert: true })

        if (!skipAchievements) {
            const totals = await getPlayerTotals(player.playerId)
            if (totals) {
                await processAchievements(
                    { playerId: player.playerId, playerName: player.playerName },
                    achievementMetricsFor(match, player, clubId, totals, progress),
                    match,
                    silentAchievements
                )
            }
        }
    }
}

type StatsRow = Record<StatField, number> & { playerId: string, playerName: string, position: string }

/** Escribe las filas calculadas y borra las que ya no salen: en ningún momento se queda la colección vacía */
async function replaceStats(StatsModel: Model<IPlayerStats>, rows: StatsRow[]) {
    if (rows.length) {
        await StatsModel.bulkWrite(rows.map(({ playerId, position, ...fields }) => ({
            updateOne: { filter: { playerId, position }, update: { $set: fields }, upsert: true }
        })) as Parameters<typeof StatsModel.bulkWrite>[0], { ordered: false })
    }
    const keep = new Set(rows.map((r) => `${r.playerId}|${r.position}`))
    const saved = await StatsModel.find({}, { playerId: 1, position: 1 }).lean()
    const stale = saved.filter((d) => !keep.has(`${d.playerId}|${d.position}`)).map((d) => d._id)
    if (stale.length) await StatsModel.deleteMany({ _id: { $in: stale } })
}

/**
 * Full recalculation from scratch for ALL players, for both official and friendly.
 * Idempotent: replaces all stats with a fresh calculation from the match history.
 * Safe to call at startup.
 *
 * Los logros también se rehacen desde cero: si cambia qué cuenta (partidos nulos, minutos
 * mínimos), uno desbloqueado gracias a un partido que ya no cuenta debe desaparecer. Se
 * vuelven a desbloquear en silencio y con la fecha del partido en que se consiguen.
 *
 * Todo se calcula en memoria, partido a partido y en orden, con las mismas funciones que un partido
 * nuevo (accumulateStatsFromMatch), y se escribe junto al final. Antes se borraba todo al empezar y
 * cada jugador de cada partido eran varias consultas: tardaba, y la web se quedaba a medias mientras.
 */
const recalculateAllPlayerStats = async (clubId: number) => {
    console.info("[Stats] Starting full recalculation from match history...")
    const startedAt = Date.now()

    // Process matches chronologically (los nulos no cuentan)
    const [allMatches, definitions] = await Promise.all([
        MatchModel.find({}).sort({ timestamp: 1 }).lean<IMatch[]>(),
        matchDefinitions(),
    ])

    const stats = { official: new Map<string, StatsRow>(), friendly: new Map<string, StatsRow>() }
    const totals = new Map<string, Record<string, number>>()
    const progress = new Map<string, IAchievementProgress>()
    const unlocked = new Map<string, IAchievementUnlocked[]>()

    for (const match of allMatches) {
        if (!countsForStats(match)) continue
        const group = match.matchType === "friendly" ? stats.friendly : stats.official
        for (const player of countingPlayers(match, clubId)) {
            const { playerId, playerName, position } = player
            const inc = statsIncrement(match, player)

            const key = `${playerId}|${position}`
            const row = group.get(key) ?? { ...emptyTotals(), playerId, playerName, position }
            const sum = totals.get(playerId) ?? emptyTotals()
            for (const field of SUMMABLE_FIELDS) {
                row[field] += inc[field]
                sum[field] += inc[field]
            }
            row.playerName = playerName
            group.set(key, row)
            totals.set(playerId, sum)

            const next = advanceProgress(progress.get(playerId), match, player, clubId)
            progress.set(playerId, next)

            const mine = unlocked.get(playerId) ?? []
            mine.push(...evaluateAchievements(definitions, mine, achievementMetricsFor(match, player, clubId, sum, next), unlockBase(player, match)).map((u) => u.unlock))
            unlocked.set(playerId, mine)
        }
    }

    // Lo que quedara pendiente (ver processor.service) entra aquí. Hasta escribirlo todo se queda como «a
    // medias»: si esto se corta, la próxima vez se vuelve a recalcular en vez de sumarlo encima.
    // Solo lo que se ha leído: lo que guarde el ingest mientras tanto sigue pendiente
    const included = { processedAt: null, _id: { $in: allMatches.map((m) => m.matchId) } }
    await MatchModel.updateMany(included, { $set: { processingAt: new Date() } })

    await Promise.all([
        replaceStats(PlayerStatsOfficialModel, [...stats.official.values()]),
        replaceStats(PlayerStatsFriendlyModel, [...stats.friendly.values()]),
        replaceProgress(progress),
    ])
    await replaceUnlocks([...unlocked.values()].flat(), [...await totwUnlocks()])
    await MatchModel.updateMany(included, { $set: { processedAt: new Date() }, $unset: { processingAt: 1 } })

    await setWorkerStatus({ lastRecalcAt: new Date() })
    console.info(`[Stats] Full recalculation done (${allMatches.length} partidos en ${((Date.now() - startedAt) / 1000).toFixed(1)} s).`)
}

/** Las rachas y el calendario de cada jugador, enteros (sin restos del estado anterior) */
async function replaceProgress(progress: Map<string, IAchievementProgress>) {
    if (progress.size) {
        await AchievementProgressModel.bulkWrite([...progress].map(([playerId, state]) => ({
            replaceOne: { filter: { playerId }, replacement: { ...state, playerId }, upsert: true }
        })) as Parameters<typeof AchievementProgressModel.bulkWrite>[0], { ordered: false })
    }
    await AchievementProgressModel.deleteMany({ playerId: { $nin: [...progress.keys()] } })
}

export { accumulateStatsFromMatch, recalculateAllPlayerStats }
