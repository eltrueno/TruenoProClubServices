<script setup lang="ts">
/** La carta de un jugador (foto, marco de su nivel y nombre), para la bienvenida */
import { backgroundUrl, levelArtUrl, type PlayerLook } from "@trueno-proclub-services/shared"
import { PLAYER_PLACEHOLDER, onPlayerImageError } from "@trueno-proclub-services/ui/lib/playerImage"
import LevelBadge from "@trueno-proclub-services/ui/levels/LevelBadge.vue"

defineProps<{ name: string; src?: string | null; look: PlayerLook | null; points: number | null; position?: string | null }>()
</script>

<template>
    <div class="card-bg relative isolate mx-auto w-52 aspect-[3/4] overflow-hidden rounded-2xl text-white shadow-xl">
        <img v-if="look?.background" :src="backgroundUrl(look.background, 'cardTop')" alt="" class="absolute inset-x-0 top-0 -z-20 w-full" />
        <img :src="src || PLAYER_PLACEHOLDER" alt="" class="photo-shadow-lg absolute inset-x-0 bottom-0 -z-10 h-[92%] w-full object-cover object-top scale-[1.22] origin-top" @error="onPlayerImageError" />
        <div class="info absolute inset-x-0 bottom-0 px-4 pb-5 pt-12 text-center">
            <p class="truncate text-lg font-black tracking-tight">{{ name }}</p>
            <p class="flex items-center justify-center gap-2 text-sm">
                <LevelBadge v-if="points" :points="points" label />
                <span v-if="position">{{ position }}</span>
            </p>
        </div>
        <img v-if="look" :src="levelArtUrl('frame', look.frame)" alt="" class="absolute inset-0 size-full" />
    </div>
</template>

<style scoped>
.card-bg {
    background:
        radial-gradient(120% 80% at 50% 0%, color-mix(in oklab, var(--color-primary) 55%, transparent), transparent 70%),
        linear-gradient(180deg, color-mix(in oklab, var(--color-primary) 35%, #15191e), #0a0b0e 78%);
}
.info { background: linear-gradient(to top, #0a0b0e 12%, rgb(10 11 14 / 0.72) 62%, transparent); }
</style>
