<script setup lang="ts">
/**
 * «El club en cifras» de la portada, en rejilla bento: el jugador del momento en grande (mejor media
 * de los últimos cinco partidos), la racha actual y los porcentajes del club en casillas, y debajo el
 * reparto de goles por posición y las curiosidades. Todo calculado de los partidos (los nulos no cuentan).
 */
import { computed, onBeforeMount } from "vue"
import { useMatches } from "@/composables/useMatches"
import { useMembers } from "@/composables/useMembers"
import { usePlayerStats } from "@/composables/usePlayerStats"
import { useInView } from "@/composables/useInView"
import { routes } from "@/lib/query"
import { playerImage, onPlayerImageError } from "@/lib/playerImage"
import { flyPhotoOnClick } from "@/lib/playerPhotoTransition"
import { translatePosition } from "@/i18n/translations"
import AnimatedNumber from "@/components/ui/AnimatedNumber.vue"
import PlayerCard from "@/components/ui/PlayerCard.vue"
import EmptyState from "@/components/ui/EmptyState.vue"

const { matches: allMatches, latest, loading, load: loadMatches } = useMatches()
// Los partidos nulos se ven en la lista, pero no cuentan para rachas ni récords
const matches = computed(() => allMatches.value.filter((m) => m.counts))
const { load: loadMembers, memberFor } = useMembers()
const { stats, load: loadStats, positionsOf } = usePlayerStats()

onBeforeMount(() => {
    loadMatches()
    loadMembers()
    loadStats()
})

const sorted = computed(() => [...matches.value].sort((a, b) => b.timestamp - a.timestamp))

/** Racha actual: cuántos partidos seguidos sin perder / ganando, desde el último */
const currentStreak = computed(() => {
    const list = sorted.value
    if (list.length === 0) return null
    const first = list[0].result
    let count = 0
    for (const m of list) {
        if (m.result !== first) break
        count++
    }
    const label = first === "win" ? "victorias seguidas" : first === "loose" ? "derrotas seguidas" : "empates seguidos"
    return { count, label, result: first }
})

/** Partido más loco: el de más goles entre los dos equipos */
const wildestMatch = computed(() => {
    let best: { total: number; match: (typeof matches.value)[number] } | null = null
    for (const m of matches.value) {
        const total = m.ourClub.matchStats.goals + m.opponentClub.matchStats.goals
        if (!best || total > best.total) best = { total, match: m }
    }
    return best
})

/** Tandas de penaltis y partidos ganados por abandono del rival */
const specials = computed(() => ({
    penalties: matches.value.filter((m) => m.winnerByPen).length,
    dnf: matches.value.filter((m) => m.winnerByDnf).length,
    playoff: matches.value.filter((m) => m.matchType === "playoff").length
}))

/** Precisión del club: tiros, pases y entradas acumulados */
const accuracy = computed(() => {
    let shots = 0, goals = 0, passes = 0, passesOk = 0, tackles = 0, tacklesOk = 0
    for (const m of matches.value) {
        const s = m.ourClub.matchStats
        shots += s.shots ?? 0
        goals += s.goals ?? 0
        passes += s.passesMade ?? 0
        passesOk += s.passesSuccess ?? 0
        tackles += s.tacklesMade ?? 0
        tacklesOk += s.tackleSuccess ?? 0
    }
    return {
        shotRate: shots > 0 ? (goals / shots) * 100 : 0,
        passRate: passes > 0 ? (passesOk / passes) * 100 : 0,
        tackleRate: tackles > 0 ? (tacklesOk / tackles) * 100 : 0,
        passes
    }
})

/** Reparto de goles del club por posición de quien los marcó */
const goalsByPosition = computed(() => {
    const totals = new Map<string, number>()
    for (const s of [...stats.value.official, ...stats.value.friendly]) {
        if (!s.playerId || !s.goals) continue
        totals.set(s.position, (totals.get(s.position) ?? 0) + s.goals)
    }
    const all = [...totals.values()].reduce((a, b) => a + b, 0)
    if (all === 0) return []
    return [...totals.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([position, goals]) => ({ position, goals, percent: (goals / all) * 100 }))
})

/** Quién no se pierde una: más partidos jugados */
const mostPresent = computed(() => {
    const games = new Map<string, number>()
    for (const m of matches.value) {
        for (const p of m.ourClub.players) {
            if (!p.played || !p.playerId) continue
            games.set(p.playerId, (games.get(p.playerId) ?? 0) + 1)
        }
    }
    const top = [...games.entries()].sort((a, b) => b[1] - a[1])[0]
    if (!top) return null
    const [playerId, count] = top
    return { playerId, count, percent: matches.value.length > 0 ? (count / matches.value.length) * 100 : 0 }
})

/** Hora a la que suele jugar el club */
const favouriteHour = computed(() => {
    if (matches.value.length === 0) return null
    const hours = new Array(24).fill(0)
    for (const m of matches.value) hours[new Date(m.timestamp * 1000).getHours()]++
    const hour = hours.indexOf(Math.max(...hours))
    return { hour, count: hours[hour] }
})

/** Jugador del momento: mejor media de los últimos 5 partidos entre quienes jugaron al menos 2 */
const playerOfTheMoment = computed(() => {
    const recent = latest.value.filter((m) => m.counts).slice(0, 5)
    const acc = new Map<string, { playerId: string; playerName: string; games: number; rating: number; goals: number; assists: number }>()
    for (const match of recent) {
        for (const p of match.ourClub.players) {
            if (!p.played || !p.playerId) continue
            const entry = acc.get(p.playerId) ?? { playerId: p.playerId, playerName: p.playerName, games: 0, rating: 0, goals: 0, assists: 0 }
            entry.games++
            entry.rating += p.rating
            entry.goals += p.goals
            entry.assists += p.assists
            acc.set(p.playerId, entry)
        }
    }
    const best = [...acc.values()].filter((p) => p.games >= 2).sort((a, b) => b.rating / b.games - a.rating / a.games)[0]
    return best ? { ...best, avg: best.rating / best.games, member: memberFor(best.playerId), recent: recent.length } : null
})
const POSITION_SHORT: Record<string, string> = { goalkeeper: "POR", defender: "DEF", midfielder: "MC", forward: "DEL" }

// Las barras de goles por posición crecen cuando la tarjeta se ve (mismo criterio que los contadores).
// Se observa la tarjeta, que existe desde el principio: la lista no está hasta que llegan los datos
const { target: goalsCard, inView: goalsInView } = useInView({ threshold: 0.5, rootMargin: "0px 0px -15% 0px" })

const STREAK_CLASS: Record<string, string> = { win: "text-success", loose: "text-error", tie: "text-base-content" }
const STREAK_TILE: Record<string, string> = { win: "bg-success/10 ring-1 ring-success/25", loose: "bg-error/10 ring-1 ring-error/25", tie: "bg-base-200" }
</script>

<template>
    <section v-if="loading || matches.length > 0" class="bento grid grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-4 reveal-stagger">
        <!-- Jugador del momento: la casilla grande -->
        <a v-if="playerOfTheMoment" :href="routes.player(playerOfTheMoment.playerId)" @click="flyPhotoOnClick($event, playerOfTheMoment.playerId)"
            class="moment spot group col-span-2 lg:row-span-2 relative overflow-hidden rounded-3xl ring-1 ring-base-content/10 min-h-80 flex flex-col justify-end text-white
                focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
            <!-- La media, enorme, al fondo -->
            <span aria-hidden="true" class="absolute top-3 right-5 flex flex-col items-end leading-none select-none">
                <span class="text-[6rem] lg:text-[8rem] font-black tracking-tighter text-white/20 tabular-nums">{{ playerOfTheMoment.avg.toFixed(1).replace(".", ",") }}</span>
                <span class="-mt-2 text-[0.65rem] uppercase font-black tracking-[0.25em] text-white/50">de media</span>
            </span>
            <img data-fly-photo :src="playerImage(playerOfTheMoment.member)" alt="" loading="lazy" decoding="async" @error="onPlayerImageError"
                class="moment-photo absolute bottom-0 left-0 h-[92%] w-[70%] sm:w-[58%] object-cover object-top" />
            <span class="moment-info relative z-10 p-4 sm:p-5 lg:p-7">
                <span class="text-[0.7rem] uppercase tracking-[0.25em] font-black text-white/70">Jugador del momento</span>
                <span class="mt-1 flex items-center gap-2 min-w-0">
                    <span v-if="positionsOf(playerOfTheMoment.playerId)[0]" class="badge badge-sm badge-primary font-bold shrink-0">{{ POSITION_SHORT[positionsOf(playerOfTheMoment.playerId)[0]!] }}</span>
                    <span class="text-2xl lg:text-4xl font-black tracking-tight truncate">{{ playerOfTheMoment.playerName }}</span>
                </span>
                <span class="mt-4 grid grid-cols-3 gap-2 max-w-sm">
                    <span><AnimatedNumber class="block text-2xl lg:text-3xl font-black tabular-nums" :value="playerOfTheMoment.goals" /><span class="block text-[0.65rem] uppercase tracking-widest text-white/60">Goles</span></span>
                    <span><AnimatedNumber class="block text-2xl lg:text-3xl font-black tabular-nums" :value="playerOfTheMoment.assists" /><span class="block text-[0.65rem] uppercase tracking-widest text-white/60">Asist.</span></span>
                    <span><AnimatedNumber class="block text-2xl lg:text-3xl font-black tabular-nums" :value="playerOfTheMoment.games" /><span class="block text-[0.65rem] uppercase tracking-widest text-white/60">Partidos</span></span>
                </span>
                <span class="mt-3 flex items-center gap-1 text-[0.7rem] text-white/55">
                    En los últimos {{ playerOfTheMoment.recent }} partidos · ver su ficha
                    <svg class="size-3.5 transition-transform group-hover:translate-x-0.5" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M5 12h14m-5-5 5 5-5 5" /></svg>
                </span>
            </span>
        </a>
        <div v-else-if="loading" class="col-span-2 lg:row-span-2 skeleton rounded-3xl min-h-80"></div>
        <div v-else class="col-span-2 lg:row-span-2 rounded-3xl bg-base-200 p-6 grid place-items-center">
            <EmptyState compact icon="trophy" title="Aún no hay partidos suficientes" text="Con unos cuantos más saldrá el jugador del momento." />
        </div>

        <!-- Racha actual: con el color del resultado -->
        <div class="spot flex flex-col justify-between min-h-36 rounded-3xl p-4 sm:p-5" :class="currentStreak ? STREAK_TILE[currentStreak.result] : 'bg-base-200'">
            <p class="text-[11px] uppercase tracking-widest font-black text-base-content/65">Racha actual</p>
            <AnimatedNumber v-if="currentStreak" class="block mt-2 text-4xl lg:text-5xl font-black tracking-tighter tabular-nums" :class="STREAK_CLASS[currentStreak.result]" :value="currentStreak.count" />
            <p class="mt-1 text-xs text-base-content/55">{{ currentStreak?.label ?? "—" }}</p>
        </div>

        <div class="spot flex flex-col justify-between min-h-36 rounded-3xl bg-base-200 p-4 sm:p-5">
            <p class="text-[11px] uppercase tracking-widest font-black text-base-content/65">Puntería</p>
            <AnimatedNumber class="block mt-2 text-4xl lg:text-5xl font-black tracking-tighter tabular-nums" :value="accuracy.shotRate" :decimals="0" suffix="%" />
            <p class="mt-1 text-xs text-base-content/55">de los tiros acaban en gol</p>
        </div>

        <div class="spot flex flex-col justify-between min-h-36 rounded-3xl bg-base-200 p-4 sm:p-5">
            <p class="text-[11px] uppercase tracking-widest font-black text-base-content/65">Pases buenos</p>
            <AnimatedNumber class="block mt-2 text-4xl lg:text-5xl font-black tracking-tighter tabular-nums" :value="accuracy.passRate" :decimals="0" suffix="%" />
            <p class="mt-1 text-xs text-base-content/55">de {{ accuracy.passes.toLocaleString("es-ES") }} pases</p>
        </div>

        <div class="spot flex flex-col justify-between min-h-36 rounded-3xl bg-base-200 p-4 sm:p-5">
            <p class="text-[11px] uppercase tracking-widest font-black text-base-content/65">Entradas ganadas</p>
            <AnimatedNumber class="block mt-2 text-4xl lg:text-5xl font-black tracking-tighter tabular-nums" :value="accuracy.tackleRate" :decimals="0" suffix="%" />
            <p class="mt-1 text-xs text-base-content/55">de todas las disputas</p>
        </div>

        <!-- Quién marca los goles -->
        <div ref="goalsCard" class="spot col-span-2 rounded-3xl bg-base-200 p-4 sm:p-5 lg:p-6">
            <h3 class="text-[11px] uppercase tracking-widest font-black text-base-content/65 mb-4">¿Quién marca los goles?</h3>
            <EmptyState v-if="goalsByPosition.length === 0" compact icon="ball" title="Todavía no hay goles registrados" />
            <div v-else class="flex flex-col gap-3">
                <div v-for="(row, i) in goalsByPosition" :key="row.position">
                    <div class="flex justify-between text-sm mb-1">
                        <span class="font-bold">{{ translatePosition(row.position) }}</span>
                        <span class="text-base-content/60 tabular-nums">{{ row.goals }} goles · {{ row.percent.toFixed(0) }}%</span>
                    </div>
                    <!-- Crece al verse la tarjeta, una barra detrás de otra -->
                    <div class="h-2.5 rounded-full bg-base-300 overflow-hidden">
                        <div class="h-full rounded-full bg-gradient-to-r from-primary/70 to-primary transition-[width] duration-1000 ease-out"
                            :style="{ width: goalsInView ? `${row.percent}%` : '0%', transitionDelay: `${i * 140}ms` }"></div>
                    </div>
                </div>
            </div>
        </div>

        <!-- Curiosidades sueltas -->
        <div class="spot col-span-2 rounded-3xl bg-base-200 p-4 sm:p-5 lg:p-6 flex flex-col gap-4">
            <h3 class="text-[11px] uppercase tracking-widest font-black text-base-content/65">Para la hemeroteca</h3>

            <a v-if="wildestMatch" :href="routes.match(wildestMatch.match.matchId)" class="group flex items-baseline gap-3 hover:text-primary transition-colors">
                <span class="text-4xl font-black tracking-tight tabular-nums">{{ wildestMatch.total }}</span>
                <span class="text-sm text-base-content/60 group-hover:text-primary transition-colors">goles en un solo partido, vs {{ wildestMatch.match.opponentClub.name }}</span>
            </a>

            <div v-if="mostPresent" class="flex items-center gap-3">
                <PlayerCard
                    :member="memberFor(mostPresent.playerId) ?? { playerId: mostPresent.playerId, playerName: '—' }"
                    :positions="positionsOf(mostPresent.playerId)"
                    link
                    no-dates
                >
                    <p class="text-xs text-base-content/60 mt-0.5">No se pierde una: {{ mostPresent.count }} partidos ({{ mostPresent.percent.toFixed(0) }}%)</p>
                </PlayerCard>
            </div>

            <div class="flex flex-wrap gap-2 mt-auto">
                <span v-if="favouriteHour" class="badge badge-lg badge-soft badge-primary font-semibold">Se juega sobre las {{ favouriteHour.hour }}:00</span>
                <span v-if="specials.playoff" class="badge badge-lg badge-soft badge-primary font-semibold">{{ specials.playoff }} partidos de playoff</span>
                <span v-if="specials.penalties" class="badge badge-lg badge-soft badge-primary font-semibold">{{ specials.penalties }} tandas de penaltis</span>
                <span v-if="specials.dnf" class="badge badge-lg badge-soft badge-primary font-semibold">{{ specials.dnf }} rivales que se fueron</span>
            </div>
        </div>
    </section>
</template>

<style scoped>
/* Jugador del momento: el fondo de las cartas de la plantilla (color del club oscureciéndose hacia
   abajo; las fotos son recortes sin fondo) y un degradado bajo el texto */
.moment {
    background:
        radial-gradient(110% 80% at 25% 0%, color-mix(in oklab, var(--color-primary) 60%, transparent), transparent 70%),
        linear-gradient(160deg, color-mix(in oklab, var(--color-primary) 40%, #15171d), #101217 75%);
}
.moment-info { background: linear-gradient(to top, rgb(0 0 0 / 0.85), rgb(0 0 0 / 0.55) 65%, transparent); }
@media (prefers-reduced-motion: no-preference) {
    .moment-photo { transition: scale 0.6s cubic-bezier(0.22, 1, 0.36, 1); transform-origin: bottom left; }
    .moment:hover .moment-photo { scale: 1.05; }
}
</style>
