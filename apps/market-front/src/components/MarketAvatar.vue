<script setup lang="ts">
/** La foto de quien publica (su Discord); si no carga, la inicial del anuncio */
import { ref } from "vue"
import { listingTitle, type MarketListing } from "../lib/market"

defineProps<{ listing: MarketListing }>()
const failed = ref(false)
</script>

<template>
    <img v-if="listing.avatarUrl && !failed" :src="listing.avatarUrl" alt="" class="size-12 shrink-0 rounded-xl object-cover bg-base-300" width="48" height="48" loading="lazy" @error="failed = true" />
    <span v-else class="size-12 shrink-0 rounded-xl bg-base-300 grid place-items-center text-lg font-black text-base-content/65" aria-hidden="true">{{ listingTitle(listing).slice(0, 1).toUpperCase() }}</span>
</template>
