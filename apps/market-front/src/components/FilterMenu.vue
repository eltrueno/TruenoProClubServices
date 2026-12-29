<script setup lang="ts">
/**
 * Un filtro del mercado: un botón que dice lo que hay puesto y, al pulsarlo, sus opciones. En escritorio
 * salen debajo del botón; en móvil, en un panel desde abajo. `multiple`: varias a la vez (sin él, una y se cierra).
 */
import { computed, onBeforeUnmount, ref, useId } from "vue"

const props = defineProps<{
    label: string
    options: readonly { value: string; label: string; class?: string }[]
    modelValue: string[]
    multiple?: boolean
    /** opciones en dos columnas (las posiciones) */
    wide?: boolean
    /** siempre hay una elegida (el orden): no se marca como filtro puesto ni se puede quitar */
    required?: boolean
}>()
const emit = defineEmits<{ "update:modelValue": [value: string[]] }>()

const id = `market-filter-${useId()}`
const btn = ref<HTMLButtonElement | null>(null)
const panel = ref<HTMLElement | null>(null)
const open = ref(false)
const picked = computed(() => props.options.filter((o) => props.modelValue.includes(o.value)))
const active = computed(() => !props.required && picked.value.length > 0)
/** «Posición», «DC», «DC, MCD» o «DC +3» */
const text = computed(() => {
    const p = picked.value
    return !p.length ? props.label : p.length <= 2 ? p.map((o) => o.label).join(", ") : `${p[0]!.label} +${p.length - 1}`
})

/** Debajo del botón, sin salirse por los lados (en móvil manda el CSS: va pegado abajo) */
function place() {
    const b = btn.value?.getBoundingClientRect(), p = panel.value
    if (!b || !p) return
    p.style.setProperty("--x", `${Math.max(8, Math.min(b.left, document.documentElement.clientWidth - p.offsetWidth - 8))}px`)
    p.style.setProperty("--y", `${b.bottom + 6}px`)
}
const listen = (on: boolean) => { for (const ev of ["scroll", "resize"] as const) (on ? addEventListener : removeEventListener)(ev, place, { capture: true, passive: true } as AddEventListenerOptions) }
function onToggle(e: Event) {
    open.value = (e as ToggleEvent).newState === "open"
    if (open.value) place()
    listen(open.value)
}
onBeforeUnmount(() => listen(false))

function pick(v: string) {
    const on = props.modelValue.includes(v)
    if (props.multiple) return emit("update:modelValue", on ? props.modelValue.filter((x) => x !== v) : [...props.modelValue, v])
    emit("update:modelValue", on && !props.required ? [] : [v])
    panel.value?.hidePopover()
}
</script>

<template>
    <button ref="btn" type="button" :popovertarget="id" :aria-expanded="open" class="btn btn-sm rounded-full gap-1.5 font-semibold"
        :class="active ? 'btn-primary' : required ? 'btn-ghost' : 'bg-base-100 border-base-content/10'"
        :aria-label="picked.length ? `${label}: ${picked.map((o) => o.label).join(', ')}` : label">
        <slot name="icon" />
        {{ text }}
        <svg class="size-3 opacity-70 transition-transform" :class="open && 'rotate-180'" fill="none" stroke="currentColor" stroke-width="3" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" /></svg>
    </button>
    <div :id="id" ref="panel" popover class="filter-panel bg-base-100 text-base-content shadow-2xl ring-1 ring-base-content/10 p-3" role="group" :aria-label="label" @toggle="onToggle">
        <div class="flex items-center justify-between gap-3 min-h-8 mb-2 px-1">
            <p class="text-xs font-black uppercase tracking-widest text-base-content/70">{{ label }}</p>
            <button v-if="active" type="button" class="btn btn-xs btn-ghost" @click="emit('update:modelValue', [])">Quitar</button>
        </div>
        <div class="grid gap-1" :class="wide ? 'grid-cols-2' : ''">
            <button v-for="o in options" :key="o.value" type="button" class="flex items-center gap-2 rounded-field px-3 py-2.5 sm:py-1.5 text-sm font-semibold text-left cursor-pointer transition-colors hover:bg-base-content/10"
                :class="modelValue.includes(o.value) && 'bg-base-content/10'" :aria-pressed="modelValue.includes(o.value)" @click="pick(o.value)">
                <span v-if="o.class" class="size-2.5 rounded-full shrink-0" :class="o.class" aria-hidden="true"></span>
                <span class="flex-1 whitespace-nowrap">{{ o.label }}</span>
                <svg class="size-4 shrink-0 text-success" :class="!modelValue.includes(o.value) && 'invisible'" fill="none" stroke="currentColor" stroke-width="3" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="m4.5 12.75 6 6 9-13.5" /></svg>
            </button>
        </div>
        <button v-if="multiple" type="button" :popovertarget="id" popovertargetaction="hide" class="sm:hidden btn btn-primary w-full mt-3">Listo</button>
    </div>
</template>

<style scoped>
/* Móvil: panel pegado abajo, a todo el ancho */
.filter-panel {
    position: fixed;
    inset: auto 0 0 0;
    margin: 0;
    width: auto;
    max-width: none;
    max-height: 80dvh;
    overflow-y: auto;
    border: 0;
    border-radius: var(--radius-box) var(--radius-box) 0 0;
    padding-bottom: calc(0.75rem + env(safe-area-inset-bottom));
}
.filter-panel::backdrop { background: rgb(0 0 0 / 0.5); }
@media (min-width: 40rem) {
    .filter-panel {
        inset: var(--y, 0) auto auto var(--x, 0);
        min-width: 13rem;
        border-radius: var(--radius-box);
        padding-bottom: 0.75rem;
    }
    .filter-panel::backdrop { background: transparent; }
}
@media (prefers-reduced-motion: no-preference) {
    .filter-panel { transition: opacity 0.15s ease, translate 0.2s ease, display 0.2s allow-discrete, overlay 0.2s allow-discrete; }
    .filter-panel:not(:popover-open) { opacity: 0; translate: 0 1rem; }
    @starting-style {
        .filter-panel:popover-open { opacity: 0; translate: 0 1rem; }
    }
    @media (min-width: 40rem) {
        .filter-panel:not(:popover-open) { translate: 0 -4px; }
        @starting-style {
            .filter-panel:popover-open { translate: 0 -4px; }
        }
    }
}
</style>
