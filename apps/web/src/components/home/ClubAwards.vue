<script setup lang="ts">
/**
 * «Los mejores en cada cosa» de la portada: el mejor del club en cada faceta (de las stats por
 * jugador, oficiales y amistosos), cada uno en una carta como las de la plantilla (AwardCard).
 * Las marcas de media o porcentaje piden un mínimo de partidos para no premiar a quien jugó uno.
 * Se oculta si todavía hay pocos partidos.
 */
import { computed, onBeforeMount } from "vue"
import type { PlayerPosition } from "@trueno-proclub-services/shared"
import PlayerStatsEntity from "@/model/PlayerStatsEntity"
import { useMatches } from "@/composables/useMatches"
import { useMembers } from "@/composables/useMembers"
import { usePlayerStats } from "@/composables/usePlayerStats"
import AwardCard from "./AwardCard.vue"

const MIN_CLUB_MATCHES = 10
const MIN_PLAYER_GAMES = 5
const MIN_PASSES = 100

const { matches, loading: matchesLoading, load: loadMatches } = useMatches()
const { load: loadMembers, memberFor } = useMembers()
const { stats, loading: statsLoading, load: loadStats, positionsOf } = usePlayerStats()
onBeforeMount(() => {
    loadMatches()
    loadMembers()
    loadStats()
})

const loading = computed(() => matchesLoading.value || statsLoading.value)
const enoughData = computed(() => matches.value.filter((m) => m.counts).length >= MIN_CLUB_MATCHES)

const totals = computed(() => {
    const byPlayer = new Map<string, PlayerStatsEntity[]>()
    for (const s of [...stats.value.official, ...stats.value.friendly]) {
        if (!s.playerId) continue
        byPlayer.set(s.playerId, [...(byPlayer.get(s.playerId) ?? []), s])
    }
    return [...byPlayer.values()].map((list) => PlayerStatsEntity.aggregate(list))
})

interface Award {
    label: string
    playerId: string
    playerName: string
    big: string
    unit: string
    detail: string
}

const num = (n: number, decimals = 0) => n.toLocaleString("es-ES", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })

const best = (
    label: string,
    pool: PlayerStatsEntity[],
    score: (s: PlayerStatsEntity) => number,
    show: (s: PlayerStatsEntity) => { big: string; unit: string; detail: string }
): Award | null => {
    const winner = pool.filter((s) => score(s) > 0).sort((a, b) => score(b) - score(a))[0]
    return winner ? { label, playerId: winner.playerId, playerName: winner.playerName, ...show(winner) } : null
}

const isPosition = (playerId: string, position: PlayerPosition) => positionsOf(playerId).includes(position)

const awards = computed<Award[]>(() => {
    const all = totals.value
    const regulars = all.filter((s) => s.gamesPlayed >= MIN_PLAYER_GAMES)
    const keepers = regulars.filter((s) => isPosition(s.playerId, "goalkeeper"))
    const defenders = regulars.filter((s) => isPosition(s.playerId, "defender"))
    const passers = regulars.filter((s) => s.passesMade >= MIN_PASSES)
    const passPct = (s: PlayerStatsEntity) => (s.passesSuccess / s.passesMade) * 100
    const tacklesPg = (s: PlayerStatsEntity) => s.tacklesSuccess / s.gamesPlayed

    return [
        best("Máximo goleador", all, (s) => s.goals, (s) => ({ big: num(s.goals), unit: "goles", detail: `${num(s.goalsPerMatch, 2)} por partido en ${s.gamesPlayed}` })),
        best("Mejor asistente", all, (s) => s.assists, (s) => ({ big: num(s.assists), unit: "asistencias", detail: `en ${s.gamesPlayed} partidos` })),
        best("Más MVP", all, (s) => s.manOfTheMatch, (s) => ({ big: num(s.manOfTheMatch), unit: "MVP", detail: `el ${num(s.manOfTheMatchPercent)}% de sus partidos` })),
        best("Mejor media", regulars, (s) => s.ratingAve, (s) => ({ big: num(s.ratingAve, 2), unit: "de media", detail: `en ${s.gamesPlayed} partidos` })),
        best("Mejor portero", keepers, (s) => s.savesPercent, (s) => ({ big: `${num(s.savesPercent)}%`, unit: "paradas", detail: `${s.cleanSheets} partidos a cero` })),
        best("Mejor defensa", defenders, tacklesPg, (s) => ({ big: num(tacklesPg(s), 1), unit: "entradas / p", detail: "entradas ganadas por partido" })),
        best("Mejor pase", passers, passPct, (s) => ({ big: `${num(passPct(s))}%`, unit: "de acierto", detail: `${num(s.passesMade)} pases dados` })),
        best("Más expulsado", all, (s) => s.redCards, (s) => ({ big: num(s.redCards), unit: "rojas", detail: "el que más ha visto la roja" })),
    ].filter(Boolean) as Award[]
})
</script>

<template>
    <div v-if="loading || enoughData" class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 lg:gap-4 max-w-6xl mx-auto reveal-list">
        <template v-if="loading">
            <div v-for="i in 8" :key="i">
                <div class="skeleton h-4 sm:h-4.5 w-28 mx-auto mb-2"></div>
                <div class="skeleton aspect-[3/4] rounded-2xl"></div>
            </div>
        </template>
        <AwardCard v-for="a in loading ? [] : awards" :key="a.label" v-bind="a" :member="memberFor(a.playerId)" :positions="positionsOf(a.playerId)" />
    </div>
</template>
