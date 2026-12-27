<script setup lang="ts">
/**
 * Aviso de que se puede votar al jugador del mes (en accounts). Los primeros días del mes; el resto no pinta nada ni pide
 * nada. Sale ya con el plazo, que se sabe sin el api, y la gente que ha votado llega después.
 */
import { onMounted } from "vue"
import { MONTH_VOTE, monthAwardName, voteTimeLeft, votingPeriod } from "@trueno-proclub-services/shared"
import { useMonthAward } from "@/composables/useMonthAward"
import { voteUrl } from "@/lib/accounts"

const period = votingPeriod()
const { data, loaded, load } = useMonthAward()
onMounted(() => { if (period) void load() })
</script>

<template>
    <a v-if="period && (!loaded || data?.voting)" :href="voteUrl()" class="vote-banner group flex items-center gap-3 sm:gap-4 rounded-box px-4 py-3 text-white shadow-md">
        <svg class="size-9 shrink-0 text-white" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.2l2.4 5.6 6 .5-4.6 4 1.4 5.9-5.2-3.2-5.2 3.2 1.4-5.9-4.6-4 6-.5z" /></svg>
        <span class="min-w-0 flex-1">
            <span class="block font-black leading-tight sm:text-lg">Vota al {{ monthAwardName(period) }}</span>
            <span class="block text-sm text-white/85">{{ voteTimeLeft() }}<template v-if="data?.voting?.voters">. {{ data.voting.voters === 1 ? "Ha votado 1 persona" : `Han votado ${data.voting.voters} personas` }}</template><template v-else>. Se vota hasta el día {{ MONTH_VOTE.lastDay }}</template></span>
        </span>
        <span class="btn btn-sm rounded-xl border-0 bg-white text-black shrink-0 group-hover:bg-white/85">Votar</span>
    </a>
</template>

<style scoped>
.vote-banner { background: linear-gradient(90deg, #123a9c, #0a0f1d); }
</style>
