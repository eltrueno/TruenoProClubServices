<script setup lang="ts">
/**
 * Podio: los tres primeros (o los que haya), con el aro y el color de su nivel. Por defecto, de CasePuntos; con los
 * slots `value` (lo del escalón) y `detail` (bajo el nombre), de lo que sea. Igual en web y accounts
 */
import { computed } from "vue"
import { formatPoints, levelColor, lookOf, type IShownStyle } from "@trueno-proclub-services/shared"
import LevelAvatar from "./LevelAvatar.vue"
import LevelBadge from "./LevelBadge.vue"
import CasePointsIcon from "./CasePointsIcon.vue"

export interface PodiumPlayer {
    playerId: string
    playerName: string
    imageUrl: string | null
    href: string
    /** los de siempre: dan el nivel */
    total: number
    style?: IShownStyle | null
    /** los que cuentan en esta clasificación */
    value: number
    rank: number
}
const props = defineProps<{ players: PodiumPlayer[] }>()
defineSlots<{ value?(props: { player: PodiumPlayer }): unknown; detail?(props: { player: PodiumPlayer }): unknown }>()

/** El primero en el centro, el segundo a su izquierda y el tercero a su derecha */
const STEPS = [
    { order: "col-start-2", height: "h-28 sm:h-36", face: "size-24 sm:size-36" },
    { order: "col-start-1", height: "h-20 sm:h-24", face: "size-20 sm:size-28" },
    { order: "col-start-3", height: "h-16 sm:h-18", face: "size-20 sm:size-28" },
]
const steps = computed(() => props.players.slice(0, 3).map((p, i) => {
    const look = lookOf(p.total, p.style)
    return { ...p, ...STEPS[i]!, look, color: levelColor(look.frame).base }
}))
</script>

<template>
    <ol class="grid grid-cols-3 items-end gap-2 sm:gap-4">
        <li v-for="p in steps" :key="p.playerId" class="row-start-1 min-w-0" :class="p.order">
            <a :href="p.href" class="group flex flex-col items-center rounded-2xl focus-visible:outline-2 focus-visible:outline-primary">
                <LevelAvatar :src="p.imageUrl" :look="p.look" class="transition-transform duration-300 group-hover:-translate-y-1" :class="p.face" />
                <span class="mt-2 w-full px-1 text-center font-black truncate text-sm sm:text-lg group-hover:text-primary">{{ p.playerName }}</span>
                <slot name="detail" :player="p"><LevelBadge :points="p.total" label class="text-xs sm:text-sm text-base-content/75" /></slot>
                <span class="podium-step mt-2 w-full rounded-t-2xl grid place-items-center text-center" :class="p.height" :style="{ '--level': p.color }">
                    <span>
                        <span class="block text-xs font-black text-base-content/70">{{ p.rank }}.º</span>
                        <span class="block text-xl sm:text-3xl font-black tabular-nums leading-tight whitespace-nowrap"><slot name="value" :player="p">{{ formatPoints(p.value) }} <CasePointsIcon class="text-[0.7em]" /></slot></span>
                    </span>
                </span>
            </a>
        </li>
    </ol>
</template>

<style scoped>
/* Escalón del color del nivel de cada uno; quieto, sin capas propias */
.podium-step {
    background: linear-gradient(to bottom, color-mix(in oklab, var(--level) 34%, var(--color-base-200)), var(--color-base-200));
    border-top: 3px solid var(--level);
}
</style>
