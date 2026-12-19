import { computed, ref, watch } from "vue"
import { NOTIFICATIONS_HISTORY, NOTIFY_COMMUNITY, type INotification, type INotificationList, type LiveEvent } from "@trueno-proclub-services/shared"
import { CLUB } from "@/config/club"
import { useAuth } from "./useAuth"
import { ensureLiveSession, notifierUrl, onLiveConnect, onLiveEvent, reconnectLive } from "./useLiveEvents"

/**
 * La campana de la cuenta: tus notificaciones de este club y las de la comunidad (el mercado de
 * fichajes), guardadas en el notifier (no se calcula nada aquí). Qué llega lo eliges en tu cuenta (accounts › Notificaciones).
 *
 * - La lista (`GET /notifications?club=`): al entrar, en cada conexión del directo (lo de la cuenta no se
 *   repone solo al reconectar) y, si la conexión no lleva la sesión, al volver a la pestaña.
 * - En directo (`notification`): la nueva arriba; si pisa a otra (la racha de 7 pasa a 8), esa se va.
 * - Leídas (`POST /notifications/read`): una o todas. Se marcan al momento aquí y el notifier se lo dice
 *   a tus otras pestañas y dispositivos (`notification.read`).
 * - Dos listas: las sin leer (las MAX_ITEMS más recientes) y debajo el historial, las últimas
 *   NOTIFICATIONS_HISTORY leídas (en gris). Al marcar una, pasa de una a otra.
 */

const MAX_ITEMS = 20
/** Si no llega nada en directo con la sesión, se vuelve a pedir al volver a la pestaña, como mucho cada… */
const REFRESH_GAP_MS = 30_000

/** sin leer */
const items = ref<INotification[]>([])
/** las últimas leídas */
const history = ref<INotification[]>([])
const unread = ref(0)
const loaded = ref(false)
let loadedFor: string | null = null
let liveUser = false
let lastLoad = 0
let started = false

interface Envelope<T> { response?: T }

async function call<T>(path: string, init?: { method: "POST"; body: unknown }): Promise<T | null> {
    const r = await fetch(`${notifierUrl}${path}`, {
        method: init?.method ?? "GET",
        credentials: "include",
        headers: init ? { "Content-Type": "application/json" } : undefined,
        body: init ? JSON.stringify(init.body) : undefined,
    })
    if (!r.ok) throw new Error(`notifier ${r.status}`)
    return ((await r.json()) as Envelope<T>).response ?? null
}

async function load() {
    const userId = loadedFor
    if (!userId || !notifierUrl) return
    lastLoad = Date.now()
    try {
        const list = await call<INotificationList>(`/notifications?club=${encodeURIComponent(CLUB.id)}`)
        if (loadedFor !== userId || !list) return
        items.value = list.items
        history.value = list.history ?? []
        unread.value = list.unread
        loaded.value = true
    } catch (e) {
        console.warn("[campana]", e)
    }
}

/** De este club o de toda la comunidad (el mercado) */
const ours = (club: string) => club === CLUB.id || club === NOTIFY_COMMUNITY

function onLive(e: LiveEvent) {
    if (!loadedFor) return
    if (e.type === "notification" && ours(e.item.club)) {
        const gone = (i: INotification) => i.id === e.replaces || i.id === e.item.id
        unread.value = Math.max(0, unread.value - items.value.filter(gone).length) + 1
        items.value = [e.item, ...items.value.filter((i) => !gone(i))]
        history.value = history.value.filter((i) => !gone(i))
    } else if (e.type === "notification.read" && (e.club === "*" || ours(e.club))) {
        applyRead(e.ids, e.at)
    } else if (e.type === "notification.read" && !e.ids) {
        // «Marcar todas» en la web de otro club: también ha marcado las de la comunidad
        applyRead(null, e.at, (i) => i.club === NOTIFY_COMMUNITY)
    }
}

/**
 * Pasa al historial (las de `ids`, o todas; `only`: solo las que cumplan eso): si alguna no está en la
 * lista, se vuelve a pedir para el contador
 */
function applyRead(ids: string[] | null, at: string, only?: (i: INotification) => boolean) {
    const set = ids ? new Set(ids) : null
    const hit = (i: INotification) => (!set || set.has(i.id)) && (!only || only(i))
    const moved = items.value.filter(hit).map((i) => ({ ...i, readAt: at }))
    items.value = items.value.filter((i) => !hit(i))
    history.value = [...moved, ...history.value.filter((h) => !moved.some((m) => m.id === h.id))].slice(0, NOTIFICATIONS_HISTORY)
    unread.value = set || only ? Math.max(0, unread.value - moved.length) : 0
    if (ids && ids.some((id) => !moved.some((m) => m.id === id) && !history.value.some((h) => h.id === id))) void load()
}

async function markRead(ids: string[] | null) {
    const at = new Date().toISOString()
    const before = { items: items.value, history: history.value, unread: unread.value }
    applyRead(ids, at)
    try {
        const r = await call<{ unread: number }>("/notifications/read", { method: "POST", body: ids ? { ids, club: CLUB.id } : { all: true, club: CLUB.id } })
        if (r) unread.value = r.unread
    } catch (e) {
        console.warn("[campana] marcar como leídas", e)
        items.value = before.items
        history.value = before.history
        unread.value = before.unread
    }
}

function start() {
    if (started || typeof window === "undefined") return
    started = true
    onLiveEvent(onLive)
    onLiveConnect(({ user }) => {
        liveUser = user
        void load()
    })
    // Sin directo con la sesión (apagado, o la cookie no llega): al volver a la pestaña, se pide otra vez
    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible" && !liveUser && Date.now() - lastLoad > REFRESH_GAP_MS) void load()
    })
}

export function useNotifications() {
    const { user } = useAuth()

    watch(() => user.value?.id ?? null, (id, prev) => {
        if (typeof window === "undefined" || !notifierUrl) return
        loadedFor = id
        items.value = []
        history.value = []
        unread.value = 0
        loaded.value = false
        if (!id) {
            if (prev) reconnectLive() // ha salido: la conexión ya no es de la cuenta
            return
        }
        start()
        void load()
        // La conexión del directo tiene que llevar esta cuenta: con otra, se cambia; si solo se acaba de saber
        // quién es (lo normal al cargar), se mira si ya la lleva, para no conectar dos veces
        if (prev) reconnectLive()
        else ensureLiveSession()
    }, { immediate: true })

    return {
        /** las sin leer de este club, las más recientes */
        items: computed(() => items.value.slice(0, MAX_ITEMS)),
        /** las últimas leídas */
        history: computed(() => history.value),
        /** sin leer en este club */
        unread: computed(() => unread.value),
        loaded: computed(() => loaded.value),
        /** hay notifier: si no, la campana no tiene nada que enseñar */
        available: !!notifierUrl,
        markRead: (id: string) => markRead([id]),
        markAllRead: () => markRead(null),
    }
}
