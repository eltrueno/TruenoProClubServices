<script setup lang="ts">
/**
 * Cuándo se publicó un anuncio y, si después se ha editado o renovado, cuándo: como al pie de la tarjeta
 * de Discord. Al pasar el ratón, la fecha exacta.
 */
import { computed } from "vue"
import { ago, wasUpdated, type MarketListing } from "../lib/market"

const props = defineProps<{ listing: Pick<MarketListing, "createdAt" | "renewedAt"> }>()
const updated = computed(() => wasUpdated(props.listing))
const exact = (iso: string) => new Date(iso).toLocaleString("es-ES", { dateStyle: "long", timeStyle: "short" })
</script>

<template>
    <span class="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-base-content/70">
        <time :datetime="listing.createdAt" :title="exact(listing.createdAt)">Publicado {{ ago(listing.createdAt) }}</time>
        <time v-if="updated" :datetime="listing.renewedAt" :title="exact(listing.renewedAt)" class="inline-flex items-center gap-1 font-semibold text-base-content/90">
            <svg class="size-3 shrink-0" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M16.023 9.348h4.992V4.356M2.985 19.644v-4.992h4.992m-4.654-3.35a8.25 8.25 0 0 1 13.803-3.7l3.889 3.746M2.985 14.652l3.889 3.746a8.25 8.25 0 0 0 13.803-3.7" /></svg>
            Actualizado {{ ago(listing.renewedAt) }}
        </time>
    </span>
</template>
