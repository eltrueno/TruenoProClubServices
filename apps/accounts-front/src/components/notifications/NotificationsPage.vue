<script setup lang="ts">
/**
 * /notificaciones: todas las de la cuenta, leídas o no: las de los dos clubes, las del mercado y las de la
 * propia cuenta. La campana de cada web solo enseña las suyas y las últimas leídas. Por días, de 30 en 30,
 * con filtro (en la URL: `de`, `sinleer`). Salen del notifier (`GET /notifications/history`).
 */
import { computed, ref, watch } from "vue"
import { NOTIFICATIONS_TTL_DAYS, type INotification } from "@trueno-proclub-services/shared"
import { BRAND_CLUBS, NOTIFIER_URL } from "@/config/site"
import { useAccount } from "@/composables/useAccount"
import { notificationsApi } from "@/lib/api"
import { groupByDay } from "@/lib/notifications"
import { toast } from "@/lib/toast"
import Toaster from "@/components/ui/Toaster.vue"
import NotificationRow from "./NotificationRow.vue"

const { isPending, isLoggedIn, authUnavailable } = useAccount()
watch([isPending, isLoggedIn], ([pending, logged]) => {
    if (pending || logged || authUnavailable.value) return
    window.location.replace(`/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`)
}, { immediate: true })

const SOURCES: { value: string; label: string; logo?: string }[] = [
    { value: "", label: "Todas" },
    ...BRAND_CLUBS.map((c) => ({ value: c.id, label: c.name.replace(/^Casemuro\s+/, ""), logo: c.logo })),
    { value: "market", label: "Mercado" },
    { value: "account", label: "Cuenta" },
]
const params = new URLSearchParams(window.location.search)
const source = ref(SOURCES.some((s) => s.value === params.get("de")) ? params.get("de")! : "")
const onlyUnread = ref(params.get("sinleer") === "1")

const items = ref<INotification[]>([])
const next = ref<string | null>(null)
const unread = ref(0)
const loading = ref(true)
const loadingMore = ref(false)
const failed = ref(false)
const days = computed(() => groupByDay(items.value))
/** Cada carga desde el principio: lo que llegue de una anterior (otro filtro) se descarta */
let run = 0

async function load() {
    if (!NOTIFIER_URL) { loading.value = false; failed.value = true; return }
    const mine = ++run
    loading.value = true
    loadingMore.value = false
    failed.value = false
    try {
        const r = await notificationsApi.history({ of: source.value, unread: onlyUnread.value })
        if (mine !== run) return
        items.value = r.items
        next.value = r.next
        unread.value = r.unread
    } catch (e) {
        if (mine !== run) return
        console.warn("[notificaciones]", e)
        failed.value = true
    } finally {
        if (mine === run) loading.value = false
    }
}
async function loadMore() {
    const mine = run
    loadingMore.value = true
    try {
        const r = await notificationsApi.history({ of: source.value, unread: onlyUnread.value, cursor: next.value })
        if (mine !== run) return
        items.value = [...items.value, ...r.items]
        next.value = r.next
        unread.value = r.unread
    } catch (e) {
        console.warn("[notificaciones]", e)
        if (mine === run) toast("No se han podido cargar más. Prueba otra vez.", "error")
    } finally {
        if (mine === run) loadingMore.value = false
    }
}
watch(isLoggedIn, (logged) => { if (logged) void load() }, { immediate: true })
watch([source, onlyUnread], () => {
    const q = new URLSearchParams()
    if (source.value) q.set("de", source.value)
    if (onlyUnread.value) q.set("sinleer", "1")
    const s = q.toString()
    history.replaceState(history.state, "", `${location.pathname}${s ? `?${s}` : ""}`)
    void load()
})

/** Marca unas (o todas, con null) al momento; si falla, se deshace. Con «Sin leer» no se quitan de la lista hasta volver a cargar */
async function markRead(ids: string[] | null) {
    const at = new Date().toISOString()
    const hit = new Set(items.value.filter((i) => !i.readAt && (!ids || ids.includes(i.id))).map((i) => i.id))
    const before = unread.value
    const set = (value: string | null) => { items.value = items.value.map((i) => (hit.has(i.id) ? { ...i, readAt: value } as INotification : i)) }
    set(at)
    unread.value = ids ? Math.max(0, before - hit.size) : 0
    try {
        unread.value = await notificationsApi.markRead(ids)
    } catch (e) {
        console.warn("[notificaciones] marcar como leídas", e)
        set(null)
        unread.value = before
        toast("No se han podido marcar como leídas.", "error")
    }
}
</script>

<template>
    <div class="flex flex-col gap-4">
        <header class="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
            <div>
                <h1 class="text-2xl sm:text-3xl font-black tracking-tight">Notificaciones</h1>
                <p class="text-sm text-base-content/75" aria-live="polite">
                    <template v-if="loading && !items.length">De todos los clubes, el mercado y tu cuenta</template>
                    <template v-else-if="unread">{{ unread }} sin leer</template>
                    <template v-else>Estás al día</template>
                </p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
                <button v-if="unread" type="button" class="btn btn-sm" @click="markRead(null)">Marcar todas como leídas</button>
                <a href="/#notificaciones" class="btn btn-sm btn-ghost">Elegir qué me avisa</a>
            </div>
        </header>

        <div v-if="authUnavailable && !isPending" role="alert" class="alert alert-error alert-soft">El servicio de cuentas no responde ahora mismo. Inténtalo en un rato.</div>
        <template v-else>
            <!-- De qué -->
            <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
                <div class="flex flex-wrap gap-1.5" role="group" aria-label="De dónde">
                    <button v-for="s in SOURCES" :key="s.value" type="button" class="btn btn-sm rounded-full gap-1.5" :aria-pressed="source === s.value"
                        :class="source === s.value ? 'btn-primary' : 'bg-base-200 border-base-content/10'" @click="source = s.value">
                        <img v-if="s.logo" :src="s.logo" alt="" class="size-4 object-contain" width="16" height="16" />{{ s.label }}
                    </button>
                </div>
                <label class="label cursor-pointer gap-2 text-sm text-base-content">
                    <input v-model="onlyUnread" type="checkbox" class="toggle toggle-primary toggle-sm" /> Solo sin leer
                </label>
            </div>

            <section class="rounded-box bg-base-200 shadow-md p-2 sm:p-4" :aria-busy="loading" aria-label="Lista de notificaciones">
                <div v-if="loading" class="flex flex-col gap-2 p-1">
                    <div v-for="n in 6" :key="n" class="skeleton h-14 rounded-field"></div>
                </div>
                <div v-else-if="failed" role="alert" class="flex flex-col items-center gap-3 px-4 py-10 text-center">
                    <p class="font-black">No se han podido cargar tus notificaciones</p>
                    <button v-if="NOTIFIER_URL" type="button" class="btn btn-sm" @click="load()">Reintentar</button>
                </div>
                <div v-else-if="!items.length" class="flex flex-col items-center gap-2 px-4 py-10 text-center">
                    <p class="font-black">{{ onlyUnread ? "No tienes nada sin leer" : source ? "Nada por aquí todavía" : "Todavía no tienes notificaciones" }}</p>
                    <p v-if="!onlyUnread && !source" class="text-sm text-base-content/70 max-w-sm">Aquí saldrán tus logros, tus partidos, las rachas y lo del mercado en cuanto pasen.</p>
                    <button v-if="onlyUnread" type="button" class="btn btn-sm" @click="onlyUnread = false">Ver también las leídas</button>
                </div>
                <template v-else>
                    <div v-for="d in days" :key="d.label" class="mb-3 last:mb-0">
                        <h2 class="px-2 sm:px-3 pt-2 pb-1.5 text-xs font-black uppercase tracking-widest text-base-content/70">{{ d.label }}</h2>
                        <ul class="flex flex-col gap-1">
                            <li v-for="i in d.items" :key="i.id"><NotificationRow :item="i" @read="markRead([i.id])" /></li>
                        </ul>
                    </div>
                    <div v-if="next" class="flex justify-center pt-2 pb-1">
                        <button type="button" class="btn btn-sm" :disabled="loadingMore" @click="loadMore">
                            <span v-if="loadingMore" class="loading loading-spinner loading-xs"></span>Cargar más
                        </button>
                    </div>
                </template>
            </section>
            <p class="text-xs text-base-content/70 text-center">Se guardan {{ NOTIFICATIONS_TTL_DAYS }} días.</p>
        </template>
        <Toaster />
    </div>
</template>
