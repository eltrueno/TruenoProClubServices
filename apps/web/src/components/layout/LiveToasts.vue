<script setup lang="ts">
/**
 * Avisos en directo (useLiveEvents): pequeñas tarjetas abajo a la derecha cuando pasa algo en el
 * club mientras se está en la web.
 * - Partido nuevo: el resultado, con enlace al partido; y lo ya cargado en la visita (portada, lista
 *   de partidos, plantilla, stats…) se vuelve a pedir en silencio (refreshLiveData), así que la página
 *   en la que se está se pone al día sola.
 * - TOTM del derbi nuevo: con su estrella y enlace (la página del TOTM se actualiza sola).
 * - Aviso puntual del panel (`broadcast`): con su enlace, si lo tiene; aguanta más (15 s).
 * - El de partido nuevo se puede apagar desde el panel (Directo en la web): la página se pone al día igual.
 * - Tu cuenta puede apagar todos estos (accounts › Notificaciones), menos los avisos del club.
 * - Logro: solo si es tuyo («¡Has conseguido…!»); además sale en la campana (useNotifications).
 * - Empieza un directo en Twitch mientras estás en la web (useStream): con enlace al canal.
 * - Primeros pasos de la cuenta (useFirstSteps): que los tiene, una sola vez, y al hacer uno aquí.
 * - Aviso de la web cambiado: se lo pasa a SiteNotice (evento `tpcs:notice`).
 * Como mucho 3 a la vez; se van solas a los 8 s (no mientras el ratón está encima).
 */
import { onBeforeUnmount, onMounted, ref, watch } from "vue"
import { totmName, totmPath, casePoints, decimal, notifySettingsOf, type INotifySettings, type LiveEvent } from "@trueno-proclub-services/shared"
import { CLUB } from "@/config/club"
import { onLiveEvent, onLiveResync } from "@/composables/useLiveEvents"
import { refreshLiveData, spreadLoad } from "@/composables/cachedResource"
import { useStream } from "@/composables/useStream"
import { liveSettings } from "@/lib/publicSettings"
import { useAuth } from "@/composables/useAuth"
import { useFirstSteps } from "@/composables/useFirstSteps"
import { routes } from "@/lib/query"

interface Toast {
    id: number; tone: "win" | "tie" | "loss" | "info" | "gold" | "live"; title: string; text: string; href?: string
    /** enlace a otra web: se abre aparte */
    external?: boolean
    /** cuánto aguanta (por defecto 8 s) */
    ms?: number
    /** el texto, entero (por defecto, una línea) */
    wrap?: boolean
    /** la etiqueta de arriba (por defecto «En directo») */
    kicker?: string
}
const toasts = ref<Toast[]>([])
let nextId = 1
const timers = new Map<number, ReturnType<typeof setTimeout>>()

function push(t: Omit<Toast, "id">) {
    const id = nextId++
    toasts.value = [...toasts.value, { ...t, id }].slice(-3)
    arm(id)
}
/**
 * Cuenta atrás para que se vaya. Con la pestaña oculta no empieza: el aviso espera a que vuelvas
 * (si no, se iría sin que nadie lo viera)
 */
function arm(id: number) {
    if (timers.has(id) || document.visibilityState === "hidden") return
    timers.set(id, setTimeout(() => close(id), toasts.value.find((t) => t.id === id)?.ms ?? 8000))
}
/** Al volver a la pestaña: empiezan a contar los que llegaron mientras no estabas */
const onVisible = () => { if (document.visibilityState === "visible") for (const t of toasts.value) arm(t.id) }
const hold = (id: number) => { clearTimeout(timers.get(id)); timers.delete(id) }
function close(id: number) {
    hold(id)
    toasts.value = toasts.value.filter((t) => t.id !== id)
}

const { myPlayerId, user } = useAuth()
/** Tu cuenta puede apagar los avisos emergentes (accounts › Notificaciones); los del club salen igual */
const toastsOn = () => notifySettingsOf(user.value as Partial<INotifySettings> | null).notifyToasts

const RESULT = { win: ["win", "¡Victoria!"], tie: ["tie", "Empate"], loose: ["loss", "Derrota"] } as const

function handle(e: LiveEvent) {
    if (e.club !== CLUB.id) return
    if (e.type === "match.new") {
        const m = e.match
        // Lo ya cargado (portada, partidos, plantilla, stats…) se pone al día solo, repartido en el
        // tiempo para no pedirlo todos a la vez (el aviso sale ya: lo trae el evento)
        spreadLoad(refreshLiveData)
        const [tone, title] = RESULT[m.result] ?? RESULT.tie
        if (liveSettings.value.matchToasts && toastsOn()) push({ tone, title: `${m.isDerby ? "Derbi · " : ""}${title}`, text: `${m.us.goals}–${m.them.goals} contra ${m.them.name}`, href: routes.match(m.matchId) })
    } else if (e.type === "broadcast") {
        const external = !!e.url && new URL(e.url).origin !== window.location.origin
        push({ tone: "info", kicker: "Aviso del club", title: e.text, text: e.url ? (external ? new URL(e.url).hostname.replace(/^www\./, "") : "Ver") : "", href: e.url ?? undefined, external, ms: 15_000 })
    } else if (e.type === "totm.new") {
        if (toastsOn()) push({ tone: "info", title: `Ya está el ${totmName(e.period)}`, text: e.star ? `Estrella: ${e.star.playerName} (${decimal(e.star.rating)})` : "Mira quién entra en el once", href: totmPath(e.period) })
    } else if (e.type === "achievement") {
        // Solo los propios
        if (!myPlayerId.value || e.playerId !== myPlayerId.value || !toastsOn()) return
        const name = e.name ? `«${e.name}»` : "un logro oculto"
        push({ tone: "gold", title: "¡Has conseguido un logro!", text: `${name}${e.milestone && e.reached ? ` (${e.reached})` : ""} · +${casePoints(e.points)}`, href: routes.player(e.playerId, "achievements") })
    } else if (e.type === "notice") {
        window.dispatchEvent(new CustomEvent("tpcs:notice", { detail: e.notice }))
    }
}

const { toast: stepsToast } = useFirstSteps()
watch(stepsToast, (t) => { if (t && toastsOn()) push({ ...t, kicker: "Tu cuenta", wrap: true, ms: 15_000 }) }, { immediate: true })

let off: (() => void) | null = null
let offResync: (() => void) | null = null
let offStream: (() => void) | null = null
const { onStart } = useStream()
onMounted(() => {
    off = onLiveEvent(handle)
    // Tras un buen rato sin conexión (pestaña dormida, ordenador suspendido…): lo cargado, al día
    offResync = onLiveResync(() => spreadLoad(refreshLiveData, 5_000))
    offStream = onStart((s) => {
        if (toastsOn()) push({ tone: "live", kicker: "Twitch", title: `${s.name} ha empezado directo`, text: s.title || "Verlo en Twitch", href: s.url, external: true, ms: 15_000 })
    })
    document.addEventListener("visibilitychange", onVisible)
})
onBeforeUnmount(() => {
    off?.()
    offResync?.()
    offStream?.()
    document.removeEventListener("visibilitychange", onVisible)
    for (const t of timers.values()) clearTimeout(t)
})

const TONE: Record<Toast["tone"], string> = {
    win: "border-l-success",
    tie: "border-l-base-content/40",
    loss: "border-l-error",
    info: "border-l-info",
    gold: "border-l-warning",
    live: "border-l-red-600",
}
</script>

<template>
    <!-- --notice-h: alto de la barra del aviso de la web (SiteNotice), para no taparla -->
    <div class="fixed bottom-[calc(1rem+var(--notice-h,0px))] right-4 left-4 sm:left-auto z-[60] flex flex-col items-end gap-2 pointer-events-none" aria-live="polite">
        <TransitionGroup name="live-toast">
            <component :is="t.href ? 'a' : 'div'" v-for="t in toasts" :key="t.id" :href="t.href"
                :target="t.external ? '_blank' : undefined" :rel="t.external ? 'noopener' : undefined"
                class="pointer-events-auto w-full sm:w-80 flex items-start gap-3 rounded-box bg-base-100 dark:bg-base-200 shadow-xl ring-1 ring-base-content/10 border-l-4 px-4 py-3"
                :class="[TONE[t.tone], t.href && 'hover:bg-base-200 dark:hover:bg-base-300']"
                @mouseenter="hold(t.id)" @mouseleave="arm(t.id)" @focusin="hold(t.id)" @focusout="arm(t.id)">
                <span class="flex-1 min-w-0">
                    <span class="block text-[0.6875rem] uppercase tracking-widest font-black text-base-content/65">{{ t.kicker ?? "En directo" }}</span>
                    <span class="block font-black leading-tight">{{ t.title }}</span>
                    <span v-if="t.text" class="block text-sm text-base-content/75" :class="t.wrap ? 'text-pretty' : 'truncate'">{{ t.text }}<span v-if="t.external" aria-hidden="true"> ↗</span></span>
                </span>
                <button type="button" class="btn btn-ghost btn-xs btn-circle -mr-1" aria-label="Cerrar el aviso" @click.prevent.stop="close(t.id)">✕</button>
            </component>
        </TransitionGroup>
    </div>
</template>

<style scoped>
.live-toast-enter-active, .live-toast-leave-active { transition: opacity 0.25s, translate 0.3s cubic-bezier(0.22, 1, 0.36, 1); }
.live-toast-enter-from, .live-toast-leave-to { opacity: 0; translate: 1.5rem 0; }
@media (prefers-reduced-motion: reduce) {
    .live-toast-enter-active, .live-toast-leave-active { transition: opacity 0.15s; }
    .live-toast-enter-from, .live-toast-leave-to { translate: none; }
}
</style>
