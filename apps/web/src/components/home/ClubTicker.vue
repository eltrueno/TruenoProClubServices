<script setup lang="ts">
/**
 * Cinta LED de la portada, como el videomarcador de un estadio: pasan los últimos resultados, la
 * racha, el máximo goleador, el de más MVP, la mayor goleada y las porterías a cero. Se para al pasar
 * el ratón o con el foco dentro (los resultados y los jugadores son enlaces).
 * La lista va dos veces seguidas para que el bucle no tenga corte; la segunda es solo decorativa
 * (oculta a lectores y fuera del tabulador). Con prefers-reduced-motion no se mueve: se desliza a mano.
 */
import { computed, onBeforeMount } from "vue"
import PlayerStatsEntity from "@/model/PlayerStatsEntity"
import { useMatches } from "@/composables/useMatches"
import { usePlayerStats } from "@/composables/usePlayerStats"
import { routes } from "@/lib/query"

const { latest, load: loadMatches } = useMatches()
const { stats, load: loadStats } = usePlayerStats()
onBeforeMount(() => {
    loadMatches()
    loadStats()
})

interface Item {
    key: string
    tag: string
    text: string
    /** lo destacado (en blanco) */
    strong?: string
    href?: string
    /** color del punto: resultado del partido */
    dot?: "win" | "loose" | "tie"
}

const counted = computed(() => latest.value.filter((m) => m.counts))

const totals = computed(() => {
    const byPlayer = new Map<string, PlayerStatsEntity[]>()
    for (const s of [...stats.value.official, ...stats.value.friendly]) {
        if (!s.playerId) continue
        byPlayer.set(s.playerId, [...(byPlayer.get(s.playerId) ?? []), s])
    }
    return [...byPlayer.values()].map((list) => PlayerStatsEntity.aggregate(list))
})
const top = (score: (s: PlayerStatsEntity) => number) => [...totals.value].filter((s) => score(s) > 0).sort((a, b) => score(b) - score(a))[0]

const items = computed<Item[]>(() => {
    const list: Item[] = []

    // Los tres últimos resultados
    for (const m of latest.value.slice(0, 3)) {
        list.push({
            key: `m-${m.matchId}`,
            tag: m.voided ? "Nulo" : "Final",
            strong: `${m.ourClub.matchStats.goals}–${m.opponentClub.matchStats.goals}`,
            text: `vs ${m.opponentClub.name}`,
            href: routes.match(m.matchId),
            dot: m.voided ? undefined : m.result,
        })
    }

    // Racha (desde 2 seguidas)
    const first = counted.value[0]?.result
    if (first) {
        let n = 0
        for (const m of counted.value) {
            if (m.result !== first) break
            n++
        }
        const label = first === "win" ? "victorias" : first === "loose" ? "derrotas" : "empates"
        if (n >= 2) list.push({ key: "streak", tag: "Racha", strong: `${n} ${label}`, text: "seguidas" })
    }

    const scorer = top((s) => s.goals)
    if (scorer) list.push({ key: "scorer", tag: "Goleador", strong: scorer.playerName, text: `${scorer.goals} goles`, href: routes.player(scorer.playerId) })

    const mvp = top((s) => s.manOfTheMatch)
    if (mvp) list.push({ key: "mvp", tag: "MVP", strong: mvp.playerName, text: `${mvp.manOfTheMatch} veces el mejor`, href: routes.player(mvp.playerId) })

    // Mayor goleada
    let best: (typeof counted.value)[number] | null = null
    for (const m of counted.value) {
        const diff = m.ourClub.matchStats.goals - m.opponentClub.matchStats.goals
        if (diff > 0 && (!best || diff > best.ourClub.matchStats.goals - best.opponentClub.matchStats.goals)) best = m
    }
    if (best) list.push({ key: "record", tag: "Récord", strong: `${best.ourClub.matchStats.goals}–${best.opponentClub.matchStats.goals}`, text: `vs ${best.opponentClub.name}, la mayor goleada`, href: routes.match(best.matchId) })

    const cleanSheets = counted.value.filter((m) => m.opponentClub.matchStats.goals === 0).length
    if (cleanSheets) list.push({ key: "clean", tag: "A cero", strong: `${cleanSheets}`, text: "partidos sin encajar" })

    if (counted.value.length) list.push({ key: "games", tag: "Historia", strong: `${counted.value.length}`, text: "partidos jugados y contando" })

    return list
})

/** Duración según lo larga que sea la cinta: siempre a la misma velocidad */
const duration = computed(() => `${Math.max(30, items.value.length * 6)}s`)
const DOT: Record<string, string> = { win: "bg-success", loose: "bg-error", tie: "bg-base-content/60" }
</script>

<template>
    <div v-if="items.length" class="ticker full-bleed relative overflow-hidden border-y border-white/10 text-white" :style="{ '--dur': duration }">
        <div class="ticker-run flex w-max">
            <ul v-for="copy in 2" :key="copy" class="flex shrink-0 items-center" :aria-hidden="copy === 2 ? 'true' : undefined"
                :aria-label="copy === 1 ? 'Lo último del club' : undefined">
                <li v-for="it in items" :key="it.key" class="flex items-center gap-2.5 px-6 py-3 whitespace-nowrap text-sm">
                    <span class="size-1.5 rounded-full shrink-0" :class="it.dot ? DOT[it.dot] : 'bg-primary'" aria-hidden="true"></span>
                    <span class="font-mono text-[0.6875rem] font-bold uppercase tracking-[0.2em] text-primary-glow">{{ it.tag }}</span>
                    <component :is="it.href ? 'a' : 'span'" :href="it.href" :tabindex="copy === 2 && it.href ? -1 : undefined"
                        class="flex items-baseline gap-1.5" :class="it.href && 'hover:underline underline-offset-4 decoration-primary'">
                        <strong v-if="it.strong" class="font-black">{{ it.strong }}</strong>
                        <span class="text-white/75">{{ it.text }}</span>
                    </component>
                </li>
            </ul>
        </div>
    </div>
</template>

<style scoped>
/* Fondo de panel LED: casi negro en los dos temas, con una rejilla de puntos muy fina */
.ticker {
    background-color: #07080b;
    background-image: radial-gradient(rgb(255 255 255 / 0.07) 1px, transparent 1px);
    background-size: 4px 4px;
    /* Se difumina por los lados */
    mask: linear-gradient(90deg, transparent, #000 6%, #000 94%, transparent);
}
.text-primary-glow {
    color: color-mix(in oklab, var(--color-primary) 55%, white);
    text-shadow: 0 0 0.6em color-mix(in oklab, var(--color-primary) 80%, transparent);
}
@keyframes ticker-run {
    to { translate: -50% 0; }
}
@media (prefers-reduced-motion: no-preference) {
    .ticker-run { animation: ticker-run var(--dur, 40s) linear infinite; }
    .ticker:is(:hover, :focus-within) .ticker-run { animation-play-state: paused; }
}
/* En táctil sin difuminar los lados: la máscara se vuelve a aplicar en cada frame */
:root:not([data-fx="full"]) .ticker { mask: none; }
/* Con efectos ligeros, quieta: se desliza a mano */
:root[data-fx="lite"] .ticker { overflow-x: auto; }
@media (prefers-reduced-motion: reduce) {
    .ticker { overflow-x: auto; mask: none; }
}
</style>
