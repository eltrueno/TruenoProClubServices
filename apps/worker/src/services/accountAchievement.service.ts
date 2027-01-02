import { ACCOUNT_ACHIEVEMENT_DEFINITIONS, accountMetrics, levelFor, levelRank, type AccountInfo, type IAccountAchievementUnlocked, type IPlayerClubTotals, type ISubSpan, type LevelKey } from "@trueno-proclub-services/shared"

export { accountMetrics, type AccountInfo }
import {
    AccountAchievementUnlockedModel, AchievementDefinitionModel, AchievementProgressModel, AchievementUnlockedModel,
    PlayerClubTotalsModel, PlayerIdentityModel, PlayerStatsFriendlyModel, PlayerStatsOfficialModel, TotmModel
} from "@trueno-proclub-services/shared/models"
import { evaluateAchievements } from "./achievement.service.js"
import { publishLevelUps } from "./notifyEvents.js"

/**
 * Logros de cuenta (comunes a todos los clubes, solo para cuentas vinculadas a su jugador).
 *
 * Cada club tiene su base y su worker, y ninguno ve los datos del otro. Para sumar "entre
 * clubes" cada worker deja en la base compartida un resumen de sus jugadores
 * (`player_club_totals`) y los logros se evalúan con la suma de esos resúmenes más los datos
 * de la cuenta, que se piden al auth con un token de API (`AUTH_API_TOKEN`).
 *
 * Solo se añaden desbloqueos, nunca se quitan: un logro de cuenta no se pierde. Por eso da
 * igual que lo evalúen los workers de dos clubes a la vez (índice único) o que el auth no
 * responda una vez (se evalúa lo que se pueda y el resto, a la siguiente).
 */

const AUTH_URL = () => (process.env.AUTH_URL || "https://auth.casemuro.stream").replace(/\/+$/, "")
const AUTH_API_TOKEN = () => process.env.AUTH_API_TOKEN || ""
/** Máximo de cuentas por petición al auth */
const CHUNK = 100

// ---------------------------------------------------------------------------------------
// Resumen de este club en la base compartida
// ---------------------------------------------------------------------------------------

/** Deja en la base compartida lo que lleva cada jugador en ESTE club (partidos, goles, logros…) */
export async function refreshClubTotals(clubId: number): Promise<number> {
    const group = { $group: { _id: "$playerId", gamesPlayed: { $sum: "$gamesPlayed" }, wins: { $sum: "$wins" }, goals: { $sum: "$goals" }, assists: { $sum: "$assists" } } }
    type Row = { _id: string, gamesPlayed: number, wins: number, goals: number, assists: number }
    const [official, friendly, unlocks, definitions, progress] = await Promise.all([
        PlayerStatsOfficialModel.aggregate<Row>([group]),
        PlayerStatsFriendlyModel.aggregate<Row>([group]),
        AchievementUnlockedModel.find({}, { playerId: 1, achievementId: 1 }).lean(),
        AchievementDefinitionModel.find({}, { points: 1 }).lean(),
        AchievementProgressModel.find({}, { playerId: 1, day: 1 }).lean(),
    ])

    const totals = new Map<string, Omit<IPlayerClubTotals, "updatedAt">>()
    const of = (playerId: string) => {
        let t = totals.get(playerId)
        if (!t) {
            t = { playerId, clubId, gamesPlayed: 0, wins: 0, goals: 0, assists: 0, lastDay: null, achievements: 0, points: 0 }
            totals.set(playerId, t)
        }
        return t
    }
    for (const row of [...official, ...friendly]) {
        const t = of(row._id)
        t.gamesPlayed += row.gamesPlayed || 0
        t.wins += row.wins || 0
        t.goals += row.goals || 0
        t.assists += row.assists || 0
    }
    const pointsOf = new Map(definitions.map((d) => [String(d._id), Number(d.points) || 0]))
    for (const u of unlocks) {
        const t = of(u.playerId)
        t.achievements += 1
        t.points += pointsOf.get(u.achievementId) ?? 0
    }
    for (const p of progress) of(p.playerId).lastDay = p.day ?? null

    const rows = [...totals.values()]
    if (rows.length > 0) {
        await PlayerClubTotalsModel.bulkWrite(rows.map((row) => ({
            updateOne: { filter: { playerId: row.playerId, clubId }, update: { $set: row }, upsert: true }
        })))
    }
    // Quien ya no tiene nada en este club (p. ej. tras un recálculo) deja de contar
    await PlayerClubTotalsModel.deleteMany({ clubId, playerId: { $nin: rows.map((r) => r.playerId) } })
    return rows.length
}

// ---------------------------------------------------------------------------------------
// Métricas de una cuenta
// ---------------------------------------------------------------------------------------

// ---------------------------------------------------------------------------------------
// Evaluación
// ---------------------------------------------------------------------------------------

let warnedNoToken = false

/** Cuentas del auth por id. null si no hay token o no responde (se sigue sin los datos de cuenta) */
async function fetchAccounts(userIds: string[]): Promise<Map<string, AccountInfo> | null> {
    const token = AUTH_API_TOKEN()
    if (!token) {
        if (!warnedNoToken) {
            console.warn("[Account achievements] Falta AUTH_API_TOKEN: no se evalúan los logros que dependen de la cuenta (Discord, follow, sub…), solo los de juego")
            warnedNoToken = true
        }
        return null
    }
    try {
        const accounts = new Map<string, AccountInfo>()
        for (let i = 0; i < userIds.length; i += CHUNK) {
            const res = await fetch(`${AUTH_URL()}/api/v1/accounts?ids=${userIds.slice(i, i + CHUNK).join(",")}`, {
                headers: { authorization: `Bearer ${token}` },
                signal: AbortSignal.timeout(10_000),
            })
            if (!res.ok) throw new Error(`HTTP ${res.status}`)
            const body = (await res.json()) as { data?: AccountInfo[] }
            for (const a of body.data ?? []) accounts.set(a.id, a)
        }
        return accounts
    } catch (err) {
        console.warn("[Account achievements] El auth no responde, se evalúan solo los logros de juego:", err instanceof Error ? err.message : err)
        return null
    }
}

/**
 * Evalúa los logros de cuenta de todas las cuentas vinculadas a un jugador y guarda los
 * nuevos. `getAccounts` se puede sustituir en los tests. Devuelve cuántos ha desbloqueado.
 */
export async function evaluateAccountAchievements(getAccounts: typeof fetchAccounts = fetchAccounts, now = new Date()): Promise<number> {
    const identities = (await PlayerIdentityModel.find({ userId: { $type: "string" } }, { _id: 0, playerId: 1, userId: 1, sub: 1, style: 1, steps: 1 }).lean())
        .flatMap((i) => (i.userId ? [{ ...i, userId: i.userId }] : []))
    if (identities.length === 0) return 0

    const [accounts, totals, unlocked, totms] = await Promise.all([
        getAccounts(identities.map((i) => i.userId)),
        PlayerClubTotalsModel.find({ playerId: { $in: identities.map((i) => i.playerId) } }).lean(),
        AccountAchievementUnlockedModel.find({ userId: { $in: identities.map((i) => i.userId) } }, { userId: 1, achievementId: 1, reached: 1, unlockedAt: 1 }).lean(),
        TotmModel.find({ closedAt: { $ne: null } }, { _id: 0, "eleven.playerId": 1 }).lean(),
    ])
    if (accounts) await syncSubs(identities, accounts, unlocked, now)

    const newUnlocks: IAccountAchievementUnlocked[] = []
    for (const identity of identities) {
        const { playerId, userId } = identity
        // El auth ha respondido y la cuenta no existe (borrada): no se le da nada
        if (accounts && !accounts.has(userId)) continue

        const metrics = accountMetrics(accounts?.get(userId) ?? null, totals.filter((t) => t.playerId === playerId), now, identity, totms.filter((t) => t.eleven.some((p) => p.playerId === playerId)).length)
        const mine = unlocked.filter((u) => u.userId === userId)
        for (const { unlock } of evaluateAchievements(ACCOUNT_ACHIEVEMENT_DEFINITIONS, mine, { cumulative: metrics }, { playerId, playerName: "", unlockedAt: now })) {
            newUnlocks.push({ userId, playerId, achievementId: unlock.achievementId, reached: unlock.reached, unlockedAt: now })
        }
    }

    for (const unlock of newUnlocks) {
        await AccountAchievementUnlockedModel.updateOne(
            { userId: unlock.userId, achievementId: unlock.achievementId, reached: unlock.reached },
            { $setOnInsert: unlock },
            { upsert: true }
        )
    }
    if (newUnlocks.length > 0) console.info(`[Account achievements] ${newUnlocks.length} nuevos (${[...new Set(newUnlocks.map((u) => u.userId))].length} cuentas)`)
    return newUnlocks.length
}

interface LinkedPlayer { playerId: string; userId: string; sub?: ISubSpan | null }

/**
 * Apunta en el jugador si su cuenta es sub ahora y desde cuándo (de ahí salen el fondo y el título de sub). Al
 * dejarlo, o si retira el permiso de Twitch (`twitchNeedsReauth`), se guardan los días que llevaba y vuelve a
 * contar si vuelve. Twitch no dice cuántos meses lleva: quien ya lo era cuenta desde que consiguió el logro.
 * El filtro lleva lo que había: si lo miran dos workers a la vez, solo escribe uno.
 */
async function syncSubs(players: LinkedPlayer[], accounts: Map<string, AccountInfo>, unlocked: Pick<IAccountAchievementUnlocked, "userId" | "achievementId" | "unlockedAt">[], now: Date) {
    for (const { playerId, userId, sub } of players) {
        const account = accounts.get(userId)
        const isSub = !!account?.twitchSub && !account.twitchNeedsReauth
        const known = sub?.userId === userId ? sub : null
        if (isSub === !!known?.since) continue
        let next: ISubSpan
        if (isSub) {
            const first = known ? null : unlocked.find((u) => u.userId === userId && u.achievementId === "account_sub")?.unlockedAt
            next = { userId, since: first ?? now, days: known?.days ?? 0 }
        } else {
            next = { userId, since: null, days: known!.days + Math.max(0, now.getTime() - new Date(known!.since!).getTime()) / 86_400_000 }
        }
        await PlayerIdentityModel.updateOne({ playerId, userId, "sub.since": sub?.since ?? null }, { $set: { sub: next } })
    }
}

export interface LevelUp { userId: string; playerId: string; level: LevelKey; points: number }

/**
 * Jugadores vinculados que han llegado a un nivel del que aún no se les ha avisado. La primera vez que se
 * mira a uno solo se apunta el que tiene. Si le bajan los CasePuntos (un recálculo), lo apuntado no baja: no
 * se le avisa dos veces de lo mismo. El que gana la escritura es quien avisa, aunque lo miren dos workers a la vez.
 */
export async function takeLevelUps(): Promise<LevelUp[]> {
    const identities = await PlayerIdentityModel.find({ userId: { $type: "string" } }, { _id: 0, playerId: 1, userId: 1, notifiedLevel: 1 }).lean()
    if (identities.length === 0) return []
    const [totals, unlocked] = await Promise.all([
        PlayerClubTotalsModel.find({ playerId: { $in: identities.map((i) => i.playerId) } }, { _id: 0, playerId: 1, points: 1 }).lean(),
        AccountAchievementUnlockedModel.find({ userId: { $in: identities.map((i) => i.userId!) } }, { _id: 0, userId: 1, achievementId: 1 }).lean(),
    ])
    const accountPoints = new Map(ACCOUNT_ACHIEVEMENT_DEFINITIONS.map((d) => [d._id, d.points]))
    const points = new Map<string, number>()
    const add = (key: string, n: number) => points.set(key, (points.get(key) ?? 0) + n)
    for (const t of totals) add(`p:${t.playerId}`, t.points ?? 0)
    for (const u of unlocked) add(`u:${u.userId}`, accountPoints.get(u.achievementId) ?? 0)

    const ups: LevelUp[] = []
    for (const { playerId, userId, notifiedLevel } of identities) {
        const total = (points.get(`p:${playerId}`) ?? 0) + (points.get(`u:${userId}`) ?? 0)
        const level = levelFor(total).key
        if (notifiedLevel && levelRank(level) <= levelRank(notifiedLevel)) continue
        const { modifiedCount } = await PlayerIdentityModel.updateOne({ playerId, userId, notifiedLevel: notifiedLevel ?? null }, { $set: { notifiedLevel: level } })
        if (modifiedCount && notifiedLevel) ups.push({ userId: userId!, playerId, level, points: total })
    }
    return ups
}

/**
 * Lo que se hace al arrancar y después de cada sincronización: resumen de este club a la
 * base compartida, logros de cuenta y avisos de nivel. No tumba nada si falla (p. ej. sin permisos en la base
 * compartida): se avisa y se reintenta en la siguiente.
 */
export async function syncAccountAchievements(clubId: number): Promise<void> {
    try {
        await refreshClubTotals(clubId)
        await evaluateAccountAchievements()
        await publishLevelUps(await takeLevelUps())
    } catch (err) {
        console.error("[Account achievements] Error:", err instanceof Error ? err.message : err)
    }
}
