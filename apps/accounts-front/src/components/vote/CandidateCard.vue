<script setup lang="ts">
/** Un candidato: su foto, en qué clubes ha jugado y en qué puestos, y seis números: los que importan en el puesto por el que se filtra. «Detalle» se abre pulsando en cualquier parte de la carta */
import { backgroundUrl, monthMetricText, type MonthMetric } from "@trueno-proclub-services/shared"
import { PLAYER_PLACEHOLDER, onPlayerImageError } from "@trueno-proclub-services/ui/lib/playerImage"
import type { Nominee, SortKey, VoteState } from "@/lib/monthVote"
import ClubGames from "./ClubGames.vue"
import PositionGames from "./PositionGames.vue"
import VoteButton from "./VoteButton.vue"

defineProps<{ nominee: Nominee; metrics: MonthMetric[]; sort: SortKey; state: VoteState; needs: string | null; busy?: boolean; disabled?: boolean }>()
const emit = defineEmits<{ open: []; vote: [] }>()
</script>

<template>
    <article class="candidate" :class="state === 'mine' && 'is-mine'">
        <div class="photo" aria-hidden="true">
            <img v-if="nominee.c.look.background" :src="backgroundUrl(nominee.c.look.background)" alt="" class="absolute inset-0 size-full object-cover object-top" />
            <img :src="nominee.c.imageUrl || PLAYER_PLACEHOLDER" alt="" loading="lazy" decoding="async" class="photo-shadow absolute inset-x-0 bottom-0 h-[90%] w-full object-cover object-top" @error="onPlayerImageError" />
            <span class="shade"></span>
        </div>
        <div class="caption">
                <ClubGames :clubs="nominee.c.clubs" on-photo class="text-sm" />
                <h3 class="font-black leading-tight sm:text-lg truncate">{{ nominee.c.playerName }}</h3>
                <PositionGames v-if="nominee.detail" :detail="nominee.detail" class="text-xs" />
        </div>
        <dl class="grid grid-cols-3 gap-y-2 text-center px-1.5 pt-2.5">
            <div v-for="m in metrics" :key="m.key" class="flex flex-col-reverse leading-tight" :class="sort === m.key && 'text-primary'">
                <dt class="text-[0.6875rem] sm:text-xs opacity-75"><span aria-hidden="true">{{ m.short }}</span><span class="sr-only">{{ m.label }}</span></dt>
                <dd class="text-base sm:text-lg font-black tabular-nums">{{ monthMetricText(m, nominee.stats) }}</dd>
            </div>
        </dl>
        <div class="grid gap-1.5 p-2.5 mt-auto" :class="nominee.detail && 'grid-cols-2'">
            <button v-if="nominee.detail" type="button" class="open btn min-w-0 px-2" aria-haspopup="dialog" :aria-label="`Detalle de ${nominee.c.playerName}`" @click="emit('open')">Detalle</button>
            <VoteButton class="relative z-10" :name="nominee.c.playerName" :state="state" :needs="needs" :busy="busy" :disabled="disabled" @vote="emit('vote')" />
        </div>
    </article>
</template>

<style scoped>
.candidate { position: relative; display: flex; flex-direction: column; height: 100%; border-radius: var(--radius-box); overflow: hidden; background: var(--color-base-200); }
.photo { position: relative; aspect-ratio: 1; overflow: hidden; background: linear-gradient(180deg, var(--color-primary) 10%, #0b0c10 95%); }
.shade { position: absolute; inset: 35% 0 0; background: linear-gradient(transparent, rgb(0 0 0 / 0.9)); }
/* Sobre la foto, sin anclar nada: lo que abre el detalle cubre la carta entera */
.caption { display: grid; align-content: end; gap: 0.125rem; height: 5.5rem; margin-top: -5.5rem; padding: 0 0.625rem 0.5rem; color: #fff; z-index: 0; isolation: auto; }
/* «Detalle» se pulsa desde cualquier punto de la carta; el de votar va por encima */
.open { position: static; }
.open::before { content: ""; position: absolute; inset: 0; z-index: 1; }
.open:focus-visible { outline: none; }
/* Por dentro: content-visibility recorta lo que sale */
.candidate::after { content: ""; position: absolute; inset: 0; border-radius: inherit; pointer-events: none; z-index: 11; }
.candidate:has(.open:hover)::after { box-shadow: inset 0 0 0 2px color-mix(in oklab, var(--color-base-content) 40%, transparent); }
.candidate.is-mine::after { box-shadow: inset 0 0 0 4px var(--color-primary); }
.candidate:has(.open:focus-visible)::after { outline: 3px solid var(--color-base-content); outline-offset: -3px; }
</style>
