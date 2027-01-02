<script setup lang="ts">
/** Las reglas del jugador del mes, dibujadas (en /votar): el voto secreto, uno por cuenta y los empates */
import { ACHIEVEMENT_CATEGORY_ICONS, ACHIEVEMENT_ICONS } from "@trueno-proclub-services/shared"
const ties = [{ icon: ACHIEVEMENT_ICONS.crown.solid, text: "Más veces MVP" }, { icon: ACHIEVEMENT_CATEGORY_ICONS.performance.solid, text: "Mejor media" }]
</script>

<template>
    <ul class="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 lg:gap-4">
        <li class="rule">
            <div class="flex flex-col gap-1.5" aria-hidden="true">
                <div v-for="w in ['75%', '45%']" :key="w" class="flex items-center gap-2.5 h-11 rounded-xl bg-base-300 px-3">
                    <svg class="size-5 shrink-0 text-base-content/70" viewBox="0 0 24 24" fill="currentColor" v-html="ACHIEVEMENT_ICONS.padlock.solid"></svg>
                    <span class="flex-1"><span class="block h-2.5 rounded-full bg-base-content/25" :style="{ width: w }"></span></span>
                    <span class="font-black text-lg">?</span>
                </div>
            </div>
            <div><h3>El voto es secreto</h3><p>Se ve cómo se reparten los votos, pero no de quién es cada parte. El ganador sale al cerrar.</p></div>
        </li>
        <li class="rule">
            <div class="flex flex-col gap-1.5" aria-hidden="true">
                <div class="flex items-center gap-2.5 h-11 rounded-xl bg-primary text-primary-content px-3 font-black"><span class="flex-1">Quien más te guste</span><svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg></div>
                <div class="flex items-center gap-2.5 h-11 rounded-xl bg-base-300 px-3 font-bold text-base-content/70"><span class="flex-1 line-through">Tú</span><svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg></div>
            </div>
            <div><h3>Un voto por cuenta</h3><p>Hace falta tener tu jugador vinculado. Lo puedes cambiar hasta que cierre.</p></div>
        </li>
        <li class="rule sm:col-span-2 lg:col-span-1">
            <ol class="flex flex-col gap-1.5">
                <li v-for="(t, i) in ties" :key="t.text" class="flex items-center gap-2.5 h-11 rounded-xl bg-base-300 px-3 font-bold"><span class="w-4 text-center font-black">{{ i + 1 }}</span><span class="flex-1">{{ t.text }}</span><svg class="size-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" v-html="t.icon"></svg></li>
            </ol>
            <div><h3>Si hay empate</h3><p>Gana quien fue más veces MVP ese mes y, si siguen igual, quien tenga mejor media.</p></div>
        </li>
    </ul>
</template>

<style scoped>
.rule { display: flex; flex-direction: column; justify-content: space-between; gap: 1rem; padding: 1rem; border-radius: var(--radius-box); background: var(--color-base-200); box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1); }
h3 { font-size: 1.125rem; font-weight: 900; line-height: 1.2; }
p { margin-top: 0.25rem; font-size: 0.875rem; line-height: 1.4; opacity: 0.85; }
</style>
