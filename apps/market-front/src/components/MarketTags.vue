<script setup lang="ts">
/** Posiciones (coloreadas por línea) y días de un anuncio */
import { computed } from "vue"
import { ANY, LINE_CHIP, daysLabel, positionLine, type MarketListing } from "../lib/market"

const props = defineProps<{ listing: MarketListing }>()
const anyPosition = computed(() => props.listing.positions.includes(ANY) || !props.listing.positions.length)
const chipClass = (p: string) => { const line = positionLine(p); return line ? LINE_CHIP[line] : "bg-base-300" }
</script>

<template>
    <div class="flex flex-wrap items-center gap-1">
        <span class="sr-only">{{ listing.kind === "player" ? "Juega de:" : "Busca:" }}</span>
        <span v-if="anyPosition" class="badge badge-sm border-0 bg-base-300 font-bold">Cualquier posición</span>
        <span v-for="p in listing.positions" v-else :key="p" class="badge badge-sm border-0 font-bold" :class="chipClass(p)">{{ p }}</span>
        <span class="inline-flex items-center gap-1 ml-1 text-xs font-semibold text-base-content/80">
            <svg class="size-3.5 text-base-content/65" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5" /></svg>
            {{ daysLabel(listing.days) }}
        </span>
    </div>
</template>
