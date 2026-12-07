import { computed, ref, watch } from "vue"
import { BELL_MAX_KEYS_PER_CALL, BELL_MAX_READ, notifySettingsOf, type IAchievementDefinition, type IBellState, type INotifySettings, type IPlayerProfile, type LiveEvent } from "@trueno-proclub-services/shared"
import { CLUB } from "@/config/club"
import { authApi, tpcsApi } from "@/lib/api"
import ClubMatchEntity from "@/model/match/ClubMatchEntity"
import { activeStreaks, endedStreaks, type EndedStreak, type Streak, type StreakMatch } from "@/lib/myStreaks"
import { useAuth } from "./useAuth"
import { onLiveEvent, onLiveResync } from "./useLiveEvents"

/**
 * La campana de la cuenta: tus **notificaciones sin leer** en este club.
 *
 * Qué puede salir (según tu cuenta, accounts › Notificaciones):
 * - un logro tuyo nuevo;
 * - una racha tuya que ha crecido o que tu último partido ha cortado;
 * - lo mismo con las rachas del equipo.
 *
 * Cómo funciona la lista:
 * - cada novedad tiene una clave (`a:…` logro, `s:…` racha, `e:…` racha cortada; `t` delante si es del
 *   equipo) y se queda hasta que la **marcas como leída** (o todas a la vez);
 * - abrir la campana no la marca: solo marcarla, o pulsarla (te lleva a su sitio);
 * - si otra cosa la **pisa**, desaparece sola: la racha de 7 pasa a 8 (sale la de 8, nueva), una racha
 *   cortada deja de estarlo al jugar otro partido;
 * - solo cuenta lo que ha pasado desde tu primera visita (para no recibir a nadie con todo lo de antes)
 *   y, como mucho, las MAX_ITEMS más recientes.
 * Lo leído se guarda **en la cuenta** (auth, por club): lo que marcas en un dispositivo desaparece en
 * los demás al cargar o al volver a la pestaña. En este navegador queda una copia (para pintar al
 * momento) y lo marcado que aún no ha llegado al auth (se manda en cuanto se puede).
 *
 * Los datos: tu ficha (logros con fecha) y tus últimos partidos, una vez por visita y con la página
 * quieta; los partidos del club solo si quieres las rachas del equipo. **En directo se actualiza con el
 * propio evento, sin pedir nada** (`match.new` trae resultado, goles, asistencias, MVP y si te cuenta;
 * `achievement`, nombre, icono y fecha). Solo un logro oculto obliga a pedir la ficha. Si la conexión
 * ha estado caída un buen rato, al volver se pide todo otra vez (onLiveResync).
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

/** Una notificación de la campana */
export type BellItem =
    | { key: string; at: number; kind: "achievement"; team: false; achievement: MyAchievement }
    | { key: string; at: number; kind: "streak"; team: boolean; streak: Streak }
    | { key: string; at: number; kind: "ended"; team: boolean; streak: EndedStreak }

/** Partidos tuyos que se miran para las rachas (de sobra para cualquier racha razonable) */
const STREAK_WINDOW = 40
/** Partidos del club para las rachas del equipo (solo resultados: victorias y sin perder) */
const TEAM_WINDOW = 30
/** Como mucho, las más recientes (las más viejas caen solas) */
const MAX_ITEMS = 15

const list = ref<MyAchievement[]>([])
const matches = ref<StreakMatch[]>([])
const teamMatches = ref<StreakMatch[]>([])
let teamLoaded = false
let loadedFor: string | null = null
let liveOn = false

// ── Leído, por cuenta y club: en el auth, con copia en este navegador ──
/** Desde cuándo cuentan las novedades (la primera visita, en cualquier dispositivo) */
const since = ref(0)
const read = ref<Set<string>>(new Set())
/** Ya se sabe qué hay en el auth (o no contesta y vale la copia): hasta entonces no se enseña nada */
const bellReady = ref(false)
let bellFor: string | null = null
const key = (userId: string, what: string) => `bell:${CLUB.id}:${userId}:${what}`

function load<T>(userId: string, what: string): T | null {
    try {
        const v = localStorage.getItem(key(userId, what))
        return v === null ? null : (JSON.parse(v) as T)
    } catch { return null }
}
function store(what: string, value: unknown) {
    if (!bellFor) return
    try { localStorage.setItem(key(bellFor, what), JSON.stringify(value)) } catch { /* sin almacenamiento: solo esta visita */ }
}
/** Marcadas aquí que aún no ha confirmado el auth */
let pending: string[] = []

function apply(state: IBellState) {
    since.value = state.since
    read.value = new Set([...state.read, ...pending].slice(-BELL_MAX_READ))
    bellReady.value = true
    store("since", since.value)
    store("read", [...read.value])
}

/** Se pone al día con el auth; si no contesta, se queda la copia */
let syncing: Promise<void> | null = null
let lastSync = 0
function syncBell(userId: string): Promise<void> {
    if (syncing) return syncing
    lastSync = Date.now()
    syncing = (async () => {
        try {
            let state: IBellState | null
            if (!load<boolean>(userId, "synced")) {
                // La primera vez, lo de este navegador (lo de antes) se junta con lo de la cuenta
                state = await authApi.bell.merge(CLUB.id, { since: load<number>(userId, "since") ?? undefined, read: [...read.value] })
                store("synced", true)
            } else if (pending.length) {
                // De BELL_MAX_KEYS_PER_CALL en BELL_MAX_KEYS_PER_CALL («Marcar todas» puede pasarse)
                state = null
                for (let i = 0; i < pending.length; i += BELL_MAX_KEYS_PER_CALL) {
                    state = await authApi.bell.markRead(CLUB.id, pending.slice(i, i + BELL_MAX_KEYS_PER_CALL))
                }
            } else {
                state = (await authApi.bell.get(CLUB.id)) ?? (await authApi.bell.merge(CLUB.id, { since: since.value || undefined }))
            }
            if (bellFor !== userId || !state) return
            const saved = new Set(state.read)
            pending = pending.filter((k) => !saved.has(k))
            store("pending", pending)
            apply(state)
        } catch (e) {
            console.warn("[campana] auth", e)
            bellReady.value = true
        } finally {
            syncing = null
        }
    })()
    return syncing
}

function initBell(userId: string) {
    if (bellFor === userId) return
    bellFor = userId
    bellReady.value = false
    // La copia de este navegador (`seen` era el «visto hasta» de antes: sirve de punto de partida)
    const start = load<number>(userId, "since") ?? (Number(load<number>(userId, "seen")) || null)
    const done = load<string[]>(userId, "read")
    pending = load<string[]>(userId, "pending") ?? []
    since.value = start ?? Date.now()
    read.value = new Set(Array.isArray(done) ? done : [])
    if (start !== null) { bellReady.value = true; store("since", start) }
    void syncBell(userId)
}
function markRead(keys: string[]) {
    if (!keys.length || !bellFor) return
    const userId = bellFor
    read.value = new Set([...read.value, ...keys].slice(-BELL_MAX_READ))
    pending = [...new Set([...pending, ...keys])].slice(-BELL_MAX_READ)
    store("read", [...read.value])
    store("pending", pending)
    void (syncing ?? Promise.resolve()).then(() => syncBell(userId))
}

/** Al volver a la pestaña (lo leído en otro dispositivo), como mucho cada 15 s */
function onBellVisible() {
    if (document.visibilityState === "visible" && bellFor && Date.now() - lastSync > 15_000) void syncBell(bellFor)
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

async function loadTeam(force = false) {
    if (teamLoaded && !force) return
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

/** Tras un buen rato sin conexión: se pide todo otra vez (lo perdido puede no haber llegado) */
function resync() {
    if (loadedFor) { void loadProfile(loadedFor); void loadMatches(loadedFor) }
    if (teamLoaded) void loadTeam(true)
}

/** Las notificaciones de unas rachas (en marcha y cortadas), con su clave */
function streakItems(active: Streak[], ended: EndedStreak[], team: boolean): BellItem[] {
    const p = team ? "t" : ""
    return [
        ...active.map((s): BellItem => ({ key: `${p}s:${s.kind}:${s.value}:${s.since}`, at: s.last * 1000, kind: "streak", team, streak: s })),
        ...ended.map((s): BellItem => ({ key: `${p}e:${s.kind}:${s.value}:${s.endedAt}`, at: s.endedAt * 1000, kind: "ended", team, streak: s })),
    ]
}

export function useMyAchievements() {
    const { myMember, user, isLoggedIn } = useAuth()
    const playerId = computed(() => myMember.value?.playerId ?? null)
    /** Lo que has elegido en tu cuenta (accounts › Notificaciones) */
    const prefs = computed<INotifySettings>(() => notifySettingsOf(user.value as Partial<INotifySettings> | null))

    watch(() => user.value?.id ?? null, (id) => { if (id && typeof window !== "undefined") initBell(id) }, { immediate: true })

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
        document.addEventListener("visibilitychange", onBellVisible)
        onLiveEvent(onLive)
        onLiveResync(resync)
    }

    /** Las sin leer, de la más nueva a la más vieja */
    const items = computed<BellItem[]>(() => {
        const p = prefs.value
        const all: BellItem[] = [
            ...(p.notifyAchievements ? list.value.map((a): BellItem => ({ key: `a:${a.id}`, at: a.at, kind: "achievement", team: false, achievement: a })) : []),
            ...(p.notifyStreaks ? streakItems(activeStreaks(matches.value), endedStreaks(matches.value), false) : []),
            ...(p.notifyTeamStreaks ? streakItems(activeStreaks(teamMatches.value), endedStreaks(teamMatches.value), true) : []),
        ]
        return all
            .filter((i) => bellReady.value && i.at > since.value && !read.value.has(i.key))
            .sort((a, b) => b.at - a.at)
            .slice(0, MAX_ITEMS)
    })
    const unread = computed(() => items.value.length)

    return {
        items,
        unread,
        prefs,
        playerId,
        /** Marca una como leída (desaparece) */
        markRead: (k: string) => markRead([k]),
        /** Todas leídas */
        markAllRead: () => markRead(items.value.map((i) => i.key)),
    }
}
