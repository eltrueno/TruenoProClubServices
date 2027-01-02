<script setup lang="ts">
/** Cómo queda el jugador: la cabecera de su ficha y, en escritorio, también la carta y las fotos pequeñas */
import { backgroundUrl, levelArtUrl, type PlayerLook } from "@trueno-proclub-services/shared"
import { PLAYER_PLACEHOLDER, onPlayerImageError } from "@trueno-proclub-services/ui/lib/playerImage"
import LevelAvatar from "@trueno-proclub-services/ui/levels/LevelAvatar.vue"
import LevelBadge from "@trueno-proclub-services/ui/levels/LevelBadge.vue"
import LevelEdge from "@trueno-proclub-services/ui/levels/LevelEdge.vue"
import LevelTile from "@trueno-proclub-services/ui/levels/LevelTile.vue"
import PlayerTitle from "@trueno-proclub-services/ui/levels/PlayerTitle.vue"

defineProps<{ name: string; image: string | null; points: number; look: PlayerLook }>()
</script>

<template>
    <div>
        <div class="plain-backdrop banner relative isolate overflow-hidden rounded-2xl h-32 lg:h-44 text-white shadow-xl">
            <img v-if="look.background" :src="backgroundUrl(look.background, 'panel')" alt="" class="absolute inset-0 -z-20 size-full object-cover" />
            <img :src="image || PLAYER_PLACEHOLDER" alt="" class="photo-shadow-lg photo absolute left-0 bottom-0 -z-10 h-full w-1/2 object-cover object-top" @error="onPlayerImageError" />
            <div class="info absolute inset-x-0 bottom-0 px-4 pb-3.5 pt-10">
                <p class="flex items-center gap-2 min-w-0"><span class="truncate text-xl font-black tracking-tight">{{ name }}</span><LevelBadge :points="points" /></p>
                <p class="min-h-5"><PlayerTitle v-if="look.title" :title="look.title" class="text-sm" /></p>
            </div>
            <LevelEdge :frame="look.frame" size="2.25rem" class="z-10 rounded-2xl" />
        </div>
        <div class="hidden lg:flex items-center justify-around gap-4 mt-4 rounded-box bg-base-200 p-4 shadow-md">
            <div class="plain-backdrop relative w-32 aspect-[3/4] rounded-xl overflow-hidden shrink-0">
                <img v-if="look.background" :src="backgroundUrl(look.background)" alt="" class="absolute inset-0 size-full object-cover" />
                <img :src="image || PLAYER_PLACEHOLDER" alt="" class="photo-shadow-lg absolute inset-x-0 bottom-0 h-[92%] w-full object-cover object-top scale-[1.32] origin-top" @error="onPlayerImageError" />
                <img :src="levelArtUrl('frame', look.frame)" alt="" class="absolute inset-0 size-full" />
            </div>
            <LevelAvatar :src="image" :look="look" class="size-22" />
            <LevelTile :src="image" :look="look" class="w-12 h-14" />
        </div>
    </div>
</template>

<style scoped>
.photo { mask-image: linear-gradient(to right, #000 65%, transparent); }
/* Como en la ficha (.player-banner): el fondo se apaga detrás de la foto, donde ella se difumina */
.banner::after { content: ""; position: absolute; inset: 0; z-index: -20; background: linear-gradient(to right, rgb(8 9 12 / 0.15), rgb(8 9 12 / 0.85) 42%, rgb(8 9 12 / 0.5)); }
.info { background: linear-gradient(to top, rgb(8 9 12 / 0.92), rgb(8 9 12 / 0.6) 55%, transparent); }
</style>
