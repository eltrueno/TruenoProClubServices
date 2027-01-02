import {
    buildTotm, dueTotms, isTotmPeriod, teaseTotm, totmClosesAt, totmOpensAt, totmPeriod, totmScheduleOf, withTotmSchedule,
    type Derby, type ITotm, type ITotmAppearance, type ITotmOverview, type ITotmScheduleInfo, type TotmSchedule, type TotmDocument, type TotmResult
} from "@trueno-proclub-services/shared"
import { DerbyModel, TotmModel, hiddenPlayerIds, loadTotmSchedules, saveTotmSchedules } from "@trueno-proclub-services/shared/models"
import { getFaces } from "./monthAward.service.js"

/**
 * El TOTM del derbi (shared/totm.ts). Está en la base compartida, así que el api de cualquier club responde lo mismo.
 * Los publicados los guarda el worker; el del mes que se está jugando se calcula aquí con los derbis que lleva.
 */

const iso = (ms: number) => new Date(ms).toISOString()
type Saved = TotmResult & Pick<TotmDocument, "closedAt"> & { secret?: number }

/** Con la foto y el aspecto de cada uno. La cara B, sin los ocultos (en el once siguen, sin nombre: middleware/hidePlayers) */
async function dress(totms: readonly Saved[]): Promise<ITotm[]> {
    const [hidden, face] = await Promise.all([hiddenPlayerIds(), getFaces([...new Set(totms.flatMap((t) => [...t.eleven, ...t.jokes]).map((p) => p.playerId))])])
    return totms.map(({ period, score, draws, matches, minGames, eleven, star, jokes, closedAt, secret = 0 }) => ({
        period, score, draws, matches, minGames, star, secret, closedAt: closedAt && new Date(closedAt).toISOString(),
        eleven: eleven.map((p) => ({ ...p, ...face(p.playerId) })),
        jokes: jokes.filter((j) => !hidden.has(j.playerId)).map((j) => ({ ...j, ...face(j.playerId) })),
    }))
}

/** El del mes en juego: solo el adelanto. Se recorta aquí y no en la web, que el api es público */
async function running(period: string): Promise<Saved> {
    const [derbies, hidden] = await Promise.all([DerbyModel.find({ period }, { _id: 0 }).lean<Derby[]>(), hiddenPlayerIds()])
    return { ...teaseTotm(buildTotm(period, derbies, hidden), hidden), closedAt: null }
}

export async function computeTotms(now = new Date()): Promise<ITotmOverview> {
    const schedules = await loadTotmSchedules()
    const period = totmPeriod(now, schedules), [due] = dueTotms(now, schedules)
    const [current, latest, closed] = await Promise.all([
        running(period),
        TotmModel.findOne({ closedAt: { $ne: null } }, { _id: 0 }).sort({ period: -1 }).lean(),
        TotmModel.find({ closedAt: { $ne: null } }, { _id: 0, period: 1, star: 1, "eleven.playerId": 1, "eleven.playerName": 1 }).sort({ period: -1 }).lean(),
    ])
    const months = closed.map((t) => ({ period: t.period, star: t.eleven.find((p) => p.playerId === t.star) ?? null }))
    const [[totm, last], face] = await Promise.all([dress(latest ? [current, latest] : [current]), getFaces(months.flatMap((m) => m.star?.playerId ?? []))])
    return {
        now: { period, opensAt: iso(totmOpensAt(period, schedules)), closesAt: iso(totmClosesAt(period, schedules)), totm: totm! },
        counting: due && !closed.some((t) => t.period === due) ? due : null,
        latest: last ?? null,
        months: months.map((m) => ({ period: m.period, star: m.star && { playerId: m.star.playerId, playerName: m.star.playerName, imageUrl: face(m.star.playerId).imageUrl } })),
    }
}

/** El de un mes: publicado o, si es el de ahora, su adelanto. null si no existe */
export async function computeTotm(period: string, now = new Date()): Promise<ITotm | null> {
    if (!isTotmPeriod(period)) return null
    const found = await TotmModel.findOne({ period, closedAt: { $ne: null } }, { _id: 0 }).lean() ?? (period === totmPeriod(now, await loadTotmSchedules()) ? await running(period) : null)
    return found && (await dress([found]))[0]!
}

// Como mucho cada medio minuto: se calcula con todos los derbis del mes
const TTL = 30_000
const cache = new Map<string, { at: number; value: Promise<unknown> }>()
export const clearTotmCache = () => cache.clear()
function cached<T>(key: string, make: () => Promise<T>): Promise<T> {
    const found = cache.get(key)
    if (found && Date.now() - found.at < TTL) return found.value as Promise<T>
    const entry = { at: Date.now(), value: make() }
    entry.value.catch(() => { if (cache.get(key) === entry) cache.delete(key) })
    cache.set(key, entry)
    return entry.value
}
export const getTotms = (): Promise<ITotmOverview> => cached("all", computeTotms)
/** Lo que no es un mes, sin guardar: la clave viene en la dirección */
export const getTotm = (period: string): Promise<ITotm | null> => (isTotmPeriod(period) ? cached(period, () => computeTotm(period)) : Promise.resolve(null))

/** Cuándo sale el que se está jugando (panel de admin) */
export async function getSchedule(now = new Date()): Promise<ITotmScheduleInfo> {
    const changes = [...await loadTotmSchedules()], period = totmPeriod(now, changes)
    return { period, schedule: totmScheduleOf(period, changes), closesAt: iso(totmClosesAt(period, changes)), changes }
}
/** Lo cambia desde el mes en juego. null si así ya tendría que haber salido o está al caer: no se toca nada */
export async function setSchedule(schedule: TotmSchedule, updatedBy: string | null, now = new Date()): Promise<ITotmScheduleInfo | null> {
    const changes = withTotmSchedule(schedule, await loadTotmSchedules(), now)
    if (!changes) return null
    await saveTotmSchedules(changes, updatedBy)
    clearTotmCache()
    return getSchedule(now)
}

/** En los que ha salido un jugador, del último al primero. Si la base compartida no responde, ninguno: la ficha sale igual */
export async function getAppearances(playerId: string): Promise<ITotmAppearance[]> {
    try {
        const totms = await TotmModel.find({ "eleven.playerId": playerId, closedAt: { $ne: null } }, { _id: 0, period: 1, star: 1, eleven: { $elemMatch: { playerId } } }).sort({ period: -1 }).lean()
        return totms.flatMap(({ period, star, eleven }) => eleven.map((p) => ({ period, position: p.position, rating: p.stats.rating, games: p.stats.games, star: star === playerId })))
    } catch (err) {
        console.warn("[TOTM] Base compartida no disponible, se sirve la ficha sin sus onces:", err instanceof Error ? err.message : err)
        return []
    }
}
