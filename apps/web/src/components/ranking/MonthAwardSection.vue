<script setup lang="ts">
/** El jugador del mes en /ranking: el de `period` (un enlace compartido) o el vigente y, si aún no hay, cuándo se vota */
import { computed } from "vue"
import { MONTH_AWARD, MONTH_VOTE, isMonth, monthAwardName, monthWord, periodName, type IMonthAward } from "@trueno-proclub-services/shared"
import MonthAwardTeaser from "@trueno-proclub-services/ui/levels/MonthAwardTeaser.vue"
import MonthWinnerCard from "@trueno-proclub-services/ui/levels/MonthWinnerCard.vue"
import ShareButton from "@/components/ui/ShareButton.vue"
import { voteUrl } from "@/lib/accounts"
import { communityPlayerUrl, shareUrls } from "@/lib/query"

const props = defineProps<{ award: IMonthAward; period: string | null }>()
const winner = computed(() => props.award.winners.find((w) => w.period === props.period) ?? props.award.current)
/** Un mes concreto que se quedó sin ganador, o que aún no ha pasado por la votación */
const missing = computed(() => isMonth(props.period ?? "") && winner.value?.period !== props.period)
/** «enero», si `next` es diciembre */
const nextVote = computed(() => new Date(props.award.next.opensAt).toLocaleDateString("es-ES", { month: "long", timeZone: "Europe/Madrid" }))
</script>

<template>
    <section id="jugador-del-mes" class="scroll-mt-24" aria-labelledby="jugador-del-mes-titulo">
        <h2 id="jugador-del-mes-titulo" class="text-2xl lg:text-3xl font-black tracking-tight">{{ MONTH_AWARD.name }}</h2>
        <p class="text-sm text-base-content/75 mt-1">Uno solo entre todos los clubes. Lo eligen por votación los jugadores con cuenta.</p>
        <p v-if="missing" class="mt-3 text-sm font-semibold">No hay jugador del mes de {{ periodName(period!) }}.</p>
        <MonthWinnerCard v-if="winner" class="mt-4" :winner="winner" :href="communityPlayerUrl(winner)">
            <template #actions><ShareButton variant="glass" :url="shareUrls.monthAward(winner.period)" :title="`${winner.playerName}, ${monthAwardName(winner.period)}`" /></template>
        </MonthWinnerCard>
        <MonthAwardTeaser v-else class="mt-4" :award="award">
            <a :href="voteUrl()" class="btn btn-sm sm:btn-md rounded-xl border-0 bg-white text-black hover:bg-white/85">{{ award.voting ? "Votar" : "Cómo se vota" }}</a>
        </MonthAwardTeaser>
        <p v-if="winner" class="mt-4 text-sm text-base-content/85">
            <template v-if="award.voting">Ahora se vota el de {{ monthWord(award.voting.period) }}. <a :href="voteUrl()" class="link font-semibold">Votar</a></template>
            <template v-else-if="award.counting">Contando los votos de {{ monthWord(award.counting) }}: en unos minutos se sabrá.</template>
            <template v-else>El de {{ monthWord(award.next.period) }} se vota del 1 al {{ MONTH_VOTE.lastDay }} de {{ nextVote }}. <a :href="voteUrl()" class="link font-semibold">Cómo funciona</a></template>
        </p>
    </section>
</template>
