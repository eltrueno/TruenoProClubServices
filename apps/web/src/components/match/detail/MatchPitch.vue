<script setup lang="ts">
/**
 * Campo con los jugadores de un equipo colocados por posición (portero abajo, delanteros arriba;
 * EA solo da la posición general, así que en cada línea van repartidos a lo ancho). Cada ficha lleva
 * la cara del jugador (las del rival, sus iniciales), su nota y su nombre; la elegida se marca.
 * Sin Atropos: un campo plano, ligero y que se lee bien en móvil.
 */
import PlayerFace from "@/components/player/PlayerFace.vue"
import PitchField from "@/components/match/PitchField.vue"
import { computed } from "vue"
import type MatchPlayerEntity from "@/model/match/MatchPlayerEntity"
import { useMembers } from "@/composables/useMembers"
import { placeOnPitch, ratingTone } from "@/lib/pitch"
import MvpIcon from "@/components/ui/MvpIcon.vue"
import AssistIcon from "@/components/ui/AssistIcon.vue"
import GoalIcon from "@/components/ui/GoalIcon.vue"

const props = defineProps<{ players: MatchPlayerEntity[]; selected: string | null; rival?: boolean; myId?: string | null }>()
const emit = defineEmits<{ select: [playerId: string] }>()
const { memberFor } = useMembers()

const placed = computed(() => placeOnPitch(props.players))
const fmt1 = (n: number) => n.toLocaleString("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 })
</script>

<template>
    <PitchField :style="{ '--team': rival ? 'var(--them)' : 'var(--us)' }">
        <button v-for="({ p, x, y, w, small }, i) in placed" :key="p.playerId" type="button"
            class="token absolute -translate-1/2 flex flex-col items-center gap-1 cursor-pointer focus-visible:outline-none"
            :class="selected === p.playerId && 'is-selected'"
            :style="{ left: `${x}%`, top: `${y}%`, width: `${w}%`, '--k': i }" :aria-pressed="selected === p.playerId"
            :aria-label="`${p.playerName}: nota ${fmt1(p.rating)}`" @click="emit('select', p.playerId)">
            <span class="face relative">
                <!-- Los del club, con su marco; el resto, sus iniciales en el color del equipo -->
                <PlayerFace v-if="memberFor(p.playerId)" :player-id="p.playerId" class="sm:size-20 shadow-lg transition-[box-shadow,scale] duration-300"
                    :class="[small ? 'size-12' : 'size-14', rival ? '[--face:var(--them)]' : '[--face:var(--us)]', selected === p.playerId && 'outline-2 outline-white']" />
                <span v-else class="block sm:size-16 sm:m-2 m-1 rounded-full overflow-hidden outline-2 shadow-lg transition-[box-shadow,scale] duration-300"
                    :class="[small ? 'size-10' : 'size-12', rival ? 'outline-(--them) bg-(--them)' : 'outline-(--us) bg-(--us)', selected === p.playerId && 'outline-white!']">
                    <span class="size-full grid place-items-center font-black text-white text-sm sm:text-base" aria-hidden="true">{{ p.playerName.slice(0, 2).toUpperCase() }}</span>
                </span>
                <!-- Nota -->
                <span class="absolute bottom-0 -right-2.5 sm:-right-1 rounded-md px-1 text-[0.7rem] sm:text-xs font-black tabular-nums shadow" :class="ratingTone(p.rating)">{{ fmt1(p.rating) }}</span>
                <MvpIcon v-if="p.manOfTheMatch" class="absolute -top-1 -right-1.5 size-5 drop-shadow" label="MVP" />
                <!-- Goles, asistencias y tarjeta roja -->
                <span v-if="p.goals || p.assists || p.redCards" class="absolute bottom-0 -left-4 sm:-left-2 flex items-center gap-1 rounded-md bg-black/70 text-white px-1 py-px text-[0.6875rem] sm:text-[0.7rem] font-black tabular-nums shadow">
                    <span v-if="p.goals" class="inline-flex items-center gap-px" :title="`${p.goals} goles`">
                        <GoalIcon class="size-3.5" />{{ p.goals > 1 ? p.goals : "" }}
                    </span>
                    <span v-if="p.assists" class="inline-flex items-center gap-px" :title="`${p.assists} asistencias`"><AssistIcon class="size-3.5" />{{ p.assists > 1 ? p.assists : "" }}</span>
                    <span v-if="p.redCards" class="inline-block w-2 h-2.5 rounded-[2px] bg-error" title="Roja"></span>
                </span>
                <span v-if="p.playerId === myId" class="absolute -top-2 -left-2 badge badge-xs badge-primary font-black tracking-widest shadow">TÚ</span>
            </span>
            <span class="max-w-full truncate rounded-md px-1.5 py-px text-[0.6875rem] sm:text-xs font-bold text-white bg-black/70" :title="p.playerName">{{ p.playerName }}</span>
        </button>
    </PitchField>
</template>
