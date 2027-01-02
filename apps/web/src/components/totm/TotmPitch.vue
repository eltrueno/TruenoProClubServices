<script setup lang="ts">
/**
 * El once en el campo: la cara de cada uno con su marco, su nota y el escudo del club con el que más derbis jugó. Los
 * huecos sin dueño también salen y, en el adelanto del mes en juego, los puestos tapados (`secret`), con un interrogante.
 * Los dos clubes son rojos, así que lo que los distingue es el escudo, no el color.
 */
import { computed } from "vue"
import { ACHIEVEMENT_ICONS, TOTM_LINES, decimal, type ITotmPick } from "@trueno-proclub-services/shared"
import LevelAvatar from "@trueno-proclub-services/ui/levels/LevelAvatar.vue"
import PitchField from "@/components/match/PitchField.vue"
import AssistIcon from "@/components/ui/AssistIcon.vue"
import ClubCrest from "@/components/ui/ClubCrest.vue"
import GoalIcon from "@/components/ui/GoalIcon.vue"
import { clubNamed } from "@/config/club"
import { placeOnPitch, ratingTone } from "@/lib/pitch"

const props = defineProps<{ eleven: ITotmPick[]; star: string | null; selected: string | null; myId?: string | null; secret?: number }>()
const emit = defineEmits<{ select: [playerId: string] }>()
defineSlots<{ default?(): unknown }>()

type Slot = { position: string; pick: ITotmPick | null }
const slots = computed<Slot[]>(() => TOTM_LINES.flatMap(({ position, size }) => {
    const mine = props.eleven.filter((p) => p.position === position)
    // En el adelanto hay uno por línea: al centro, que si no quedan todos a la izquierda
    const from = props.secret ? Math.floor(size / 2) : 0
    return Array.from({ length: size }, (_, i) => ({ position, pick: mine[i - from] ?? null }))
}))
/** En el adelanto sobra sitio: todos del mismo tamaño */
const placed = computed(() => placeOnPitch(slots.value).map((s) => (props.secret ? { ...s, small: false } : s)))
</script>

<template>
    <PitchField>
        <template v-for="({ p: { pick }, x, y, w, small }, i) in placed" :key="pick?.playerId ?? `hueco-${i}`">
            <span v-if="!pick && secret" class="token absolute -translate-1/2 rounded-full grid place-items-center bg-base-content/12 ring-2 ring-inset ring-base-content/15 text-xl sm:text-3xl font-black text-base-content/55" :class="small ? 'size-11 sm:size-17' : 'size-13 sm:size-17'"
                :style="{ left: `${x}%`, top: `${y}%`, '--k': i }" role="img" aria-label="Aún en secreto">?</span>
            <span v-else-if="!pick" class="absolute -translate-1/2 rounded-full border-2 border-dashed border-base-content/25" :class="small ? 'size-11 sm:size-17' : 'size-13 sm:size-17'"
                :style="{ left: `${x}%`, top: `${y}%` }" role="img" aria-label="Puesto sin dueño"></span>
            <button v-else type="button" class="token absolute -translate-1/2 flex flex-col items-center gap-1 cursor-pointer focus-visible:outline-none" :class="selected === pick.playerId && 'is-selected'"
                :style="{ left: `${x}%`, top: `${y}%`, width: `${w}%`, '--k': i }" :aria-pressed="selected === pick.playerId"
                :aria-label="`${pick.playerName}${pick.playerId === star ? ', estrella del derbi' : ''}: media ${decimal(pick.stats.rating)} con ${pick.clubs[0]?.name ?? ''}`" @click="emit('select', pick.playerId)">
                <span class="face relative">
                    <LevelAvatar :src="pick.imageUrl" :look="pick.look" class="sm:size-20 shadow-lg transition-[box-shadow,scale] duration-300" :class="small ? 'size-12' : 'size-14'" />
                    <span v-if="pick.clubs[0]" class="absolute -top-1 -left-1.5 size-5 sm:size-6.5 rounded-full bg-[#0b0c10] ring-1 ring-white/20 grid place-items-center shadow"><ClubCrest :club="clubNamed(pick.clubs[0].name)" :name="pick.clubs[0].name" class="size-3.5 sm:size-4.5 [&:is(span)]:bg-white!" aria-hidden="true" /></span>
                    <span v-if="pick.playerId === star" class="absolute -top-1 -right-1.5 size-5 sm:size-6.5 rounded-full bg-amber-400 text-black grid place-items-center shadow"><svg class="size-3.5 sm:size-4.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" v-html="ACHIEVEMENT_ICONS.crown.solid"></svg></span>
                    <span class="absolute bottom-0 -right-2.5 sm:-right-1 rounded-md px-1 text-[0.7rem] sm:text-xs font-black tabular-nums shadow" :class="ratingTone(pick.stats.rating)">{{ decimal(pick.stats.rating) }}</span>
                    <span v-if="pick.stats.goals || pick.stats.assists" class="absolute bottom-0 -left-4 sm:-left-2 flex items-center gap-1 rounded-md bg-black/70 text-white px-1 py-px text-[0.6875rem] sm:text-[0.7rem] font-black tabular-nums shadow">
                        <span v-if="pick.stats.goals" class="inline-flex items-center gap-px"><GoalIcon class="size-3.5" />{{ pick.stats.goals > 1 ? pick.stats.goals : "" }}</span>
                        <span v-if="pick.stats.assists" class="inline-flex items-center gap-px"><AssistIcon class="size-3.5" />{{ pick.stats.assists > 1 ? pick.stats.assists : "" }}</span>
                    </span>
                </span>
                <span class="max-w-full truncate rounded-md px-1.5 py-px text-[0.6875rem] sm:text-xs font-bold" :class="pick.playerId === myId ? 'bg-primary text-primary-content' : 'bg-black/70 text-white'" :title="pick.playerName">{{ pick.playerName }}</span>
            </button>
        </template>
        <div v-if="$slots.default" class="absolute inset-x-6 top-1/2 -translate-y-1/2 mx-auto max-w-xs rounded-2xl bg-base-100 p-4 text-center shadow-lg"><slot /></div>
    </PitchField>
</template>
