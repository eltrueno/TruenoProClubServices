<script setup lang="ts">
/**
 * Cara de un jugador, redonda, dentro del aro de su marco y con su fondo detrás. El tamaño lo pone quien la usa
 * (`size-16`). Sin fondo propio, el degradado de siempre (`.face-bg`) con el color del club o el de `--face`. Sin `look` (no ha cargado), sin aro. Igual en web y accounts
 */
import { LEVEL_RING_PHOTO, backgroundUrl, levelArtUrl, type PlayerLook } from "@trueno-proclub-services/shared"
import { PLAYER_PLACEHOLDER, onPlayerImageError } from "../lib/playerImage"

defineProps<{ src?: string | null; look: PlayerLook | null }>()
const inset = `${((1 - LEVEL_RING_PHOTO) / 2) * 100}%`
</script>

<template>
    <span class="relative block shrink-0 rounded-full">
        <span class="absolute rounded-full overflow-hidden face-bg" :class="!look && 'ring-1 ring-base-content/20'" :style="{ inset }">
            <img v-if="look?.background" :src="backgroundUrl(look.background, 'face')" alt="" class="absolute inset-0 size-full" />
            <img :src="src || PLAYER_PLACEHOLDER" alt="" loading="lazy" decoding="async" class="photo-shadow relative size-full object-cover object-top scale-[2] origin-top" @error="onPlayerImageError" />
        </span>
        <img v-if="look" :src="levelArtUrl('ring', look.frame)" alt="" class="absolute inset-0 size-full" />
    </span>
</template>
