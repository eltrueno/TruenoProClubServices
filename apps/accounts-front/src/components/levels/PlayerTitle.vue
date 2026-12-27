<script setup lang="ts">
/** El título de un jugador («On fire»), con el color de la rareza de su logro. Sobre fondo oscuro. Igual en web y accounts */
import type { AchievementRarity, PlayerTitle } from "@trueno-proclub-services/shared"

defineProps<{ title: PlayerTitle }>()
const COLOR: Record<AchievementRarity, string> = { common: "#e2e8f0", rare: "#7dd3fc", epic: "#c4b5fd", legendary: "#fcd34d" }
</script>

<template>
    <span class="player-title font-black uppercase tracking-wider leading-tight" :style="{ color: COLOR[title.rarity] }">{{ title.name }}</span>
</template>

<style scoped>
.player-title { text-shadow: 0 1px 3px rgb(0 0 0 / 0.85); }
</style>
