<script setup lang="ts">
/**
 * «Otro mes» en la barra de /ranking: la lista de los meses ya acabados, cada uno con su Pichichi. Va dentro de la
 * barra, así que la sigue si está pegada. Se cierra al elegir, al tocar fuera o con Escape.
 */
import { onBeforeUnmount, ref, useId, watch } from "vue"
import { ACHIEVEMENT_ICONS, isMonth, periodName, titleRace, type PlayerLook } from "@trueno-proclub-services/shared"
import LevelAvatar from "@trueno-proclub-services/ui/levels/LevelAvatar.vue"

interface PastMonth { period: string; best: { name: string; value: string; image?: string | null; look: PlayerLook | null } | null }
defineProps<{ months: PastMonth[] }>()
/** `month`, `season` o un mes (YYYY-MM) */
const view = defineModel<string>({ required: true })

const id = `months-${useId()}`
const root = ref<HTMLElement | null>(null)
const button = ref<HTMLButtonElement | null>(null)
const open = ref(false)
const pichichi = titleRace("goals").name
const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
/** «Nov 2026» */
const short = (period: string) => `${capital(periodName(period)).slice(0, 3)} ${period.slice(0, 4)}`

function pick(period: string) {
    view.value = period
    open.value = false
    button.value?.focus({ preventScroll: true })
}
const outside = (e: Event) => { if (!root.value?.contains(e.target as Node)) open.value = false }
const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { open.value = false; button.value?.focus({ preventScroll: true }) } }
const unlisten = () => { removeEventListener("pointerdown", outside); removeEventListener("focusin", outside); removeEventListener("keydown", onKey) }
watch(open, (on) => {
    unlisten()
    if (on) { addEventListener("pointerdown", outside); addEventListener("focusin", outside); addEventListener("keydown", onKey) }
})
onBeforeUnmount(unlisten)
</script>

<template>
    <div ref="root" class="relative">
        <button ref="button" type="button" class="trigger" :class="isMonth(view) ? 'on' : open && 'open'" :aria-expanded="open" :aria-controls="id" @click="open = !open">
            <svg class="size-4 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" v-html="ACHIEVEMENT_ICONS.clock.solid"></svg>
            {{ isMonth(view) ? short(view) : "Otro mes" }}
            <svg class="size-2.5 shrink-0 transition-transform" :class="open && 'rotate-180'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 9l7 7 7-7" /></svg>
        </button>
        <Transition name="months">
            <div v-if="open" :id="id" role="group" aria-label="Meses anteriores" class="absolute right-0 top-full mt-2.5 z-10 w-72 max-w-[calc(100vw-1.5rem)] max-h-[min(22rem,60svh)] overflow-y-auto overscroll-contain flex flex-col gap-1 rounded-2xl border border-base-content/15 bg-base-100 p-1.5 shadow-xl">
                <button v-for="m in months" :key="m.period" type="button" :aria-pressed="view === m.period" class="month" @click="pick(m.period)">
                    <LevelAvatar v-if="m.best" :src="m.best.image" :look="m.best.look" class="size-11 shrink-0" />
                    <span class="min-w-0 flex-1">
                        <span class="block font-black leading-tight">{{ capital(periodName(m.period)) }}</span>
                        <span v-if="m.best" class="block truncate text-xs opacity-80">{{ pichichi }}: {{ m.best.name }}, {{ m.best.value }}</span>
                    </span>
                    <svg v-if="view === m.period" class="size-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
                </button>
            </div>
        </Transition>
    </div>
</template>

<style scoped>
/* Como los demás botones de la barra (.tile en TitlesPage) */
.trigger { display: flex; width: 100%; align-items: center; justify-content: center; gap: 0.3125rem; min-height: 2.25rem; padding-inline: 0.25rem; border-radius: 0.75rem; font-size: 0.75rem; font-weight: 700; line-height: 1.1; white-space: nowrap; cursor: pointer; transition: background-color 0.15s; }
.trigger:hover, .trigger.open { background: color-mix(in oklab, var(--color-base-content) 12%, transparent); }
.trigger.on, .month[aria-pressed="true"] { background: var(--color-primary); color: var(--color-primary-content); }
.month { display: flex; align-items: center; gap: 0.75rem; min-height: 3.5rem; padding: 0.375rem 0.75rem 0.375rem 0.5rem; border-radius: 0.75rem; text-align: left; font-size: 0.875rem; cursor: pointer; }
.month:not([aria-pressed="true"]):hover { background: color-mix(in oklab, var(--color-base-content) 10%, transparent); }
.trigger:focus-visible, .month:focus-visible { outline: 2px solid var(--color-base-content); outline-offset: -2px; }
@media (prefers-reduced-motion: no-preference) {
    .months-enter-active, .months-leave-active { transition: opacity 0.15s ease-out, translate 0.15s ease-out; }
    .months-enter-from, .months-leave-to { opacity: 0; translate: 0 -0.375rem; }
}
</style>
