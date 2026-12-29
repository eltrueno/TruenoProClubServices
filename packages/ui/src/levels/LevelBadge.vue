<script setup lang="ts">
/** Escudo del nivel de alguien según sus CasePuntos; con `label`, también el nombre del nivel. Igual en web y accounts */
import { computed } from "vue"
import { casePoints, levelArtUrl, levelFor } from "@trueno-proclub-services/shared"

const props = defineProps<{ points: number; label?: boolean }>()
const level = computed(() => levelFor(props.points))
</script>

<template>
    <span class="inline-flex items-center gap-1.5 shrink-0" :title="`Nivel ${level.name}: ${casePoints(points)}`">
        <img :src="levelArtUrl('badge', level.key)" :alt="label ? '' : `Nivel ${level.name}`" width="20" height="20" class="size-[1.35em] shrink-0" />
        <span v-if="label" class="font-bold">{{ level.name }}</span>
    </span>
</template>
