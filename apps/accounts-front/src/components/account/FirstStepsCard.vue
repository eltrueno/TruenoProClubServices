<script setup lang="ts">
/**
 * Primeros pasos de la cuenta: qué hacer al llegar, y lo que se gana. Cada paso lleva a su sitio y se marca solo.
 * Se puede cerrar; si se cerró sin jugador, vuelve a salir al tenerlo (AccountPage).
 */
import { computed } from "vue"
import { BACKGROUNDS, FIRST_STEPS, FIRST_STEPS_ACHIEVEMENT, PLAYER_TITLES, backgroundUrl, rewardsLabel, type FirstStepKey, type IFirstSteps } from "@trueno-proclub-services/shared"
import type { ClubLink } from "@/config/site"
import { stepRows, type LinkStage } from "@/lib/firstSteps"
import { PLAYER_PLACEHOLDER, onPlayerImageError } from "@trueno-proclub-services/ui/lib/playerImage"
import { welcomePath } from "@/lib/welcome"
import PlayerTitle from "@trueno-proclub-services/ui/levels/PlayerTitle.vue"

const props = defineProps<{
    phase: "link" | "doing" | "done"
    stage: LinkStage
    steps: IFirstSteps | null
    /** su jugador en el club en el que se le enseña la ficha */
    player: { club: ClubLink; playerId: string; imageUrl: string | null } | null
}>()
const emit = defineEmits<{ close: [] }>()

const gives = (x: { unlock: object }) => "achievement" in x.unlock && x.unlock.achievement === FIRST_STEPS_ACHIEVEMENT
const background = BACKGROUNDS.find(gives)!
const title = PLAYER_TITLES.find(gives)!

const profile = (tab: string) => (props.player ? `${props.player.club.webUrl}/jugador?id=${encodeURIComponent(props.player.playerId)}&tab=${tab}` : null)
const HREF: Record<FirstStepKey, () => string | null> = {
    link: () => welcomePath(),
    card: () => "/perfil",
    chemistry: () => profile("chemistry"),
    compare: () => profile("compare"),
    month: () => "/votar",
}
const rows = computed(() => stepRows(props.stage, props.steps?.done ?? [], (k) => HREF[k]()))
const count = computed(() => rows.value.filter((r) => r.state === "done").length)
const total = FIRST_STEPS.length
const CTA: Record<FirstStepKey, string> = { link: "Buscar", card: "Personalizar", chemistry: "Verla", compare: "Comparar", month: "Ir" }
</script>

<template>
    <section class="relative rounded-box bg-base-200 shadow-md p-4 sm:p-6" aria-labelledby="primeros-pasos-titulo">
        <button type="button" class="btn btn-ghost btn-sm btn-circle absolute top-2 right-2 sm:top-3 sm:right-3 text-base-content/65" aria-label="Cerrar los primeros pasos" title="Cerrar" @click="emit('close')">
            <svg class="size-4" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18 18 6M6 6l12 12" /></svg>
        </button>

        <div class="flex items-center gap-4 pr-8">
            <!-- Lo que se gana, puesto -->
            <span class="relative isolate w-20 aspect-[3/4] shrink-0 overflow-hidden rounded-xl shadow-lg ring-1 ring-black/20" aria-hidden="true">
                <img :src="backgroundUrl(background.key)" alt="" class="absolute inset-0 size-full object-cover" />
                <img :src="player?.imageUrl || PLAYER_PLACEHOLDER" alt="" class="photo-shadow absolute inset-x-0 bottom-0 h-[88%] w-full object-cover object-top scale-115 origin-top" @error="onPlayerImageError" />
            </span>
            <div class="min-w-0">
                <h2 id="primeros-pasos-titulo" class="text-lg sm:text-xl font-black leading-tight text-balance">{{ phase === "done" ? "¡Primeros pasos completados!" : "Primeros pasos" }}</h2>
                <p class="mt-1 text-sm text-base-content/75">{{ phase === "done" ? "Has ganado" : "Complétalos y ganas" }} {{ rewardsLabel(FIRST_STEPS_ACHIEVEMENT) }}.</p>
                <p class="mt-2 inline-block rounded bg-neutral px-2 py-0.5"><PlayerTitle :title="title" class="text-xs" /></p>
            </div>
        </div>

        <a v-if="phase === 'done'" href="/perfil" class="btn btn-primary font-bold mt-5 w-full sm:w-auto">Ponérmelos</a>
        <template v-else>
            <div class="mt-5 flex items-center gap-3">
                <progress class="progress progress-primary flex-1" :value="count" :max="total" aria-label="Pasos hechos"></progress>
                <span class="text-sm font-bold tabular-nums">{{ count }} de {{ total }}</span>
            </div>
            <ol class="mt-3 divide-y divide-base-content/10">
                <li v-for="(r, i) in rows" :key="r.key" class="flex items-center gap-3 py-3 last:pb-0" :class="{ 'opacity-60': r.state === 'todo' && !r.href }">
                    <span class="grid size-7 shrink-0 place-items-center rounded-full text-sm font-black" :class="r.state === 'done' ? 'bg-success text-success-content' : r.state === 'next' ? 'bg-primary text-primary-content' : r.state === 'wait' ? 'bg-warning text-warning-content' : 'bg-base-300'">
                        <svg v-if="r.state === 'done'" class="size-4" fill="none" stroke="currentColor" stroke-width="3" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="m5 13 4 4L19 7" /></svg>
                        <svg v-else-if="r.state === 'wait'" class="size-4" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path stroke-linecap="round" stroke-linejoin="round" d="M12 7.5V12l3 2" /></svg>
                        <template v-else>{{ i + 1 }}</template>
                        <span v-if="r.state === 'done'" class="sr-only">Hecho:</span>
                    </span>
                    <span class="min-w-0 flex-1">
                        <span class="block font-bold leading-tight">{{ r.name }}</span>
                        <span v-if="r.state !== 'done'" class="block text-sm text-base-content/75">{{ r.text }}</span>
                    </span>
                    <a v-if="r.href" :href="r.href" class="btn btn-sm shrink-0 font-bold" :class="r.state === 'next' ? 'btn-primary' : 'bg-base-300 border-base-content/20'" :aria-label="r.name">{{ CTA[r.key] }}</a>
                </li>
            </ol>
        </template>
    </section>
</template>
