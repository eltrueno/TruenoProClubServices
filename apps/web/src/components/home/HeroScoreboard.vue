<script setup lang="ts">
/**
 * Marcador de estadio del hero: el último partido en grande (escudos, resultado en casillas tipo
 * videomarcador, goleadores de los dos equipos y MVP) y debajo la forma de los últimos cinco.
 * El resultado entra rodando al cargar; el color de la casilla y su brillo dicen si se ganó.
 * Los nombres llevan a la ficha y «Ver partido» al partido (la tarjeta no es un enlace entero
 * porque dentro hay otros).
 */
import { computed, onBeforeMount } from "vue"
import { useMatches } from "@/composables/useMatches"
import { hasProfile, routes } from "@/lib/query"
import { translateMatchType } from "@/i18n/translations"
import { CLUB, OTHER_CLUBS, type ClubData } from "@/config/club"
import type { ClubMatchListEntity } from "@/model/match/ClubMatchEntity"
import ScoreDigits from "@/components/ui/ScoreDigits.vue"
import ClubCrest from "@/components/ui/ClubCrest.vue"
import { flyMatchOnClick } from "@/lib/matchTransition"
import EmptyState from "@/components/ui/EmptyState.vue"
import MvpIcon from "@/components/ui/MvpIcon.vue"
import GoalIcon from "@/components/ui/GoalIcon.vue"

// Solo los últimos partidos (pocos KB): el marcador sale sin esperar a la lista completa
const { recent: latest, recentLoading: loading, recentHasError: hasError, loadRecent } = useMatches()
onBeforeMount(loadRecent)

const match = computed<ClubMatchListEntity | undefined>(() => latest.value[0])
// La forma solo con los que cuentan (los nulos no)
const form = computed(() => latest.value.filter((m) => m.counts).slice(0, 5))

/** El rival es otro club de la comunidad: va con su escudo */
const rivalClub = computed<ClubData | undefined>(() => {
    const name = match.value?.opponentClub.name.trim().toLowerCase()
    return name ? OTHER_CLUBS.find((c) => c.name.trim().toLowerCase() === name) : undefined
})

const scorers = (side: "ourClub" | "opponentClub") =>
    (match.value?.[side].players ?? []).filter((p) => p.goals > 0).sort((a, b) => b.goals - a.goals)
const ourScorers = computed(() => scorers("ourClub"))
const theirScorers = computed(() => scorers("opponentClub"))
const mvp = computed(() => {
    const m = match.value
    if (!m) return null
    const ours = m.ourClub.players.find((p) => p.manOfTheMatch)
    if (ours) return { name: ours.playerName, playerId: ours.playerId, ours: true }
    const theirs = m.opponentClub.players.find((p) => p.manOfTheMatch)
    return theirs ? { name: theirs.playerName, playerId: null, ours: false } : null
})

const RESULT = {
    win: { label: "Victoria", chip: "bg-success text-success-content" },
    loose: { label: "Derrota", chip: "bg-error text-error-content" },
    tie: { label: "Empate", chip: "bg-base-content text-base-100" },
} as const
const result = computed(() => (match.value?.voided ? null : RESULT[match.value?.result ?? "tie"]))

const FORM_CLASS: Record<string, string> = { win: "bg-success text-success-content", loose: "bg-error text-error-content", tie: "bg-base-content/70 text-base-100" }
const FORM_LETTER: Record<string, string> = { win: "V", loose: "D", tie: "E" }

const when = computed(() => {
    const ts = match.value?.timestamp
    if (!ts) return ""
    const d = new Date(ts * 1000)
    const today = d.toDateString() === new Date().toDateString()
    const time = d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })
    return today ? `Hoy, ${time}` : `${d.toLocaleDateString("es-ES", { weekday: "short", day: "numeric", month: "short" })} · ${time}`
})
</script>

<template>
    <div data-fly-root class="scoreboard glass-card w-full max-w-3xl mx-auto rounded-3xl text-left">
        <!-- Cargando: el mismo alto que el marcador, para que no salte -->
        <div v-if="loading" class="p-4 sm:p-7 space-y-5" aria-busy="true">
            <div class="skeleton h-4 w-52"></div>
            <div class="flex items-center justify-between gap-4">
                <div class="skeleton size-16 sm:size-20 rounded-full"></div>
                <div class="skeleton h-20 sm:h-24 w-44 sm:w-56 rounded-2xl"></div>
                <div class="skeleton size-16 sm:size-20 rounded-full"></div>
            </div>
            <div class="skeleton h-4 w-full"></div>
        </div>

        <EmptyState v-else-if="hasError || !match" compact icon="ball" title="Todavía no hay partidos" text="El último saldrá aquí en cuanto se juegue." class="p-6" />

        <template v-else>
            <div class="p-4 sm:p-7">
                <!-- Cabecera: tipo, fecha y resultado -->
                <div class="flex items-start sm:items-center justify-between gap-3 text-[0.6875rem] sm:text-xs uppercase tracking-[0.18em] font-black text-base-content/65">
                    <span class="min-w-0">Último partido · {{ translateMatchType(match.matchType) }}<span class="hidden sm:inline"> · </span><span class="block sm:inline normal-case tracking-normal font-bold">{{ when }}</span></span>
                    <span v-if="match.voided" class="badge badge-sm badge-neutral shrink-0" title="Nadie llegó a 15': no cuenta para nada">Nulo</span>
                    <span v-else-if="result" class="shrink-0 rounded-full px-2.5 py-1 text-[0.6875rem] tracking-widest" :class="result.chip">{{ result.label }}</span>
                </div>

                <!-- Escudos y marcador -->
                <div class="mt-5 grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-6">
                    <div class="flex flex-col items-center gap-2 text-center min-w-0">
                        <ClubCrest :club="CLUB" :name="match.ourClub.name" class="size-14 sm:size-20" />
                        <span class="font-black sm:uppercase text-[0.7rem] sm:text-sm sm:tracking-wide leading-tight line-clamp-2 max-w-full">{{ match.ourClub.name }}</span>
                    </div>

                    <div class="flex flex-col items-center">
                        <ScoreDigits data-fly-score animate :us="match.ourClub.matchStats.goals" :them="match.opponentClub.matchStats.goals"
                            :result="match.result" :voided="!!match.voided" />
                        <span v-if="match.winnerByPen" class="mt-2 text-xs font-bold text-base-content/65">pen. {{ match.ourClub.penaltiesScore ?? "?" }}–{{ match.opponentClub.penaltiesScore ?? "?" }}</span>
                    </div>

                    <div class="flex flex-col items-center gap-2 text-center min-w-0">
                        <ClubCrest :data-fly-rival="rivalClub ? '' : undefined" :club="rivalClub" :name="match.opponentClub.name" class="size-14 sm:size-20" />
                        <span class="font-black sm:uppercase text-[0.7rem] sm:text-sm sm:tracking-wide leading-tight line-clamp-2 max-w-full text-base-content/80">{{ match.opponentClub.name }}</span>
                    </div>
                </div>

                <!-- Goleadores de cada lado y MVP -->
                <div v-if="ourScorers.length || theirScorers.length || mvp" class="mt-5 grid grid-cols-2 gap-4 text-xs sm:text-sm">
                    <ul class="flex flex-col min-w-0">
                        <li v-for="p in ourScorers" :key="p.playerId || p.playerName" class="flex min-h-7 items-center gap-1.5 min-w-0">
                            <GoalIcon class="size-3.5 shrink-0 text-base-content/65" />
                            <a v-if="hasProfile(p.playerId, p.playerName)" :href="routes.player(p.playerId)" class="font-bold truncate hover:text-primary transition-colors">{{ p.playerName }}</a>
                            <span v-else class="font-bold truncate">{{ p.playerName }}</span>
                            <span v-if="p.goals > 1" class="text-base-content/65 shrink-0">×{{ p.goals }}</span>
                        </li>
                    </ul>
                    <ul class="flex flex-col min-w-0 items-end text-right">
                        <li v-for="p in theirScorers" :key="p.playerId || p.playerName" class="flex min-h-7 items-center gap-1.5 min-w-0 text-base-content/70">
                            <span v-if="p.goals > 1" class="text-base-content/65 shrink-0">×{{ p.goals }}</span>
                            <span class="truncate">{{ p.playerName }}</span>
                            <GoalIcon class="size-3.5 shrink-0 text-base-content/65" />
                        </li>
                    </ul>
                </div>
            </div>

            <!-- Pie: MVP, forma y enlace al partido -->
            <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-base-content/10 px-4 sm:px-7 py-4">
                <div class="flex items-center gap-4 min-w-0">
                    <span v-if="mvp" class="flex items-center gap-1.5 text-xs sm:text-sm min-w-0">
                        <MvpIcon class="size-4 shrink-0 text-warning" />
                        <span class="uppercase tracking-widest text-[0.6875rem] font-black text-base-content/65">MVP</span>
                        <a v-if="hasProfile(mvp.playerId, mvp.name)" :href="routes.player(mvp.playerId)" class="font-bold truncate hover:text-primary transition-colors">{{ mvp.name }}</a>
                        <span v-else class="font-bold truncate text-base-content/70">{{ mvp.name }}</span>
                    </span>
                    <span v-if="form.length" class="flex items-center gap-1.5" aria-label="Forma: últimos cinco partidos, el más reciente primero">
                        <a v-for="(m, i) in form" :key="m.matchId" :href="routes.match(m.matchId)"
                            class="form-tile size-6 sm:size-7 rounded-md grid place-items-center font-black text-[0.6875rem] sm:text-xs transition-transform hover:scale-110"
                            :class="FORM_CLASS[m.result]" :style="{ '--d': `${500 + i * 70}ms` }"
                            :title="`${m.ourClub.matchStats.goals}-${m.opponentClub.matchStats.goals} vs ${m.opponentClub.name}`">{{ FORM_LETTER[m.result] }}</a>
                    </span>
                </div>
                <a :href="routes.match(match.matchId)" @click="flyMatchOnClick($event, match.matchId)" class="group btn btn-sm btn-ghost rounded-xl font-bold gap-1.5 ml-auto">
                    Ver partido
                    <svg class="size-4 transition-transform group-hover:translate-x-0.5" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M5 12h14m-5-5 5 5-5 5" /></svg>
                </a>
            </div>
        </template>
    </div>
</template>

<style scoped>
@keyframes tile-in {
    from { opacity: 0; scale: 0.4; }
}
@media (prefers-reduced-motion: no-preference) {
    .form-tile { animation: tile-in 0.45s cubic-bezier(0.34, 1.56, 0.64, 1) var(--d, 0ms) backwards; }
}
</style>
