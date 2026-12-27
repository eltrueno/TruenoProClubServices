<script setup lang="ts">
/** Aviso de que se puede votar al jugador del mes. Solo los días de la votación, y a quien ya ha votado no le sale */
import { ref, watch } from "vue"
import { monthAwardName, voteTimeLeft, votingPeriod } from "@trueno-proclub-services/shared"
import { useAccount } from "@/composables/useAccount"
import { getMyVote } from "@/lib/monthAward"

const period = votingPeriod()
const { isPending, isLoggedIn } = useAccount()
const show = ref(false)
watch([isPending, isLoggedIn], async ([pending, logged]) => {
    if (!period || pending) return
    show.value = logged ? await getMyVote().then((v) => !v.candidateId, () => false) : true
}, { immediate: true })
</script>

<template>
    <a v-if="period && show" href="/votar" class="vote-notice group flex items-center gap-3 rounded-box px-4 py-3 text-white shadow-md">
        <svg class="size-9 shrink-0 text-white" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.2l2.4 5.6 6 .5-4.6 4 1.4 5.9-5.2-3.2-5.2 3.2 1.4-5.9-4.6-4 6-.5z" /></svg>
        <span class="min-w-0 flex-1">
            <span class="block font-black leading-tight">Vota al {{ monthAwardName(period) }}</span>
            <span class="block text-sm text-white/85">{{ voteTimeLeft() }}</span>
        </span>
        <span class="btn btn-sm rounded-xl border-0 bg-white text-black shrink-0 group-hover:bg-white/85">Votar</span>
    </a>
</template>

<style scoped>
.vote-notice { background: linear-gradient(90deg, #123a9c, #0a0f1d); }
</style>
