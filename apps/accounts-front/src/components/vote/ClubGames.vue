<script setup lang="ts">
/** En qué clubes ha jugado y cuántos partidos en cada uno */
import { brandOf } from "@/lib/monthVote"
defineProps<{ clubs: readonly { name: string; games: number }[]; /** sobre una foto: los escudos de un color, en blanco */ onPhoto?: boolean }>()
</script>

<template>
    <span class="inline-flex flex-wrap gap-x-2.5 gap-y-1">
        <span v-for="c in clubs" :key="c.name" class="inline-flex items-center gap-1 font-bold tabular-nums">
            <img v-if="brandOf(c.name)" :src="brandOf(c.name)!.logo" alt="" width="20" height="20" class="size-5 object-contain" :class="onPhoto && brandOf(c.name)!.monochrome && 'brightness-0 invert'" /><span class="sr-only">{{ c.name }}: </span>{{ c.games }}<span class="sr-only"> partidos</span>
        </span>
    </span>
</template>
