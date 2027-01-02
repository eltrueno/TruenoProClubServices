<script setup lang="ts">
/** El campo: oscuro y neutro, a juego con el resto de la web, con las líneas en `--team`. Los jugadores van en el slot, cada uno con la clase `token` y `--k` (su orden al entrar) */
</script>

<template>
    <div class="pitch-field relative w-full aspect-[68/80] max-[22.5rem]:aspect-[68/100] rounded-3xl overflow-hidden ring-1 ring-base-content/10 shadow-inner">
        <span class="pitch-line absolute inset-3 sm:inset-4 rounded-xl border-2" aria-hidden="true"></span>
        <span class="pitch-line absolute inset-x-3 sm:inset-x-4 top-1/2 border-t-2" aria-hidden="true"></span>
        <span class="pitch-line absolute left-1/2 top-1/2 size-[24%] -translate-1/2 rounded-full border-2" aria-hidden="true"></span>
        <span class="pitch-line absolute left-1/2 top-1/2 size-1.5 -translate-1/2 rounded-full" aria-hidden="true"></span>
        <span class="pitch-line absolute left-1/2 -translate-x-1/2 bottom-3 sm:bottom-4 w-[44%] h-[13%] border-2 border-b-0" aria-hidden="true"></span>
        <span class="pitch-line absolute left-1/2 -translate-x-1/2 bottom-3 sm:bottom-4 w-[20%] h-[5%] border-2 border-b-0" aria-hidden="true"></span>
        <span class="pitch-line absolute left-1/2 -translate-x-1/2 top-3 sm:top-4 w-[44%] h-[13%] border-2 border-t-0" aria-hidden="true"></span>
        <span class="pitch-line absolute left-1/2 -translate-x-1/2 top-3 sm:top-4 w-[20%] h-[5%] border-2 border-t-0" aria-hidden="true"></span>
        <slot />
    </div>
</template>

<!-- Sin scoped: los jugadores van en el slot, así que son de quien usa el campo -->
<style>
/* Franjas de "césped" en el tono del tema, casi imperceptibles */
.pitch-field {
    background: repeating-linear-gradient(180deg,
        color-mix(in oklab, var(--color-base-300) 96%, var(--color-base-content)) 0 10%,
        var(--color-base-300) 10% 20%);
}
/* Líneas en el color del equipo (el del club o el azul del rival) o, sin `--team`, en gris */
.pitch-field > .pitch-line {
    border-color: color-mix(in oklab, var(--team, color-mix(in oklab, var(--color-base-content) 35%, transparent)) 65%, transparent);
}
.pitch-field > .pitch-line:not([class*="border"]) {
    background: color-mix(in oklab, var(--team, color-mix(in oklab, var(--color-base-content) 35%, transparent)) 80%, transparent);
}
.pitch-field > .token:is(:hover, :focus-visible) .face > :first-child {
    scale: 1.08;
}
.pitch-field > .token.is-selected .face > :first-child {
    scale: 1.15;
    box-shadow: 0 0 0 4px color-mix(in oklab, var(--color-base-content) 35%, transparent), 0 10px 25px rgb(0 0 0 / 0.4);
}
.pitch-field > .token:focus-visible .face {
    outline: 3px solid white;
    outline-offset: 4px;
    border-radius: 9999px;
}
@media (prefers-reduced-motion: no-preference) {
    :root[data-fx="full"] .pitch-field > .token { animation: pitch-token-in 0.5s cubic-bezier(0.34, 1.56, 0.64, 1) backwards; animation-delay: calc(var(--k, 0) * 45ms); }
}
@keyframes pitch-token-in { from { opacity: 0; scale: 0.5; translate: -50% -20%; } }
</style>
