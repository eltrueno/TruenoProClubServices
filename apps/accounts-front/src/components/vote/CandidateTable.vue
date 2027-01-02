<script setup lang="ts">
/** Los candidatos en una tabla, para compararlos de un vistazo. Cada columna ordena; en el móvil se desliza y el nombre se queda fijo */
import { monthMetricText, type MonthMetric } from "@trueno-proclub-services/shared"
import LevelAvatar from "@trueno-proclub-services/ui/levels/LevelAvatar.vue"
import type { Nominee, SortKey, VoteState } from "@/lib/monthVote"
import ClubGames from "./ClubGames.vue"
import PositionGames from "./PositionGames.vue"

defineProps<{ list: Nominee[]; metrics: MonthMetric[]; stateOf: (n: Nominee) => VoteState }>()
const sort = defineModel<SortKey>("sort", { required: true })
const emit = defineEmits<{ open: [playerId: string] }>()
const direction = (key: SortKey, lowFirst?: boolean) => (sort.value !== key ? undefined : key === "name" || lowFirst ? "ascending" : "descending")
</script>

<template>
    <div class="relative rounded-box bg-base-200 shadow-md overflow-x-auto" tabindex="0" role="region" aria-label="Candidatos en una tabla">
        <table class="w-full text-sm sm:text-base">
            <thead>
                <tr>
                    <th scope="col" class="name" :aria-sort="direction('name')"><button type="button" class="head justify-start" :class="sort === 'name' && 'text-primary'" @click="sort = 'name'">Jugador</button></th>
                    <th v-for="m in metrics" :key="m.key" scope="col" :aria-sort="direction(m.key, m.lowFirst)">
                        <button type="button" class="head justify-end" :class="sort === m.key && 'text-primary'" :title="m.label" @click="sort = m.key">
                            <svg v-if="sort === m.key" class="size-3 shrink-0" :class="m.lowFirst && 'rotate-180'" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true"><path d="M6 9.5 1.5 3.5h9z" /></svg><span aria-hidden="true">{{ m.short }}</span><span class="sr-only">{{ m.label }}</span>
                        </button>
                    </th>
                </tr>
            </thead>
            <tbody>
                <tr v-for="n in list" :key="n.c.playerId" class="row">
                    <th scope="row" class="name">
                        <button type="button" class="open flex items-center gap-2 w-full text-left cursor-pointer" aria-haspopup="dialog" @click="emit('open', n.c.playerId)">
                            <LevelAvatar :src="n.c.imageUrl" :look="n.c.look" class="size-10" />
                            <span class="min-w-0">
                                <span class="flex items-center gap-1.5 font-bold"><span class="truncate">{{ n.c.playerName }}</span><span v-if="stateOf(n) === 'mine'" class="badge badge-xs badge-primary shrink-0">Tu voto</span><span v-else-if="stateOf(n) === 'me'" class="badge badge-xs badge-neutral shrink-0">Tú</span></span>
                                <span class="flex items-center gap-3 text-xs"><ClubGames :clubs="n.c.clubs" /><PositionGames v-if="n.detail" :detail="n.detail" class="max-sm:hidden" /></span>
                            </span>
                        </button>
                    </th>
                    <td v-for="m in metrics" :key="m.key" class="text-right font-bold tabular-nums whitespace-nowrap px-2.5 sm:px-4" :class="sort === m.key && 'text-primary'">{{ monthMetricText(m, n.stats) }}</td>
                </tr>
            </tbody>
        </table>
    </div>
</template>

<style scoped>
.name { position: sticky; left: 0; z-index: 1; width: 11rem; min-width: 11rem; max-width: 11rem; padding: 0.375rem 0.5rem; background: var(--color-base-200); text-align: left; }
@media (width >= 40rem) { .name { width: 20rem; max-width: 20rem; padding-left: 1rem; } }
.head { display: inline-flex; align-items: center; gap: 0.25rem; width: 100%; min-height: 2.75rem; padding: 0 0.625rem; font-size: 0.8125rem; font-weight: 800; white-space: nowrap; cursor: pointer; }
.name .head { padding: 0; }
.row { border-top: 1px solid color-mix(in oklab, var(--color-base-content) 8%, transparent); }
.row:hover, .row:hover .name { background: var(--color-base-300); }
button:focus-visible { outline: 2px solid var(--color-primary); outline-offset: -2px; border-radius: 0.5rem; }
</style>
