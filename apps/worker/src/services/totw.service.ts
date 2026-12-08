import { TOTWModel, MemberTotwAppearancesModel } from "@trueno-proclub-services/shared/models"
import { MatchModel } from "@trueno-proclub-services/shared/models"
import { processTOTWAchievements } from "./achievement.service.js"
import { endOfISOWeek } from "date-fns"
import { toZonedTime } from "date-fns-tz"
import { CronExpressionParser } from "cron-parser"
import dotenv from "dotenv"
import { MIN_SECONDS_PLAYED, type ITOTWPlayer } from "@trueno-proclub-services/shared"
import { getTOTWProducer } from "../events/index.js";
import { publishTotwNotifications } from "./notifyEvents.js";
dotenv.config()

const TIMEZONE = process.env.TZ || "Europe/Madrid"
const TOTW_CRON_SCHEDULE = process.env.TOTW_CRON_SCHEDULE || "0 21 * * 0"
const MIN_GAMES_PLAYED = Number(process.env.TOTW_MIN_GAMES_PLAYED) || 5
const MIN_GAMES_FLOOR = Number(process.env.TOTW_MIN_GAMES_FLOOR) || 2
const MIN_GAMES_GOALKEEPER = Number(process.env.TOTW_MIN_GAMES_GOALKEEPER) || 1

const TOTW_SLOTS = {
    goalkeeper: 1,
    defender: 1,
    midfielder: 1,
    forward: 1
}

const POSITION_ORDER = ['goalkeeper', 'defender', 'forward', 'midfielder'] as const

export const getWeekRangeFromKey = (weekKey: string) => {
    const [yearStr, weekStr] = weekKey.split("-")
    const year = Number(yearStr)
    const week = Number(weekStr)

    const simple = new Date(Date.UTC(year, 0, 1 + (week - 1) * 7))
    const madridDate = toZonedTime(simple, TIMEZONE)

    const weekEndISO = endOfISOWeek(madridDate)

    const interval = CronExpressionParser.parse(TOTW_CRON_SCHEDULE, {
        currentDate: weekEndISO,
        tz: TIMEZONE
    } as any);

    const end = interval.prev().toDate()
    const start = interval.prev().toDate()

    return { start, end }
}

class RecalculateWithLowerMinGamesError extends Error {
    constructor() {
        super("Need to recalculate with lower min games");
        this.name = "RecalculateWithLowerMinGamesError";
    }
}

const getTopPlayersByPosition = async (
    weekStart: number,
    weekEnd: number,
    position: string,
    limit: number,
    excludedPlayers: string[],
    descOrder: boolean,
    minGames: number = MIN_GAMES_PLAYED,
    fetchExtra: number = 3,
): Promise<ITOTWPlayer[]> => {
    return MatchModel.aggregate([
        {
            // Los partidos nulos no cuentan
            $match: { timestamp: { $gte: weekStart, $lte: weekEnd }, voided: { $ne: true } }
        },
        {
            $addFields: {
                clubPlayers: {
                    $cond: [{ $eq: ['$localTeam', true] }, '$localClub.players', '$awayClub.players']
                }
            }
        },
        { $unwind: '$clubPlayers' },
        {
            $match: {
                'clubPlayers.position': position,
                // Mismo criterio que countsForPlayerStats: al menos 15' en el partido
                'clubPlayers.secondsPlayed': { $gte: MIN_SECONDS_PLAYED }
            }
        },
        {
            $group: {
                _id: '$clubPlayers.playerId',
                playerName: { $last: '$clubPlayers.playerName' },
                avgRating: { $avg: '$clubPlayers.rating' },
                gamesPlayed: { $sum: 1 },
                position: { $last: '$clubPlayers.position' },
                secondsPlayed: { $sum: '$clubPlayers.secondsPlayed' },
                shots: { $sum: '$clubPlayers.shots' },
                goals: { $sum: '$clubPlayers.goals' },
                assists: { $sum: '$clubPlayers.assists' },
                redCards: { $sum: '$clubPlayers.redCards' },
                goalsConceded: { $sum: '$clubPlayers.goalsConceded' },
                cleanSheets: { $sum: { $cond: ['$clubPlayers.cleanSheet', 1, 0] } },
                manOfTheMatch: { $sum: { $cond: ['$clubPlayers.manOfTheMatch', 1, 0] } },
                saves: { $sum: '$clubPlayers.saves' },
                passesMade: { $sum: '$clubPlayers.passesMade' },
                passesSuccess: { $sum: '$clubPlayers.passesSuccess' },
                tacklesMade: { $sum: '$clubPlayers.tacklesMade' },
                tacklesSuccess: { $sum: '$clubPlayers.tacklesSuccess' },
            }
        },
        {
            $match: {
                gamesPlayed: { $gte: minGames },
                _id: { $nin: excludedPlayers },
            }
        },
        {
            $addFields: {
                minutesPlayed: { $round: [{ $divide: ['$secondsPlayed', 60] }, 0] },
                shotAccuracy: {
                    $round: [{
                        $multiply: [
                            { $cond: [{ $gt: ['$shots', 0] }, { $divide: ['$goals', '$shots'] }, 0] },
                            100
                        ]
                    }, 2]
                },
                passAccuracy: {
                    $round: [{
                        $multiply: [
                            { $cond: [{ $gt: ['$passesMade', 0] }, { $divide: ['$passesSuccess', '$passesMade'] }, 0] },
                            100
                        ]
                    }, 2]
                },
                tackleAccuracy: {
                    $round: [{
                        $multiply: [
                            { $cond: [{ $gt: ['$tacklesMade', 0] }, { $divide: ['$tacklesSuccess', '$tacklesMade'] }, 0] },
                            100
                        ]
                    }, 2]
                }
            }
        },
        {
            $sort: {
                avgRating: descOrder ? -1 : 1,
                manOfTheMatch: descOrder ? -1 : 1,
                gamesPlayed: descOrder ? -1 : 1,
                minutesPlayed: -1,
                goals: descOrder ? -1 : 1,
            }
        },
        { $limit: limit + fetchExtra },
        {
            $project: {
                _id: 0,
                playerId: '$_id',
                playerName: 1,
                avgRating: { $round: ['$avgRating', 2] },
                gamesPlayed: 1,
                minutesPlayed: 1,
                position: 1,
                shots: 1,
                goals: 1,
                shotAccuracy: 1,
                assists: 1,
                redCards: 1,
                goalsConceded: 1,
                manOfTheMatch: 1,
                cleanSheets: 1,
                saves: 1,
                passesMade: 1,
                passesSuccess: 1,
                passAccuracy: 1,
                tacklesMade: 1,
                tacklesSuccess: 1,
                tackleAccuracy: 1,
            }
        }
    ])
}

const fillPositionSlot = async (
    weekStart: number,
    weekEnd: number,
    position: string,
    limit: number,
    hardExcluded: string[],
    softExcluded: string[],
    descOrder: boolean,
    minGames: number,
    isFloor: boolean,
    allowHardExcludedFallback: boolean = isFloor // <-- nuevo, por defecto mantiene el comportamiento actual
): Promise<ITOTWPlayer[]> => {

    const label = `${position} (${descOrder ? 'best' : 'worst'})`

    const phases = [
        { excluded: [...hardExcluded, ...softExcluded], desc: 'ideales' },
        { excluded: [...hardExcluded], desc: 'sin softExcluded' },
    ]

    if (allowHardExcludedFallback) { // <-- antes era "if (isFloor)"
        phases.push({ excluded: [], desc: 'último recurso' })
    }

    for (const [i, phase] of phases.entries()) {
        const candidates = await getTopPlayersByPosition(
            weekStart, weekEnd, position, limit,
            phase.excluded, descOrder, minGames
        )

        const players = candidates.slice(0, limit)

        if (i > 0 && players.length > 0) {
            console.warn(`[TOTW] ${label} — fase ${i + 1} (${phase.desc}): ${players.length}/${limit}`)
        }

        if (players.length === limit) return players

        if (i === phases.length - 1) {
            if (!isFloor) {
                console.warn(`[TOTW] ${label} — no hay suficientes con minGames=${minGames}, pidiendo recalcular`)
                throw new RecalculateWithLowerMinGamesError()
            } else {
                if (players.length > 0) {
                    console.warn(`[TOTW] ${label} — slot incompleto: ${players.length}/${limit}`)
                } else {
                    console.warn(`[TOTW] ${label} — sin candidatos disponibles`)
                }
                return players
            }
        }
    }

    return []
}

interface ExcludedProfile {
    playerId: string;
    position: string;
}

const buildTeam = async (
    weekStart: number,
    weekEnd: number,
    descOrder: boolean,
    minGames: number,
    isFloor: boolean,
    hardExcludedProfiles: ExcludedProfile[] = [],
): Promise<ITOTWPlayer[]> => {
    const team: ITOTWPlayer[] = []
    const softSelected: string[] = []

    for (const position of POSITION_ORDER) {
        const hardExclThisSlot = hardExcludedProfiles
            .filter(p => p.position === position)
            .map(p => p.playerId)

        const isGoalkeeper = position === 'goalkeeper'

        const players = await fillPositionSlot(
            weekStart, weekEnd, position, TOTW_SLOTS[position],
            hardExclThisSlot, softSelected, descOrder,
            isGoalkeeper ? MIN_GAMES_GOALKEEPER : minGames,
            isGoalkeeper ? true : isFloor,
            isGoalkeeper ? false : undefined
        )
        players.forEach(p => softSelected.push(p.playerId))
        team.push(...players)
    }

    return team
}

const addTOTWAppearances = async (players: ITOTWPlayer[],
    isoWeek: string, type: "best" | "worst" = "best") => {
    if (!players.length) return

    const uniquePlayers = [];
    const seen = new Set();
    for (const p of players) {
        if (!seen.has(p.playerId)) {
            seen.add(p.playerId);
            uniquePlayers.push(p);
        }
    }

    const docs = uniquePlayers.map(p => ({
        playerId: p.playerId,
        playerName: p.playerName,
        position: p.position,
        rating: p.avgRating,
        isoWeek: isoWeek,
        type
    }))

    try {
        await MemberTotwAppearancesModel.insertMany(docs, { ordered: false })
    } catch (error: any) {
        if (error.code !== 11000) {
            throw error;
        }
    }
}

/**
 * Calcula y guarda el TOTW de una semana (aaaa-ss).
 * - `weekNumber`: el que tenía si se está regenerando (si no, el siguiente).
 * - `announce`: publicar `totw.new` (el bot lo anuncia en Discord). Al regenerar, por defecto no.
 */
export const calculateAndSaveTOTW = async (weekKey: string, opts: { weekNumber?: number; announce?: boolean } = {}): Promise<{ saved: boolean; best: number; worst: number; weekNumber?: number }> => {
    const { start, end } = getWeekRangeFromKey(weekKey)
    const weekStart = Math.floor(start.getTime() / 1000)
    const weekEnd = Math.floor(end.getTime() / 1000)

    let bestPlayers: ITOTWPlayer[] = []
    let worstPlayers: ITOTWPlayer[] = []
    let hardExcludedProfiles: ExcludedProfile[] = []

    try {
        bestPlayers = await buildTeam(weekStart, weekEnd, true, MIN_GAMES_PLAYED, false)
        hardExcludedProfiles = bestPlayers.map(p => ({
            playerId: p.playerId,
            position: p.position,
        }))
        worstPlayers = await buildTeam(weekStart, weekEnd, false, MIN_GAMES_PLAYED, false, hardExcludedProfiles)
    } catch (error) {
        if (error instanceof RecalculateWithLowerMinGamesError) {
            console.warn(`[TOTW] Reiniciando calculo con minGames=${MIN_GAMES_FLOOR}`)
            bestPlayers = await buildTeam(weekStart, weekEnd, true, MIN_GAMES_FLOOR, true)
            hardExcludedProfiles = bestPlayers.map(p => ({
                playerId: p.playerId,
                position: p.position,
            }))
            worstPlayers = await buildTeam(weekStart, weekEnd, false, MIN_GAMES_FLOOR, true, hardExcludedProfiles)
        } else {
            throw error
        }
    }

    // Solo skip si no hay absolutamente nada
    if (!bestPlayers.length && !worstPlayers.length) {
        console.info('[TOTW] No matches found for week', weekKey, '— skipping')
        return { saved: false, best: 0, worst: 0 }
    }

    // Aviso si algún equipo quedó incompleto pero guardamos igual
    const totalSlots = Object.values(TOTW_SLOTS).reduce((a, b) => a + b, 0)
    if (bestPlayers.length < totalSlots || worstPlayers.length < totalSlots) {
        console.warn(
            `[TOTW] Semana incompleta — best=${bestPlayers.length}/${totalSlots}`,
            `worst=${worstPlayers.length}/${totalSlots}`,
            '— guardando igualmente'
        )
    }

    const weekNumber = opts.weekNumber ?? (await TOTWModel.countDocuments()) + 1
    const totw = await TOTWModel.create({ weekNumber, weekIso: weekKey, bestPlayers, worstPlayers })
    await addTOTWAppearances(bestPlayers, weekKey, 'best')
    await addTOTWAppearances(worstPlayers, weekKey, 'worst')

    const affected = [...new Map([...bestPlayers, ...worstPlayers].map(p => [p.playerId, { playerId: p.playerId, playerName: p.playerName }])).values()]
    await processTOTWAchievements(affected)
    if (opts.announce !== false) {
        await getTOTWProducer().publish(totw.toObject())
        // A cada jugador vinculado del equipo de la semana (campana y push)
        await publishTotwNotifications(totw.toObject())
    }

    console.info('[TOTW] Created successfully — week', weekNumber, `(${weekKey})`)
    return { saved: true, best: bestPlayers.length, worst: worstPlayers.length, weekNumber }
}