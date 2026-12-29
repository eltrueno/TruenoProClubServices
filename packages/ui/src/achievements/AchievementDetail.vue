<script setup lang="ts">
/**
 * Ventana de un logro (se abre al pulsar su tarjeta): la medalla con el color de su rareza, cuándo se
 * consiguió, cuánta gente lo tiene, lo que falta, el partido y el enlace para compartirlo. La misma en la
 * web de los clubes y en accounts (copia en cada app).
 *
 * El aro de la medalla es el progreso: entero si se tiene, y si no, hasta donde va. Al abrirse, la medalla
 * entra con un golpe, el aro se dibuja y, si está conseguido, saltan unas chispas y la cruza un reflejo;
 * en los épicos y los legendarios suben además motas de luz.
 */
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue"
import {
    ACHIEVEMENT_CATEGORY_LABELS, ACHIEVEMENT_HIDDEN_ICON, ACHIEVEMENT_RARITY_LABELS, achievementIcon, achievementRatio, achievementRemainingLabel, casePoints, rewardsLabel,
    type AchievementRarity
} from "@trueno-proclub-services/shared"
import type { AchievementTileItem } from "./AchievementTile.vue"

const props = defineProps<{
    /** el logro abierto; null = cerrada */
    item: AchievementTileItem | null
    /** enlace al partido en que se consiguió (si lo hay) */
    matchHref?: string
    /** enlace directo a este logro: sale el botón de compartirlo */
    shareUrl?: string
    you?: boolean
}>()
const emit = defineEmits<{ (e: "close"): void }>()

const dialog = ref<HTMLDialogElement | null>(null)
/** El último abierto: se sigue pintando mientras la ventana se va */
const current = ref<AchievementTileItem | null>(null)
watch(() => props.item, async (item) => {
    if (!item) { dialog.value?.close(); return }
    current.value = item
    await nextTick()
    if (props.item && !dialog.value?.open) dialog.value?.showModal()
}, { immediate: true, flush: "post" })

const copied = ref(false)
let copiedTimer: ReturnType<typeof setTimeout> | undefined
/** Como el «Compartir» de la ficha: en el móvil, el menú del sistema; si no lo hay, copia el enlace */
async function share() {
    const url = props.shareUrl
    if (!url) return
    if (typeof navigator.share === "function") {
        try {
            await navigator.share({ url, title: current.value?.def.name })
            return
        } catch (err) {
            // Cancelado por la persona: nada que hacer. Otro error: se copia el enlace
            if ((err as DOMException)?.name === "AbortError") return
        }
    }
    try {
        await navigator.clipboard.writeText(url)
        copied.value = true
        clearTimeout(copiedTimer)
        copiedTimer = setTimeout(() => (copied.value = false), 2000)
    } catch {
        window.prompt("Copia el enlace:", url)
    }
}
onBeforeUnmount(() => clearTimeout(copiedTimer))

/** Color de la rareza; lo usan la medalla, la etiqueta y la barra de «lo tiene» */
const TONE: Record<AchievementRarity, string> = { common: "#94a3b8", rare: "#0ea5e9", epic: "#8b5cf6", legendary: "#f59e0b" }
const TAG: Record<AchievementRarity, string> = {
    common: "text-base-content",
    rare: "text-sky-700 dark:text-sky-300",
    epic: "text-violet-700 dark:text-violet-300",
    legendary: "text-amber-800 dark:text-amber-300",
}
const SPARKS = 10
/** Motas de luz: a qué altura del ancho salen (%), tamaño (rem), y cuándo y cuánto tardan (s) */
const MOTES = [[14, 0.2, 0, 5.5], [26, 0.3, 2.1, 6.5], [35, 0.2, 3.6, 5], [64, 0.25, 1.2, 6], [73, 0.2, 3, 5.5], [82, 0.3, 0.5, 7], [90, 0.2, 4.2, 6]]
const icon = computed(() => (!current.value || current.value.secret ? ACHIEVEMENT_HIDDEN_ICON : achievementIcon(current.value.def)))
/** Lo que da para el perfil: un fondo, un título o los dos */
const rewards = computed(() => (current.value && !current.value.secret ? rewardsLabel(current.value.def._id) : ""))
const repeats = computed(() => current.value?.def.mode === "infinite")
const got = computed(() => !!current.value?.unlocked)
const special = computed(() => got.value && ["epic", "legendary"].includes(current.value!.def.rarity))
const percent = computed(() => {
    const i = current.value
    return i?.progress && !i.secret ? Math.round(achievementRatio(i.def, i.progress) * 100) : null
})
/** Cuánto del aro va lleno (0 a 1). En los hitos ya conseguidos, lo que lleva del siguiente */
const ring = computed(() => (percent.value !== null ? percent.value / 100 : got.value ? 1 : 0))

const dateFormat = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", year: "numeric" })
const formatNumber = (n: number) => n.toLocaleString("es-ES")
const facts = computed(() => {
    const i = current.value
    if (!i) return []
    const out: { label: string, value: string }[] = []
    if (i.unlocked && i.unlockedAt) out.push({ label: repeats.value ? "Última vez" : "Conseguido", value: dateFormat.format(new Date(i.unlockedAt)) })
    if (i.secret) return out
    if (repeats.value && i.times) out.push({ label: "Veces", value: `${i.times}${i.reached ? ` (va por ${formatNumber(i.reached)})` : ""}` })
    out.push({ label: "Tipo", value: ACHIEVEMENT_CATEGORY_LABELS[i.def.category] })
    return out
})
</script>

<template>
    <dialog ref="dialog" class="modal modal-bottom sm:modal-middle" closedby="any" aria-labelledby="achievement-title" @close="emit('close')">
        <div v-if="current" class="modal-box sm:max-w-sm p-0 text-center" :style="{ '--tone': TONE[current.def.rarity] }">
            <form method="dialog"><button class="btn btn-ghost btn-circle absolute right-2 top-2 z-10" aria-label="Cerrar">
                <svg class="size-4" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18 18 6M6 6l12 12" /></svg>
            </button></form>

            <!-- Medalla -->
            <div class="medal-top relative grid place-items-center pt-9 pb-5 overflow-hidden" :class="got ? 'is-got' : ''">
                <span v-if="got" class="glow" aria-hidden="true"></span>
                <span v-if="special" class="motes" aria-hidden="true">
                    <span v-for="([x, size, delay, time], n) in MOTES" :key="n" class="mote" :style="{ '--x': `${x}%`, '--s': `${size}rem`, '--d': `${delay}s`, '--t': `${time}s` }"></span>
                </span>
                <div class="medal relative size-28 grid place-items-center">
                    <svg class="absolute inset-0 size-full -rotate-90" viewBox="0 0 112 112" fill="none" stroke-width="6" aria-hidden="true">
                        <circle cx="56" cy="56" r="52" stroke="currentColor" class="text-base-content/15" />
                        <circle v-if="ring > 0" class="ring-fill" cx="56" cy="56" r="52" pathLength="100" stroke="var(--tone)" stroke-linecap="round" :stroke-dasharray="`${ring * 100} 100`" />
                    </svg>
                    <span class="face relative overflow-hidden size-22 rounded-full grid place-items-center" :class="got ? 'text-white' : 'bg-base-300 text-base-content/75'">
                        <svg v-if="current.unlocked" class="size-11" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true" v-html="icon.solid"></svg>
                        <svg v-else class="size-11" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24" aria-hidden="true" v-html="icon.outline"></svg>
                        <span v-if="got" class="shine" aria-hidden="true"></span>
                    </span>
                    <span v-if="percent !== null" class="absolute -bottom-1.5 rounded-full bg-base-100 border border-base-content/15 px-2.5 py-0.5 text-xs font-black tabular-nums">{{ percent }} %</span>
                    <template v-if="got">
                        <span v-for="n in SPARKS" :key="n" class="spark" :style="{ '--a': `${(360 / SPARKS) * n}deg`, '--far': n % 2 ? '5.75rem' : '4.75rem' }" aria-hidden="true"></span>
                    </template>
                </div>
            </div>

            <div class="px-5 pb-5 sm:px-6 sm:pb-6 flex flex-col gap-4">
                <div class="rise" style="--n: 0">
                    <p class="flex flex-wrap justify-center gap-1.5 text-xs font-bold">
                        <span class="tag rounded-full px-3 py-1" :class="TAG[current.def.rarity]">{{ ACHIEVEMENT_RARITY_LABELS[current.def.rarity] }} · {{ casePoints(current.def.points) }}{{ repeats && !current.secret ? " cada vez" : "" }}</span>
                        <!-- Oculto que quien mira sí puede ver: que sepa que a los demás no les sale -->
                        <span v-if="current.def.hidden && !current.secret" class="inline-flex items-center gap-1 rounded-full px-3 py-1 bg-base-content/8 text-base-content/75">
                            <svg class="size-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z" /></svg>
                            Oculto
                        </span>
                    </p>
                    <h2 id="achievement-title" class="text-2xl font-black leading-tight text-balance mt-2">{{ current.secret ? "Logro oculto" : current.def.name }}</h2>
                    <p class="text-base-content/75 text-balance mt-1">{{ current.secret ? (current.unlocked ? "Consíguelo tú para ver cuál es" : "Se desvela al conseguirlo") : current.def.description }}</p>
                    <p v-if="rewards" class="text-sm font-semibold text-balance mt-2">Da {{ rewards }}</p>
                </div>

                <p v-if="current.progress && percent !== null" class="rise font-bold tabular-nums" style="--n: 1">
                    {{ achievementRemainingLabel(current.def, current.progress, you) }}<template v-if="repeats && current.times"> para el siguiente</template>
                    <span class="block text-sm font-normal text-base-content/75">{{ formatNumber(current.progress.current) }} de {{ formatNumber(current.progress.target) }}</span>
                </p>

                <!-- Cuánta gente lo tiene: la barra es el total de jugadores (o cuentas) -->
                <div v-if="current.ownership && !current.secret" class="rise rounded-xl bg-base-200 px-4 py-3" style="--n: 2">
                    <p class="text-sm font-semibold tabular-nums">{{ current.ownership }}</p>
                    <div class="h-2 rounded-full bg-base-content/10 overflow-hidden mt-2" aria-hidden="true">
                        <div v-if="current.def.unlockedPercent" class="owners h-full rounded-full origin-left" :style="{ width: `max(0.5rem, ${current.def.unlockedPercent}%)` }"></div>
                    </div>
                </div>

                <dl v-if="facts.length" class="rise flex flex-wrap gap-2" style="--n: 3">
                    <div v-for="f in facts" :key="f.label" class="grow basis-28 rounded-xl bg-base-200 px-3 py-2.5">
                        <dt class="text-xs text-base-content/75">{{ f.label }}</dt>
                        <dd class="text-sm font-bold">{{ f.value }}</dd>
                    </div>
                </dl>

                <div v-if="(matchHref || shareUrl) && !current.secret" class="rise flex gap-2" style="--n: 4">
                    <a v-if="matchHref" :href="matchHref" class="go btn btn-primary flex-1 rounded-xl gap-2">
                        Ir al partido
                        <svg class="size-4" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M4.5 12h15m0 0-6.75-6.75M19.5 12l-6.75 6.75" /></svg>
                    </a>
                    <button v-if="shareUrl" type="button" class="btn flex-1 rounded-xl gap-2 border-0 shadow-none" :class="copied ? 'bg-success/15 text-success' : 'bg-base-content/8 hover:bg-base-content/15'" @click="share">
                        <svg v-if="copied" class="size-4" fill="none" stroke="currentColor" stroke-width="3" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="m4.5 12.75 6 6 9-13.5" /></svg>
                        <svg v-else class="size-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M7.22 10.9a2.25 2.25 0 1 0 0 2.2m0-2.2c.18.32.28.7.28 1.1s-.1.78-.28 1.1m0-2.2 9.56-5.31m-9.56 7.51 9.56 5.31m0 0a2.25 2.25 0 1 0 3.93 2.19 2.25 2.25 0 0 0-3.93-2.19Zm0-12.82a2.25 2.25 0 1 0 3.93-2.19 2.25 2.25 0 0 0-3.93 2.19Z" /></svg>
                        {{ copied ? "Enlace copiado" : "Compartir" }}
                    </button>
                    <span class="sr-only" role="status">{{ copied ? "Enlace copiado" : "" }}</span>
                </div>
            </div>
        </div>
        <form method="dialog" class="modal-backdrop"><button aria-label="Cerrar">cerrar</button></form>
    </dialog>
</template>

<style scoped>
/* El brillo se apaga hacia abajo: sin eso se ve el corte con el resto de la ventana */
.glow {
    position: absolute;
    inset: 0;
    overflow: hidden;
    background: radial-gradient(circle at 50% 45%, color-mix(in oklab, var(--tone) 38%, transparent), transparent 72%);
    mask: linear-gradient(#000 45%, transparent);
}
.is-got .face {
    background: linear-gradient(145deg, color-mix(in oklab, var(--tone) 75%, white), var(--tone) 45%, color-mix(in oklab, var(--tone) 60%, black));
    box-shadow: 0 10px 30px -8px var(--tone), inset 0 2px 3px rgb(255 255 255 / 0.45);
}
/* La cara es clara por arriba: el icono blanco se despega con su sombra */
.is-got .face svg { filter: drop-shadow(0 1px 2px rgb(0 0 0 / 0.55)); }
.tag { background: color-mix(in oklab, var(--tone) 18%, transparent); }
.owners { background: var(--tone); }
.motes { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
/* Motas de luz que suben despacio */
.mote {
    position: absolute;
    bottom: 12%;
    left: var(--x);
    width: var(--s);
    height: var(--s);
    border-radius: 50%;
    background: color-mix(in oklab, var(--tone) 70%, white);
    box-shadow: 0 0 0.5rem 0.0625rem var(--tone);
    opacity: 0;
}
/* Reflejo que cruza la medalla de vez en cuando */
.shine {
    position: absolute;
    inset: 0;
    background: linear-gradient(115deg, transparent 38%, rgb(255 255 255 / 0.55) 50%, transparent 62%);
    translate: -110% 0;
}
.spark {
    position: absolute;
    left: calc(50% - 0.1875rem);
    top: calc(50% - 0.1875rem);
    width: 0.375rem;
    height: 0.375rem;
    border-radius: 50%;
    background: var(--tone);
    opacity: 0;
}

/* Todo colgado de [open]: así se repite cada vez que se abre */
@media (prefers-reduced-motion: no-preference) {
    .modal[open] .medal { animation: medal-in 0.65s cubic-bezier(0.34, 1.56, 0.64, 1) backwards; }
    .modal[open] .ring-fill { animation: ring-in 1s cubic-bezier(0.22, 1, 0.36, 1) 0.25s backwards; }
    .modal[open] .glow { animation: glow 4s ease-in-out infinite alternate; }
    .modal[open] .mote { animation: mote var(--t) ease-in-out var(--d) infinite; }
    .modal[open] .shine { animation: shine 5s ease-in-out 0.7s infinite; }
    .go svg { transition: translate 0.25s cubic-bezier(0.34, 1.56, 0.64, 1); }
    .go:hover svg { translate: 0.25rem 0; }
    .modal[open] .spark { animation: spark 0.8s ease-out 0.35s both; }
    .modal[open] .rise { animation: rise 0.45s cubic-bezier(0.22, 1, 0.36, 1) calc(0.12s + var(--n) * 60ms) backwards; }
    .modal[open] .owners { animation: owners-in 0.8s cubic-bezier(0.22, 1, 0.36, 1) 0.45s backwards; }
}
/* Sin efectos completos (móvil): la ventana ya entra deslizándose, así que por dentro solo se mueve la
   medalla, con el aro ya puesto (dibujarlo repinta en cada fotograma): cada cosa animada a la vez es una capa.
   Las motas, por encima y a los lados de la medalla (por debajo, la medalla necesitaría su propia capa) */
@media (prefers-reduced-motion: no-preference) {
    :root:not([data-fx="full"]) .modal[open] .rise,
    :root:not([data-fx="full"]) .modal[open] .ring-fill,
    :root:not([data-fx="full"]) .modal[open] .owners,
    :root:not([data-fx="full"]) .modal[open] .glow { animation: none; }
    :root:not([data-fx="full"]) .modal[open] .medal { animation: medal-in 0.45s cubic-bezier(0.34, 1.56, 0.64, 1) 0.1s backwards; }
    :root:not([data-fx="full"]) .modal[open] .shine { animation-delay: 0.9s; animation-iteration-count: 2; }
    :root:not([data-fx="full"]) .modal[open] .mote { animation-delay: calc(var(--d) + 0.8s); }
}
:root:not([data-fx="full"]) .glow { mask: none; background: radial-gradient(closest-side, color-mix(in oklab, var(--tone) 38%, transparent), transparent); }
:root:not([data-fx="full"]) .spark { display: none; }
:root:not([data-fx="full"]) .motes { z-index: 1; top: 3.25rem; }
:root:not([data-fx="full"]) .mote:nth-child(n + 3):not(:nth-child(5)) { display: none; }
@keyframes medal-in { from { opacity: 0; scale: 0.4; rotate: -25deg; } }
@keyframes ring-in { from { stroke-dasharray: 0 100; } }
@keyframes glow { from { opacity: 0.75; } }
@keyframes mote {
    0% { opacity: 0; translate: 0 0; }
    25% { opacity: 0.9; }
    100% { opacity: 0; translate: 0.5rem -7.5rem; }
}
@keyframes shine { 0% { translate: -110% 0; } 18%, 100% { translate: 110% 0; } }
@keyframes spark {
    0% { opacity: 1; transform: rotate(var(--a)) translateX(3rem); }
    100% { opacity: 0; transform: rotate(var(--a)) translateX(var(--far)) scale(0.3); }
}
@keyframes rise { from { opacity: 0; translate: 0 0.75rem; } }
@keyframes owners-in { from { scale: 0 1; } }
</style>
