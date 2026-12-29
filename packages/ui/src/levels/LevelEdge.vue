<script setup lang="ts">
/** El marco de un jugador alrededor de una caja de cualquier proporción (con `relative`). `size`: lo que ocupa cada esquina. Igual en web y accounts */
import { computed } from "vue"
import { LEVEL_EDGE_SLICE, levelArtUrl, type FrameKey } from "@trueno-proclub-services/shared"

const props = withDefaults(defineProps<{ frame: FrameKey; size?: string }>(), { size: "2.25rem" })
const style = computed(() => ({
    borderWidth: props.size,
    borderImage: `url("${levelArtUrl("edge", props.frame)}") ${LEVEL_EDGE_SLICE} / ${props.size} stretch`,
}))
</script>

<template>
    <span class="absolute inset-0 border-solid border-transparent pointer-events-none" :style="style" aria-hidden="true"></span>
</template>
