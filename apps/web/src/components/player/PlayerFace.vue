<script setup lang="ts">
/** La cara de un jugador del club por su id, con su marco y su fondo: redonda o, con `square`, casi cuadrada (`w-9 h-10.5`) */
import { onMounted } from "vue"
import { useMembers } from "@/composables/useMembers"
import { useRanking } from "@/composables/useRanking"
import LevelAvatar from "@trueno-proclub-services/ui/levels/LevelAvatar.vue"
import LevelTile from "@trueno-proclub-services/ui/levels/LevelTile.vue"

defineProps<{ playerId: string | null | undefined; square?: boolean }>()
const { imageFor, load: loadMembers } = useMembers()
const { lookOf, load: loadRanking } = useRanking()
onMounted(() => { void loadMembers(); void loadRanking() })
</script>

<template>
    <component :is="square ? LevelTile : LevelAvatar" :src="imageFor(playerId)" :look="lookOf(playerId)" />
</template>
