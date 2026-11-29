<script setup lang="ts">
/**
 * Avisos en directo (useLiveEvents): pequeñas tarjetas abajo a la derecha cuando pasa algo en el
 * club mientras se está en la web.
 * - Partido nuevo: el resultado, con enlace al partido; y la lista de partidos se actualiza sola.
 * - Logro: si es tuyo, «¡Has conseguido…!»; de otro, solo si es legendario.
 * - Aviso de la web cambiado: se lo pasa a SiteNotice (evento `tpcs:notice`).
 * Como mucho 3 a la vez; se van solas a los 8 s (no mientras el ratón está encima).
 */
import { onBeforeUnmount, onMounted, ref } from "vue"
import type { LiveEvent } from "@trueno-proclub-services/shared"
import { CLUB } from "@/config/club"
import { onLiveEvent } from "@/composables/useLiveEvents"
import { useMatches } from "@/composables/useMatches"
import { useAuth } from "@/composables/useAuth"
import { routes } from "@/lib/query"

interface Toast { id: number; tone: "win" | "tie" | "loss" | "info" | "gold"; title: string; text: string; href?: string }
const toasts = ref<Toast[]>([])
let nextId = 1
const timers = new Map<number, ReturnType<typeof setTimeout>>()

function push(t: Omit<Toast, "id">) {
    const id = nextId++
    toasts.value = [...toasts.value, { ...t, id }].slice(-3)
    arm(id)
}
const arm = (id: number) => timers.set(id, setTimeout(() => close(id), 8000))
const hold = (id: number) => { clearTimeout(timers.get(id)); timers.delete(id) }
function close(id: number) {
    hold(id)
    toasts.value = toasts.value.filter((t) => t.id !== id)
}

const { loaded: matchesLoaded, load: loadMatches } = useMatches()
const { myPlayerId } = useAuth()

const RESULT = { win: ["win", "¡Victoria!"], tie: ["tie", "Empate"], loose: ["loss", "Derrota"] } as const

function handle(e: LiveEvent) {
    if (e.club !== CLUB.id) return
    if (e.type === "match.new") {
        const m = e.match
        // La lista de partidos (si ya estaba cargada) se pone al día sola
        if (matchesLoaded.value) void loadMatches(true)
        const [tone, title] = RESULT[m.result] ?? RESULT.tie
        push({ tone, title: `${m.isDerby ? "Derbi · " : ""}${title}`, text: `${m.us.goals}–${m.them.goals} contra ${m.them.name}`, href: routes.match(m.matchId) })
    } else if (e.type === "achievement") {
        const name = e.name ? `«${e.name}»` : "un logro oculto"
        if (myPlayerId.value && e.playerId === myPlayerId.value) {
            push({ tone: "gold", title: "¡Has conseguido un logro!", text: `${name}${e.milestone && e.reached ? ` (${e.reached})` : ""} · +${e.points} pts`, href: routes.player(e.playerId, "achievements") })
        } else if (e.rarity === "legendary") {
            push({ tone: "gold", title: "Logro legendario", text: `${e.playerName} ha conseguido ${name}`, href: routes.player(e.playerId, "achievements") })
        }
    } else if (e.type === "notice") {
        window.dispatchEvent(new CustomEvent("tpcs:notice", { detail: e.notice }))
    }
}

let off: (() => void) | null = null
onMounted(() => { off = onLiveEvent(handle) })
onBeforeUnmount(() => {
    off?.()
    for (const t of timers.values()) clearTimeout(t)
})

const TONE: Record<Toast["tone"], string> = {
    win: "border-l-success",
    tie: "border-l-base-content/40",
    loss: "border-l-error",
    info: "border-l-info",
    gold: "border-l-warning",
}
</script>

<template>
    <div class="fixed bottom-4 right-4 left-4 sm:left-auto z-[60] flex flex-col items-end gap-2 pointer-events-none" aria-live="polite">
        <TransitionGroup name="live-toast">
            <component :is="t.href ? 'a' : 'div'" v-for="t in toasts" :key="t.id" :href="t.href"
                class="pointer-events-auto w-full sm:w-80 flex items-start gap-3 rounded-box bg-base-100 dark:bg-base-200 shadow-xl ring-1 ring-base-content/10 border-l-4 px-4 py-3"
                :class="[TONE[t.tone], t.href && 'hover:bg-base-200 dark:hover:bg-base-300']"
                @mouseenter="hold(t.id)" @mouseleave="arm(t.id)" @focusin="hold(t.id)" @focusout="arm(t.id)">
                <span class="flex-1 min-w-0">
                    <span class="block text-[0.65rem] uppercase tracking-widest font-black text-base-content/60">En directo</span>
                    <span class="block font-black leading-tight">{{ t.title }}</span>
                    <span class="block text-sm text-base-content/75 truncate">{{ t.text }}</span>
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
