<script setup lang="ts">
/** El jugador de un mes: su carta con el marco del premio, los votos y lo que hizo ese mes. Sobre fondo oscuro. Igual en web y accounts */
import { computed } from "vue"
import { MONTH_AWARD, backgroundUrl, decimal, levelArtUrl, periodName, type IMonthWinner } from "@trueno-proclub-services/shared"
import { PLAYER_PLACEHOLDER, onPlayerImageError } from "../lib/playerImage"

const props = defineProps<{ winner: IMonthWinner; href: string }>()
defineSlots<{ actions?(): unknown }>()
const stats = computed(() => [
    ["Partidos", props.winner.games], ["Goles", props.winner.goals], ["Asistencias", props.winner.assists], ["MVP", props.winner.motm], ["Media", decimal(props.winner.rating)],
] as const)
</script>

<template>
    <article class="winner relative rounded-box overflow-hidden text-white shadow-md p-4 sm:p-6 flex items-center gap-4 sm:gap-7">
        <a :href="href" class="winner-photo relative shrink-0 w-32 sm:w-44 aspect-[3/4] rounded-xl overflow-hidden" tabindex="-1" aria-hidden="true">
            <img v-if="winner.look.background" :src="backgroundUrl(winner.look.background)" alt="" class="absolute inset-0 size-full object-cover" />
            <img :src="winner.imageUrl || PLAYER_PLACEHOLDER" alt="" loading="lazy" decoding="async" class="photo-shadow-lg absolute inset-x-0 bottom-0 h-[92%] w-full object-cover object-top scale-[1.32] origin-top" @error="onPlayerImageError" />
            <img :src="levelArtUrl('frame', 'monthPlayer')" alt="" class="absolute inset-0 size-full" />
        </a>
        <div class="min-w-0 flex-1">
            <p class="winner-tag text-xs sm:text-sm font-black uppercase tracking-widest">{{ MONTH_AWARD.name }}</p>
            <p class="text-sm sm:text-base font-semibold text-white/85 first-letter:uppercase">{{ periodName(winner.period) }}</p>
            <h3 class="mt-1 text-2xl sm:text-4xl font-black tracking-tight leading-tight wrap-anywhere"><a :href="href" class="hover:underline">{{ winner.playerName }}</a></h3>
            <p class="mt-1 text-sm sm:text-base text-white/85">{{ winner.votes }} de {{ winner.voters }} {{ winner.voters === 1 ? "voto" : "votos" }}</p>
            <dl class="mt-3 sm:mt-4 grid grid-cols-3 sm:flex sm:flex-wrap gap-x-4 sm:gap-x-7 gap-y-2">
                <div v-for="[label, value] in stats" :key="label" class="flex flex-col-reverse">
                    <dt class="text-xs text-white/80">{{ label }}</dt>
                    <dd class="text-lg sm:text-2xl font-black tabular-nums leading-none">{{ value }}</dd>
                </div>
            </dl>
        </div>
        <div v-if="$slots.actions" class="absolute top-3 right-3"><slot name="actions" /></div>
    </article>
</template>

<style scoped>
.winner { background: radial-gradient(90% 140% at 0% 0%, color-mix(in oklab, #2f74ff 45%, transparent), transparent 65%), #0a0f1d; }
.winner-photo { background: linear-gradient(180deg, var(--color-primary) 10%, #0b0c10 95%); }
.winner-tag { color: #8fb8ff; }
</style>
