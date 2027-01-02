<script setup lang="ts">
/** El mes en juego: cuánto falta para que salga el once y qué se puede ver ya. El resto no lo da ni el api */
import { computed } from "vue"
import { localDay } from "@trueno-proclub-services/shared"

/** `shown`: cuántos del once se ven ya */
const props = defineProps<{ closesAt: string; shown: number }>()
/** Días de calendario */
const days = computed(() => localDay(Date.parse(props.closesAt) / 1000).index - localDay(Date.now() / 1000).index)
const time = computed(() => new Date(props.closesAt).toLocaleTimeString("es-ES", { hour: "numeric", minute: "2-digit", timeZone: "Europe/Madrid" }))
const WORDS = ["ninguno", "uno", "dos", "tres", "cuatro"]
</script>

<template>
    <article class="tease rounded-box text-white shadow-md p-4 sm:p-6">
        <p class="flex items-center gap-3 sm:gap-4 font-bold leading-tight">
            <template v-if="days > 1"><span class="text-6xl sm:text-7xl font-black tabular-nums tracking-tighter leading-none">{{ days }}</span><span class="text-lg sm:text-xl max-w-44">días para que salga el once</span></template>
            <span v-else class="text-2xl sm:text-3xl font-black">{{ days === 1 ? "El once sale mañana" : `El once sale hoy a las ${time}` }}</span>
        </p>
        <p class="mt-4 text-sm sm:text-base text-white/90 text-pretty">De momento {{ shown === 1 ? "se ve a uno" : `se ve a ${WORDS[shown] ?? shown}` }} de los once: quien va primero en defensa, en el medio y arriba. Los demás puestos, la estrella y la cara B, el día que salga.</p>
        <p v-if="shown" class="mt-2 text-sm text-white/75">Toca a cualquiera para ver sus números.</p>
    </article>
</template>

<style scoped>
.tease { background: linear-gradient(160deg, var(--color-primary), #0b0c10 85%); }
</style>
