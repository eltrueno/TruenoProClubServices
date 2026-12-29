<script setup lang="ts">
/**
 * Quién hay detrás de un anuncio, en una línea: jugador verificado (cuenta de la comunidad con jugador de
 * EA: su club, partidos y nota, con enlace a su ficha) o solo el Discord vinculado. Sin nada, no sale.
 */
import { computed } from "vue"
import { verifiedSummary, type MarketListing } from "../lib/market"

const props = defineProps<{ listing: MarketListing }>()
const verified = computed(() => (props.listing.verified ? verifiedSummary(props.listing.verified) : null))
</script>

<template>
    <component :is="verified.href ? 'a' : 'span'" v-if="verified" :href="verified.href ?? undefined" :target="verified.href ? '_blank' : undefined" :rel="verified.href ? 'noopener' : undefined"
        class="flex items-center gap-1 max-w-full text-xs font-semibold text-success" :class="verified.href ? 'hover:underline' : ''"
        :title="listing.kind === 'player' ? 'Jugador verificado: ver su ficha' : 'Lo publica un jugador verificado: ver su ficha'">
        <svg class="size-4 shrink-0" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" clip-rule="evenodd" d="M8.603 3.799A4.49 4.49 0 0 1 12 2.25c1.357 0 2.573.6 3.397 1.549a4.49 4.49 0 0 1 3.498 1.307 4.491 4.491 0 0 1 1.307 3.497A4.49 4.49 0 0 1 21.75 12a4.49 4.49 0 0 1-1.549 3.397 4.491 4.491 0 0 1-1.307 3.497 4.491 4.491 0 0 1-3.497 1.307A4.49 4.49 0 0 1 12 21.75a4.49 4.49 0 0 1-3.397-1.549 4.49 4.49 0 0 1-3.498-1.306 4.491 4.491 0 0 1-1.307-3.498A4.49 4.49 0 0 1 2.25 12c0-1.357.6-2.573 1.549-3.397a4.49 4.49 0 0 1 1.307-3.497 4.49 4.49 0 0 1 3.497-1.307Zm7.007 6.387a.75.75 0 1 0-1.22-.872l-3.236 4.53L9.53 12.22a.75.75 0 0 0-1.06 1.06l2.25 2.25a.75.75 0 0 0 1.14-.094l3.75-5.25Z" /></svg>
        <span class="sr-only">{{ listing.kind === "player" ? "Jugador verificado:" : "Lo publica un jugador verificado:" }}</span>
        <span class="truncate">{{ verified.text }}</span>
    </component>
    <span v-else-if="listing.linked" class="flex items-center gap-1 max-w-full text-xs font-semibold text-info" title="Tiene cuenta de la comunidad, sin jugador de EA todavía">
        <svg class="size-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M13.19 8.688a4.5 4.5 0 0 1 1.242 7.244l-4.5 4.5a4.5 4.5 0 0 1-6.364-6.364l1.757-1.757m13.35-.622 1.757-1.757a4.5 4.5 0 0 0-6.364-6.364l-4.5 4.5a4.5 4.5 0 0 0 1.242 7.244" /></svg>
        <span class="truncate">Discord vinculado</span>
    </span>
</template>
