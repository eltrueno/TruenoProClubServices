<script setup lang="ts">
/**
 * Número que cuenta desde 0 (o desde el valor anterior) cuando entra en pantalla: espera a que
 * se vea de verdad (bien dentro, no asomando por abajo) para que la cuenta no pase sin verse.
 * Si el valor cambia después, vuelve a animar desde donde estaba.
 * Admite texto no numérico (p. ej. "Oro IV"): entonces solo lo muestra.
 */
import { balancedEffects, reducedMotion } from "@/lib/fx"
import { computed, ref, watch } from "vue"
import { useInView } from "@/composables/useInView"

const props = withDefaults(defineProps<{
    value?: number | string | null
    decimals?: number
    /** se añade detrás del número ("%", " OVR"…) */
    suffix?: string
    prefix?: string
    duration?: number
    /** separador de miles */
    grouping?: boolean
}>(), { value: 0, decimals: 0, suffix: "", prefix: "", duration: 1600, grouping: true })

const numeric = computed(() => (typeof props.value === "number" && Number.isFinite(props.value) ? props.value : null))
const text = computed(() => (props.value === null || props.value === undefined ? "" : String(props.value)))

// Con el número entero a la vista (95%, por los medios píxeles) y por encima del 5% inferior de la
// pantalla, tanto al cargar como al hacer scroll (con más margen, lo del borde de abajo se quedaba en 0 a la vista): así se le ve contar en vez de pillarlo terminado
const { target, inView } = useInView({ threshold: 0.95, rootMargin: "0px 0px -5% 0px" })
const displayed = ref(0)
let frame = 0
let from = 0

// toLocaleString con opciones crea un Intl.NumberFormat en cada llamada, y aquí se llama
// en cada fotograma de cada número animado: se crea uno y se reutiliza
const formatter = computed(() => new Intl.NumberFormat("es-ES", {
    minimumFractionDigits: props.decimals,
    maximumFractionDigits: props.decimals,
    useGrouping: props.grouping
}))
// `|| 0`: que un -0 (o un negativo minúsculo redondeado a 0) no salga como "-0"
const format = (n: number) => formatter.value.format(Number(n.toFixed(props.decimals)) || 0)

// Suave al final pero sin dar casi todo el salto de golpe (out-quad): con out-cubic el número
// llegaba casi al final en las primeras décimas y la cuenta apenas se apreciaba
const ease = (t: number) => 1 - (1 - t) * (1 - t)

/** Con efectos equilibrados (móvil) la cuenta va a unos 12 pasos por segundo, y todos los números de la página
 * en el mismo fotograma: cada cambio de texto obliga a repintar una página de varias pantallas de alto */
const STEP_MS = 80

const run = (to: number) => {
    cancelAnimationFrame(frame)
    const reduced = reducedMotion()
    if (reduced || props.duration <= 0) { displayed.value = to; return }
    const start = performance.now()
    const origin = from
    const coarse = balancedEffects()
    const duration = coarse ? Math.min(props.duration, 1000) : props.duration
    let tick = -1
    const step = (now: number) => {
        // El tiempo del primer fotograma puede ser algo anterior a `start` (performance.now() se toma
        // después): sin el max, t salía negativo y la cuenta pasaba por "-0" o "-0,1"
        const t = Math.min(1, Math.max(0, (now - start) / duration))
        const current = Math.floor(now / STEP_MS)
        if (coarse && t < 1 && current === tick) { frame = requestAnimationFrame(step); return }
        tick = current
        displayed.value = origin + (to - origin) * ease(t)
        if (t < 1) frame = requestAnimationFrame(step)
        else from = to
    }
    frame = requestAnimationFrame(step)
}

watch([inView, numeric], ([visible, value]) => {
    if (!visible || value === null) return
    run(value)
}, { immediate: true })
</script>

<template>
    <span ref="target" class="tabular-nums">
        <template v-if="numeric === null">{{ text }}</template>
        <template v-else>{{ prefix }}{{ format(displayed) }}{{ suffix }}</template>
    </span>
</template>
