<script setup lang="ts">
/**
 * Química (pestaña Estadísticas de la ficha): con quién encaja mejor y con quién le cuesta más.
 * El cálculo está en lib/chemistry.ts (juntos contra sin ese compañero, con un mínimo de partidos).
 * Respeta el filtro de oficiales / amistosos de la ficha. Cada compañero lleva al Comparador con él.
 */
import { computed } from "vue"
import type ClubMatchEntity from "@/model/match/ClubMatchEntity"
import { chemistry, type Mate } from "@/lib/chemistry"
import { useMembers } from "@/composables/useMembers"
import { onPlayerImageError } from "@/lib/playerImage"
import { routes } from "@/lib/query"
import SectionCard from "@/components/ui/SectionCard.vue"

const MIN_GAMES = 5

const props = defineProps<{
    playerId: string
    matches: ClubMatchEntity[] | undefined
    currentFilter: string
}>()

const { imageFor } = useMembers()

const result = computed(() => {
    const list = (props.matches ?? []).filter((m) => {
        const official = m.matchType === "league" || m.matchType === "playoff"
        return props.currentFilter === "official" ? official : props.currentFilter === "friendly" ? !official : true
    })
    return chemistry(list, props.playerId, { minGames: MIN_GAMES })
})

const fmt = (n: number, d = 0) => n.toLocaleString("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d })
const signed = (n: number, d = 0) => {
    const v = Number(n.toFixed(d))
    return `${v > 0 ? "+" : v < 0 ? "−" : "±"}${fmt(Math.abs(v), d)}`
}
const tone = (n: number, d = 0) => {
    const v = Number(n.toFixed(d))
    return v > 0 ? "text-success" : v < 0 ? "text-error" : "text-base-content/60"
}
const compareHref = (mate: Mate) => `${routes.player(props.playerId, "compare")}&vs=${encodeURIComponent(mate.playerId)}`

const COLUMNS = computed(() => [
    { key: "best", title: "Con quién más encajas", empty: "Nadie destaca para bien todavía.", list: result.value.best, accent: "bg-success" },
    { key: "worst", title: "Con quién os cuesta más", empty: "Nadie destaca para mal: así da gusto.", list: result.value.worst, accent: "bg-error" },
])
</script>

<template>
    <SectionCard title="Química" :hint="`Cómo le va jugando con cada compañero comparado con cuando ese compañero no está. Solo compañeros con ${MIN_GAMES} partidos juntos o más.`">
        <p v-if="!result.eligible" class="text-sm text-base-content/65">
            Todavía no tiene compañeros con {{ MIN_GAMES }} partidos juntos{{ currentFilter === "all" ? "" : " con este filtro" }}.
        </p>
        <div v-else class="grid md:grid-cols-2 gap-4 md:gap-6">
            <div v-for="col in COLUMNS" :key="col.key" class="min-w-0">
                <h3 class="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-base-content/65 mb-2">
                    <span class="size-2 rounded-full" :class="col.accent" aria-hidden="true"></span>{{ col.title }}
                </h3>
                <p v-if="!col.list.length" class="text-sm text-base-content/60 py-2">{{ col.empty }}</p>
                <ol v-else class="flex flex-col gap-2">
                    <li v-for="(mate, i) in col.list" :key="mate.playerId">
                        <a :href="compareHref(mate)" class="spot group flex items-center gap-3 rounded-2xl bg-base-100 dark:bg-base-300/60 ring-1 ring-base-content/8 px-3 py-2.5 hover:ring-primary/40 transition-colors"
                            :title="`Compararle con ${mate.playerName}`">
                            <span class="w-5 text-center text-sm font-black text-base-content/45 tabular-nums">{{ i + 1 }}</span>
                            <span class="size-11 shrink-0 rounded-xl overflow-hidden bg-base-300 dark:bg-base-100">
                                <img :src="imageFor(mate.playerId)" alt="" loading="lazy" class="w-full h-full object-contain object-top scale-[1.55] origin-top" @error="onPlayerImageError" />
                            </span>
                            <span class="min-w-0 flex-1">
                                <span class="block font-black truncate group-hover:text-primary transition-colors">{{ mate.playerName }}</span>
                                <span class="block text-xs text-base-content/60 tabular-nums">{{ mate.games }} juntos · {{ mate.wins }}V {{ mate.ties }}E {{ mate.losses }}D</span>
                            </span>
                            <span class="shrink-0 text-right leading-tight tabular-nums">
                                <span class="block text-lg font-black">{{ fmt(mate.winRate) }}%</span>
                                <span v-if="mate.winRateWithout !== null" class="block text-[0.7rem] font-bold" :class="tone(mate.winDelta)"
                                    :title="`Sin él: ${fmt(mate.winRateWithout)}% de victorias`">{{ signed(mate.winDelta) }} pts</span>
                            </span>
                            <span class="shrink-0 w-14 text-right leading-tight tabular-nums">
                                <span class="block text-lg font-black">{{ fmt(mate.rating, 1) }}</span>
                                <span v-if="mate.ratingWithout !== null" class="block text-[0.7rem] font-bold" :class="tone(mate.ratingDelta, 1)"
                                    :title="`Su nota sin él: ${fmt(mate.ratingWithout, 1)}`">{{ signed(mate.ratingDelta, 1) }} nota</span>
                            </span>
                        </a>
                    </li>
                </ol>
            </div>
        </div>
        <p v-if="result.eligible" class="text-xs text-base-content/55">
            % de victorias y su nota media jugando juntos; debajo, la diferencia con cuando ese compañero no juega. Pulsa uno para compararos.
        </p>
    </SectionCard>
</template>
