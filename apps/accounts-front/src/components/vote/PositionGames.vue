<script setup lang="ts">
/** En qué puestos ha jugado y cuántos partidos en cada uno; en los que menos, más flojo */
import type { IMonthDetail } from "@trueno-proclub-services/shared"
import { POSITION_NAMES, positionsOf } from "@/lib/monthVote"
defineProps<{ detail: IMonthDetail }>()
</script>

<template>
    <span class="flex gap-x-2 overflow-hidden whitespace-nowrap font-bold tabular-nums">
        <span v-for="p in detail.positions" :key="p.position" :class="!positionsOf(detail).includes(p.position) && 'opacity-70 font-semibold'">
            <span aria-hidden="true">{{ POSITION_NAMES[p.position].short }} {{ p.games }}</span><span class="sr-only">{{ p.games }} {{ POSITION_NAMES[p.position].as }}. </span>
        </span>
    </span>
</template>
