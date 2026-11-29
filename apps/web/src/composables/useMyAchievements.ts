import { computed, ref, watch } from "vue"
import { notifySettingsOf, type IAchievementDefinition, type INotifySettings, type IPlayerProfile, type LiveEvent } from "@trueno-proclub-services/shared"
import { CLUB } from "@/config/club"
import { tpcsApi } from "@/lib/api"
import ClubMatchEntity from "@/model/match/ClubMatchEntity"
import { activeStreaks, endedStreaks, type EndedStreak, type Streak, type StreakMatch } from "@/lib/myStreaks"
import { useAuth } from "./useAuth"
import { onLiveEvent } from "./useLiveEvents"

/**
 * Tus logros y tus rachas en este club, para la campana de la cuenta:
 * - los últimos logros, de tu ficha (`GET /members/:playerId`, con fecha y definición): también los
 *   que llegaron mientras no estabas;
 * - las rachas que llevas en marcha y las que ha cortado tu último partido (lib/myStreaks), de tus
 *   últimos partidos.
 *
 * Se pide una vez por visita y cuando la página ya está quieta (no compite con lo que se ve al entrar).
 * Después, **en directo se actualiza con el propio evento, sin pedir nada**: un partido nuevo en el
 * que jugaste entra en tus rachas tal cual llega (`match.new` trae resultado, goles, asistencias, MVP
 * y si te cuenta) y un logro tuyo entra en la lista (`achievement` trae nombre, icono y fecha). Solo
 * un logro oculto obliga a pedir la ficha (el evento público no trae su nombre).
 *
 * - las rachas del equipo (en marcha y cortadas), de los últimos partidos del club, si las has
 *   activado en tu cuenta (accounts › Notificaciones; por defecto sí): solo entonces se piden.
 *
 * Qué sale lo decide tu cuenta (`notifyAchievements`, `notifyStreaks`, `notifyTeamStreaks`).
 *
 * «Sin ver»: logros conseguidos, rachas que han crecido y rachas cortadas después de la última vez
 * que abriste la campana. La primera vez empieza con todo visto. Estado de módulo: lo comparten las
 * islas y sigue al cambiar de página.
 */

type Unlocked = IPlayerProfile["achievements"][number]
export interface MyAchievement {
    id: string
    at: number
    name: string
    rarity: NonNullable<Unlocked["definition"]>["rarity"]
    points: number
    reached: number | null
    /** lo que hace falta para el icono */
    def: Pick<IAchievementDefinition, "category" | "icon"> | null
}

/** Partidos tuyos que se miran para las rachas (de sobra para cualquier racha razonable) */
const STREAK_WINDOW = 40
/** Partidos del club para las rachas del equipo (solo resultados: victorias y sin perder) */
const TEAM_WINDOW = 30

const list = ref<MyAchievement[]>([])
const matches = ref<StreakMatch[]>([])
const teamMatches = ref<StreakMatch[]>([])
let teamLoaded = false
const seenAt = ref(0)
let loadedFor: string | null = null
let liveOn = false

/** «Visto hasta» de la campana, por cuenta y club (en este navegador) */
const seenKey = (userId: string) => `bell:${CLUB.id}:${userId}:seen`
let seenFor: string | null = null

/** Al entrar con una cuenta: hasta cuándo ha visto; la primera vez, todo visto */
function initSeen(userId: string) {
    if (seenFor === userId) return
    seenFor = userId
    let seen: number | null = null
    try { seen = Number(localStorage.getItem(seenKey(userId))) || null } catch { /* sin almacenamiento */ }
    seenAt.value = seen ?? Date.now()
    if (seen === null) markSeen()
}

/** Cuando el navegador esté libre (o al poco, si no sabe decirlo) */
const whenIdle = (fn: () => void) => {
    if ("requestIdleCallback" in window) window.requestIdleCallback(fn, { timeout: 3000 })
    else setTimeout(fn, 1200)
}

async function loadProfile(playerId: string) {
    try {
        const p = await tpcsApi.members.getProfile(playerId)
        if (loadedFor !== playerId) return
        list.value = p.achievements
            .filter((a) => a.definition)
            .map((a) => ({
                id: `${a.achievementId}:${a.reached ?? ""}`,
                at: new Date(a.unlockedAt).getTime(),
                name: a.definition!.name,
                rarity: a.definition!.rarity,
                points: a.definition!.points,
                reached: a.reached ?? null,
                def: a.definition!,
            }))
            .sort((a, b) => b.at - a.at)
    } catch (e) {
        console.warn("[useMyAchievements] ficha", e)
    }
}

async function loadMatches(playerId: string) {
    try {
        const raw = await tpcsApi.matches.getByPlayer(playerId, STREAK_WINDOW)
        if (loadedFor !== playerId) return
        matches.value = raw.flatMap((r) => {
            const m = new ClubMatchEntity(r)
            if (!m.counts) return []
            const p = m.ourClub?.players.find((x) => x.playerId === playerId)
            if (!p?.played) return []
            return [{ timestamp: m.timestamp, result: m.result, goals: p.goals || 0, assists: p.assists || 0, mvp: !!p.manOfTheMatch }]
        })
    } catch (e) {
        console.warn("[useMyAchievements] partidos", e)
    }
}

/** Del equipo solo cuentan victorias y sin perder (goles, asistencias y MVP a cero) */
const teamRow = (timestamp: number, result: StreakMatch["result"]): StreakMatch => ({ timestamp, result, goals: 0, assists: 0, mvp: false })

async function loadTeam() {
    if (teamLoaded) return
    teamLoaded = true
    try {
        const raw = await tpcsApi.matches.getLatest(TEAM_WINDOW)
        teamMatches.value = raw.filter((m) => !m.voided).map((m) => teamRow(m.timestamp, m.result))
    } catch (e) {
        teamLoaded = false
        console.warn("[useMyAchievements] partidos del club", e)
    }
}

function start(playerId: string) {
    loadedFor = playerId
    list.value = []
    matches.value = []
    whenIdle(() => { void loadProfile(playerId); void loadMatches(playerId) })
}

/** En directo, con lo que trae el evento */
function onLive(e: LiveEvent) {
    const me = loadedFor
    if (e.club !== CLUB.id) return
    // El del equipo, con cualquiera que juegue (si se están siguiendo)
    if (e.type === "match.new" && teamLoaded && !teamMatches.value.some((m) => m.timestamp === e.match.timestamp)) {
        teamMatches.value = [teamRow(e.match.timestamp, e.match.result), ...teamMatches.value]
    }
    if (!me) return
    if (e.type === "match.new") {
        const p = e.match.players.find((x) => x.playerId === me)
        if (!p || p.counts === false) return
        if (matches.value.some((m) => m.timestamp === e.match.timestamp)) return
        matches.value = [{ timestamp: e.match.timestamp, result: e.match.result, goals: p.goals, assists: p.assists, mvp: p.manOfTheMatch }, ...matches.value]
    } else if (e.type === "achievement" && e.playerId === me) {
        // Oculto (sin nombre en el evento público) o de un notifier antiguo: se pide la ficha
        if (!e.name || !e.category) return void loadProfile(me)
        const item: MyAchievement = {
            id: `${e.achievementId}:${e.reached ?? ""}`,
            at: e.at ? new Date(e.at).getTime() : Date.now(),
            name: e.name, rarity: e.rarity, points: e.points, reached: e.reached,
            def: { category: e.category, icon: e.icon ?? undefined },
        }
        list.value = [item, ...list.value.filter((a) => a.id !== item.id)]
    }
}

function markSeen() {
    if (!seenFor) return
    seenAt.value = Math.max(Date.now(), list.value[0]?.at ?? 0)
    try { localStorage.setItem(seenKey(seenFor), String(seenAt.value)) } catch { /* nada */ }
}

export function useMyAchievements() {
    const { myMember, user, isLoggedIn } = useAuth()
    const playerId = computed(() => myMember.value?.playerId ?? null)
    /** Lo que has elegido en tu cuenta (accounts › Notificaciones) */
    const prefs = computed<INotifySettings>(() => notifySettingsOf(user.value as Partial<INotifySettings> | null))

    watch(() => user.value?.id ?? null, (id) => { if (id && typeof window !== "undefined") initSeen(id) }, { immediate: true })

    // Las del equipo, solo si las quieres (y en cuanto las actives)
    watch(() => isLoggedIn.value && prefs.value.notifyTeamStreaks, (on) => {
        if (on && typeof window !== "undefined") whenIdle(() => void loadTeam())
    }, { immediate: true })

    watch(playerId, (id) => {
        if (typeof window === "undefined") return
        if (!id) { loadedFor = null; list.value = []; matches.value = []; return }
        if (id !== loadedFor) start(id)
    }, { immediate: true })

    if (!liveOn && typeof window !== "undefined") {
        liveOn = true
        onLiveEvent(onLive)
    }

    const mine = (on: boolean, list: StreakMatch[]) => (on ? list : [])
    const streaks = computed<Streak[]>(() => activeStreaks(mine(prefs.value.notifyStreaks, matches.value)))
    /** Las que cortó tu último partido (se ven hasta que juegas otro) */
    const ended = computed<EndedStreak[]>(() => endedStreaks(mine(prefs.value.notifyStreaks, matches.value)))
    const teamStreaks = computed<Streak[]>(() => activeStreaks(mine(prefs.value.notifyTeamStreaks, teamMatches.value)))
    const teamEnded = computed<EndedStreak[]>(() => endedStreaks(mine(prefs.value.notifyTeamStreaks, teamMatches.value)))
    const achievements = computed(() => (prefs.value.notifyAchievements ? list.value : []))

    /** Una racha cuenta como nueva si ha crecido (su último partido) después de la última vez que miraste */
    const isNewStreak = (s: Streak, after = seenAt.value) => s.last * 1000 > after
    /** Una cortada es nueva si el partido que la cortó es posterior a la última vez que miraste */
    const isNewEnded = (s: EndedStreak, after = seenAt.value) => s.endedAt * 1000 > after
    const unread = computed(() =>
        achievements.value.filter((a) => a.at > seenAt.value).length
        + [...streaks.value, ...teamStreaks.value].filter((s) => isNewStreak(s)).length
        + [...ended.value, ...teamEnded.value].filter((s) => isNewEnded(s)).length)
    return { list: achievements, streaks, ended, teamStreaks, teamEnded, prefs, unread, seenAt, markSeen, playerId, isNewStreak, isNewEnded }
}
