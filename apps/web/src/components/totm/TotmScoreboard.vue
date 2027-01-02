<script setup lang="ts">
/** El mes de los derbis: cuántos ha ganado cada club y, al abrirlo, todos los partidos. El de esta web, a la izquierda */
import { computed } from "vue"
import { sameClub, type ITotm } from "@trueno-proclub-services/shared"
import ClubCrest from "@/components/ui/ClubCrest.vue"
import { ALL_CLUBS, CLUB, clubNamed } from "@/config/club"
import { routes } from "@/lib/query"

const props = defineProps<{ totm: ITotm }>()
/** Sin derbis aún no se sabe el id de cada club: salen los dos de la comunidad, a cero */
const sides = computed(() => (props.totm.score.length ? props.totm.score.map((s, i) => ({ ...s, i, club: clubNamed(s.name) })) : ALL_CLUBS.map((club, i) => ({ clubId: -i, name: club.name, wins: 0, goals: 0, i, club })))
    .sort((a, b) => Number(sameClub(b.name, CLUB.name)) - Number(sameClub(a.name, CLUB.name))))
const summary = computed(() => {
    const { matches, draws } = props.totm
    if (!matches.length) return "Este mes aún no se ha jugado ninguno"
    return [`${matches.length} ${matches.length === 1 ? "derbi" : "derbis"}`, draws && `${draws} ${draws === 1 ? "empate" : "empates"}`, `${sides.value.map((s) => s.goals).join("-")} en goles`].filter(Boolean).join(" · ")
})
const day = (seconds: number) => new Date(seconds * 1000).toLocaleDateString("es-ES", { day: "numeric", month: "short", timeZone: "Europe/Madrid" })
</script>

<template>
    <section class="rounded-box bg-base-200 shadow-md p-4 sm:p-5" aria-label="Derbis del mes">
        <div class="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
            <template v-for="(s, n) in sides" :key="s.clubId">
                <p v-if="n === 1" class="order-2 text-5xl sm:text-6xl font-black tabular-nums tracking-tighter leading-none" :aria-label="`${sides[0]!.wins} a ${sides[1]!.wins}`">{{ sides[0]!.wins }}<span class="mx-1 text-base-content/50">-</span>{{ sides[1]!.wins }}</p>
                <div class="min-w-0 flex flex-col items-center gap-1.5 text-center" :class="n ? 'order-3' : 'order-1'">
                    <ClubCrest :club="s.club" :name="s.name" class="size-14 sm:size-16" />
                    <span class="text-sm font-bold leading-tight text-balance">{{ s.club?.name ?? s.name }}</span>
                </div>
            </template>
        </div>
        <p class="mt-3 text-center text-sm text-base-content/75">{{ summary }}</p>
        <details v-if="totm.matches.length" class="matches mt-3">
            <summary class="btn btn-sm btn-block rounded-xl bg-base-300 border-0 font-bold">Ver los partidos<svg class="size-2.5 transition-transform" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 9l7 7 7-7" /></svg></summary>
            <ol class="mt-2 grid grid-cols-2 gap-1.5">
                <li v-for="m in totm.matches" :key="m.matchId">
                    <a :href="routes.match(m.matchId)" class="flex items-center gap-2 rounded-lg px-2.5 min-h-11 hover:bg-base-content/8">
                        <ClubCrest v-if="m.winner !== null" :club="sides.find((s) => s.clubId === m.winner)?.club" :name="`${sides.find((s) => s.clubId === m.winner)?.name ?? ''}, que gana`" class="size-5" />
                        <span v-else class="size-5 grid place-items-center text-base-content/65" role="img" aria-label="Empate">=</span>
                        <span class="font-black tabular-nums">{{ sides.map((s) => m.goals[s.i]).join("-") }}</span>
                        <span class="ml-auto text-xs text-base-content/75 whitespace-nowrap">{{ day(m.timestamp) }}</span>
                    </a>
                </li>
            </ol>
        </details>
    </section>
</template>

<style scoped>
summary { list-style: none; }
summary::-webkit-details-marker { display: none; }
.matches[open] summary svg { rotate: 180deg; }
</style>
