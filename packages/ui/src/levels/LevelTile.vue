<script setup lang="ts">
/** Foto de un jugador, pequeña y casi cuadrada, con su marco y su fondo. El tamaño lo pone quien la usa (`w-12 h-14`). Sin fondo propio, `.face-bg`. Igual en web y accounts */
import { backgroundUrl, levelArtUrl, type PlayerLook } from "@trueno-proclub-services/shared"
import { PLAYER_PLACEHOLDER, onPlayerImageError } from "../lib/playerImage"

withDefaults(defineProps<{ src?: string | null; look: PlayerLook | null; alt?: string; /** acercamiento a la cara */ zoom?: string }>(), { src: null, alt: "", zoom: "scale-[1.8]" })
</script>

<template>
    <span class="relative block shrink-0 overflow-hidden rounded-lg face-bg">
        <img v-if="look?.background" :src="backgroundUrl(look.background, 'face')" alt="" class="absolute inset-0 size-full object-cover" />
        <img :src="src || PLAYER_PLACEHOLDER" :alt="alt" loading="lazy" decoding="async" class="photo-shadow relative size-full object-cover object-top origin-top select-none" :class="zoom" @error="onPlayerImageError" />
        <img v-if="look" :src="levelArtUrl('tile', look.frame)" alt="" class="absolute inset-0 size-full" />
    </span>
</template>
