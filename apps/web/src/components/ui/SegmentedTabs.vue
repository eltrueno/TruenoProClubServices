<script setup lang="ts" generic="K extends string">
/**
 * Pestañas como control segmentado: un carril suave con una pastilla que se desliza bajo la activa
 * (fichas de jugador y de partido). El nombre se ve siempre: bajo el icono y, desde sm, a su lado;
 * `short`: nombre corto para cuando no cabe el entero. `compact`: más bajas (barra pegada arriba al
 * hacer scroll), con el nombre al lado desde lg.
 * La pastilla se coloca midiendo el botón activo (y se recoloca si cambia el ancho).
 */
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue"

const props = withDefaults(defineProps<{
    tabs: readonly { key: K; label: string; short?: string; icon: string }[]
    compact?: boolean
}>(), { compact: false })
const model = defineModel<K>({ required: true })
const emit = defineEmits<{ select: [key: K] }>()

const track = ref<HTMLElement | null>(null)
const pill = ref({ x: 0, w: 0, ready: false })
function place() {
    const el = track.value?.querySelector<HTMLElement>(`[data-key="${CSS.escape(model.value)}"]`)
    if (!el) return
    pill.value = { x: el.offsetLeft, w: el.offsetWidth, ready: true }
}
let ro: ResizeObserver | null = null
onMounted(() => {
    place()
    ro = new ResizeObserver(place)
    if (track.value) ro.observe(track.value)
})
onBeforeUnmount(() => ro?.disconnect())
watch([model, () => props.compact], () => nextTick(place))

function choose(key: K) {
    emit("select", key)
}
</script>

<template>
    <div ref="track" class="seg relative flex rounded-2xl p-1 bg-base-content/6 ring-1 ring-inset ring-base-content/8" :class="compact && 'is-compact'">
        <span class="pill absolute top-1 bottom-1 left-0 rounded-xl bg-base-100 dark:bg-base-300 shadow-md shadow-black/10 ring-1 ring-base-content/10"
            :style="{ width: `${pill.w}px`, translate: `${pill.x}px 0`, opacity: pill.ready ? 1 : 0 }" aria-hidden="true">
            <span class="absolute left-1/2 -translate-x-1/2 bottom-1 h-0.5 w-6 rounded-full bg-primary"></span>
        </span>
        <button v-for="tab in tabs" :key="tab.key" type="button" :data-key="tab.key"
            :aria-pressed="model === tab.key" :aria-label="tab.label" @click="choose(tab.key)"
            class="relative z-10 flex-1 min-w-0 flex items-center justify-center rounded-xl cursor-pointer transition-colors duration-200"
            :class="[
                compact ? 'flex-col lg:flex-row gap-0.5 lg:gap-2 py-1 lg:py-2' : 'flex-col sm:flex-row gap-1 sm:gap-2 py-2.5 sm:py-3',
                model === tab.key ? 'text-base-content' : 'text-base-content/80 hover:text-base-content',
            ]">
            <svg class="size-5 shrink-0 transition-colors" :class="model === tab.key ? 'text-primary' : ''" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" :d="tab.icon" />
            </svg>
            <span class="max-w-full truncate leading-tight" :class="[tab.short ? 'text-[0.6875rem] font-bold lg:text-xs lg:font-black lg:uppercase lg:tracking-wider' : 'text-[0.7rem] font-black uppercase tracking-wider', compact ? 'lg:text-xs' : 'sm:text-xs']">
                <template v-if="tab.short"><span class="lg:hidden">{{ tab.short }}</span><span class="hidden lg:inline">{{ tab.label }}</span></template>
                <template v-else>{{ tab.label }}</template>
            </span>
        </button>
    </div>
</template>

<style scoped>
.pill {
    transition: translate 0.35s cubic-bezier(0.22, 1, 0.36, 1), width 0.35s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.2s;
}
@media (prefers-reduced-motion: reduce) {
    .pill { transition: none; }
}
</style>
