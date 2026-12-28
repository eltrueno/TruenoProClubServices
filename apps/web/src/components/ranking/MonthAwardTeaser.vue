<script setup lang="ts">
/**
 * El hueco del jugador del mes cuando aún no hay ninguno: su carta con el marco puesto y una silueta, cuánto falta
 * para votar y cómo se gana. Con la votación abierta, lleva a votar.
 */
import { computed } from "vue"
import { ACHIEVEMENT_CATEGORY_ICONS, ACHIEVEMENT_ICONS, MONTH_AWARD, MONTH_VOTE, levelArtUrl, localDay, monthWord, periodName, voteTimeLeft, type IMonthAward } from "@trueno-proclub-services/shared"
import { voteUrl } from "@/lib/accounts"
import { PLAYER_PLACEHOLDER } from "@/lib/playerImage"

const props = defineProps<{ award: IMonthAward }>()
const period = computed(() => props.award.voting?.period ?? props.award.counting ?? props.award.next.period)
const voteMonth = computed(() => new Date(props.award.voting?.opensAt ?? props.award.next.opensAt).toLocaleDateString("es-ES", { month: "long", timeZone: "Europe/Madrid" }))
/** Días de calendario hasta que se abre */
const days = computed(() => localDay(Date.parse(props.award.next.opensAt) / 1000).index - localDay(Date.now() / 1000).index)
const count = computed(() => {
    const { voting, counting } = props.award
    if (voting) return { big: String(voting.voters), text: `${voting.voters === 1 ? "persona ha votado" : "personas han votado"}. ${voteTimeLeft()}` }
    if (counting) return { big: "", text: "Contando los votos: en unos minutos se sabrá" }
    return days.value > 1 ? { big: String(days.value), text: "días para que empiece la votación" } : { big: "", text: days.value === 1 ? "La votación empieza mañana" : "La votación empieza hoy" }
})
const steps = computed(() => [
    { icon: ACHIEVEMENT_ICONS.ball.solid, title: `Juega ${MONTH_VOTE.minGames} partidos`, text: `en ${monthWord(period.value)}, sumando todos los clubes` },
    { icon: ACHIEVEMENT_CATEGORY_ICONS.matches.solid, title: `Vota del 1 al ${MONTH_VOTE.lastDay}`, text: `de ${voteMonth.value}. A ti no te puedes votar` },
    { icon: ACHIEVEMENT_ICONS.crown.solid, title: "Llévate el marco", text: "hasta el siguiente ganador. El título es para siempre" },
])
</script>

<template>
    <article class="teaser relative rounded-box overflow-hidden text-white shadow-md p-4 sm:p-6">
        <div class="flex items-center gap-4 sm:gap-7">
            <div class="teaser-photo relative shrink-0 w-32 sm:w-44 aspect-[3/4] rounded-xl overflow-hidden" aria-hidden="true">
                <img :src="PLAYER_PLACEHOLDER" alt="" loading="lazy" decoding="async" class="absolute inset-x-0 bottom-0 h-[92%] w-full object-cover object-top scale-[1.32] origin-top brightness-0 opacity-70" />
                <span class="absolute inset-x-0 top-[34%] text-center text-6xl sm:text-8xl font-black leading-none">?</span>
                <img :src="levelArtUrl('frame', 'monthPlayer')" alt="" class="absolute inset-0 size-full" />
            </div>
            <div class="min-w-0 flex-1">
                <p class="teaser-tag text-sm font-bold first-letter:uppercase">{{ periodName(period) }}</p>
                <h3 class="mt-0.5 text-2xl sm:text-4xl font-black tracking-tight leading-tight text-balance">{{ award.winners.length ? "¿Quién será el siguiente?" : "¿Quién será el primero?" }}</h3>
                <p class="mt-3 flex items-center gap-2.5 sm:gap-3 text-sm sm:text-base font-semibold leading-tight text-white/90">
                    <span v-if="count.big" class="text-4xl sm:text-6xl font-black tabular-nums leading-none text-white">{{ count.big }}</span>
                    <span class="max-w-52">{{ count.text }}</span>
                </p>
                <a :href="voteUrl()" class="btn btn-sm sm:btn-md rounded-xl border-0 bg-white text-black hover:bg-white/85 mt-4">{{ award.voting ? "Votar" : "Cómo se vota" }}</a>
            </div>
        </div>
        <ol class="mt-4 sm:mt-6 grid sm:grid-cols-3 gap-2 sm:gap-3">
            <li v-for="s in steps" :key="s.title" class="flex items-center gap-3 rounded-xl bg-white/8 px-3 py-2.5">
                <svg class="teaser-tag size-7 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" v-html="s.icon"></svg>
                <span class="min-w-0"><span class="block font-black leading-tight">{{ s.title }}</span><span class="block text-sm text-white/80 leading-snug">{{ s.text }}</span></span>
            </li>
        </ol>
    </article>
</template>

<style scoped>
/* Los mismos azules que la carta del ganador (MonthWinnerCard) */
.teaser { background: radial-gradient(90% 140% at 0% 0%, color-mix(in oklab, #2f74ff 45%, transparent), transparent 65%), #0a0f1d; }
.teaser-photo { background: radial-gradient(70% 45% at 50% 38%, #5b93ff, transparent), linear-gradient(180deg, #2456c4, #0b1020 95%); }
.teaser-tag { color: #8fb8ff; }
</style>
