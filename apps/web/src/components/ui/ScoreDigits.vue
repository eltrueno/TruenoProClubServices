<script setup lang="ts">
/**
 * Marcador en casillas de videomarcador: oscuras en los dos temas, con el número iluminado del color
 * del resultado (verde, rojo o blanco). Lo usan el hero de la portada y la cabecera del partido.
 * - `animate`: los números entran rodando y cuentan desde 0 (en la portada); sin él, quietos.
 * - `voided`: apagado y tachado (partido nulo).
 * - `variant="plain"`: sin casillas, solo los números grandes (cabecera del partido).
 * - `vtName`: nombre fijo de la View Transition (en la cabecera del partido, donde aterriza el vuelo;
 *   ver lib/matchTransition.ts). `data-score` y `data-result` dicen el marcador a quien lo recoge.
 */
import AnimatedNumber from "./AnimatedNumber.vue"

const props = withDefaults(defineProps<{
    us: number
    them: number
    result?: "win" | "loose" | "tie" | null
    voided?: boolean
    animate?: boolean
    size?: "md" | "lg"
    variant?: "led" | "plain"
    vtName?: string
}>(), { result: null, voided: false, animate: false, size: "lg", variant: "led", vtName: undefined })

</script>

<template>
    <span class="score-digits inline-flex items-center gap-2 sm:gap-3" :class="[size, variant, { 'is-voided': voided, animate }]"
        :style="vtName ? { viewTransitionName: vtName } : undefined"
        :data-score="`${us}-${them}`" :data-result="voided ? 'void' : props.result ?? ''"
        role="img" :aria-label="`${us} a ${them}${voided ? ' (nulo)' : ''}`">
        <span class="digit" data-digit style="--d: 150ms" aria-hidden="true">
            <AnimatedNumber v-if="animate" :value="us" :duration="900" />
            <template v-else>{{ us }}</template>
        </span>
        <span class="sep" aria-hidden="true">{{ variant === "plain" ? "–" : ":" }}</span>
        <span class="digit" data-digit style="--d: 300ms" aria-hidden="true">
            <AnimatedNumber v-if="animate" :value="them" :duration="900" />
            <template v-else>{{ them }}</template>
        </span>
    </span>
</template>

<style scoped>
.digit {
    display: grid;
    place-items: center;
    min-width: 1.35em;
    padding: 0.1em 0.2em;
    border-radius: 0.22em;
    font-weight: 900;
    line-height: 1;
    letter-spacing: -0.04em;
    font-variant-numeric: tabular-nums;
    color: #fff;
    background: linear-gradient(180deg, #0c0d11, #1b1e26);
    box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.08), inset 0 -0.5em 1em rgb(0 0 0 / 0.35), 0 0 0 1px rgb(255 255 255 / 0.06);
    text-shadow: 0 0 0.35em var(--glow, transparent);
}
.lg .digit { font-size: clamp(2.75rem, 9vw, 5.5rem); }
.md .digit { font-size: clamp(2.25rem, 7vw, 4rem); }
.sep {
    font-weight: 900;
    font-size: 0.6em;
    color: color-mix(in oklab, var(--color-base-content) 30%, transparent);
}
.lg .sep { font-size: clamp(1.75rem, 5vw, 3rem); }
.md .sep { font-size: clamp(1.5rem, 4vw, 2.25rem); }
/* El brillo según data-result (así también lo pinta el esqueleto al que llega el vuelo) */
[data-result="win"] { --glow: color-mix(in oklab, var(--color-success) 70%, transparent); }
[data-result="loose"] { --glow: color-mix(in oklab, var(--color-error) 70%, transparent); }
[data-result="tie"] { --glow: rgb(255 255 255 / 0.35); }
/* Sencillo: los números a pelo, del color del texto */
.plain .digit {
    min-width: 0;
    padding: 0;
    color: inherit;
    background: none;
    box-shadow: none;
    text-shadow: none;
    font-size: clamp(3rem, 13vw, 5.5rem);
}
.plain .sep { font-size: clamp(2rem, 8vw, 3.5rem); color: color-mix(in oklab, var(--color-base-content) 25%, transparent); }
.is-voided .digit { opacity: 0.45; text-decoration: line-through; text-decoration-thickness: 0.08em; }

@keyframes digit-in {
    from { opacity: 0; translate: 0 -0.4em; filter: blur(8px); }
}
@media (prefers-reduced-motion: no-preference) {
    .animate .digit { animation: digit-in 0.7s cubic-bezier(0.22, 1, 0.36, 1) var(--d, 0ms) backwards; }
}
</style>
