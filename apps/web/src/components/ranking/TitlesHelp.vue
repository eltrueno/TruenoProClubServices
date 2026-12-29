<script setup lang="ts">
/** «Cómo se gana un título», al final de /ranking: las reglas con ejemplos dibujados en vez de una lista. Los números salen de shared/titles.ts */
import { computed } from "vue"
import { ACHIEVEMENT_ICONS, SEASON, TITLE_MIN_GAMES, TITLE_RACES, backgroundUrl, raceTitleName, titleRace, type PlayerLook, type TitleRaceKey } from "@trueno-proclub-services/shared"
import CasePointsIcon from "@trueno-proclub-services/ui/levels/CasePointsIcon.vue"
import LevelAvatar from "@trueno-proclub-services/ui/levels/LevelAvatar.vue"
import PlayerTitle from "@trueno-proclub-services/ui/levels/PlayerTitle.vue"
import { CLUB } from "@/config/club"
import { editProfileUrl, rankingUrl } from "@/lib/accounts"
import { PLAYER_PLACEHOLDER, onPlayerImageError } from "@trueno-proclub-services/ui/lib/playerImage"
import { RACE_ICONS } from "@/lib/raceIcons"

interface Holder { name: string; value: string; image?: string | null; look: PlayerLook | null }
/** De la temporada: el Pichichi, de ejemplo de cómo queda el título puesto, y el más buscado, para su cartel */
defineProps<{ example?: Holder | null; wanted?: Holder | null }>()
const emit = defineEmits<{ open: [race: TitleRaceKey] }>()
const PLACE = { goalkeeper: "POR", defender: "DEF", midfielder: "MED" } as const
const byPosition = TITLE_RACES.flatMap(({ key }) => { const { position, name } = titleRace(key); return position ? [{ key, name, place: PLACE[position] }] : [] })
const mins = [
    { n: TITLE_MIN_GAMES.month, text: "en el mes" },
    { n: TITLE_MIN_GAMES.season, text: "en la temporada" },
    { n: TITLE_MIN_GAMES.seasonPosition, text: "en la temporada, si es de una posición" },
]
const title = computed(() => ({ key: "goals", name: raceTitleName("goals", SEASON.key, CLUB.name), rarity: "legendary" as const }))
</script>

<template>
    <section aria-labelledby="como-va">
        <h2 id="como-va" class="text-2xl lg:text-3xl font-black tracking-tight">Cómo se gana un título</h2>
        <div class="mt-4 grid sm:grid-cols-2 lg:grid-cols-6 gap-3 lg:gap-4">
            <div class="panel lg:col-span-2">
                <!-- Quien pasa al primero, se lo quita -->
                <div class="flex flex-col gap-1.5" aria-hidden="true">
                    <div class="flex items-center gap-2.5 rounded-xl bg-primary text-primary-content px-3 h-11 font-black"><svg class="size-5" viewBox="0 0 24 24" fill="currentColor" v-html="ACHIEVEMENT_ICONS.crown.solid"></svg><span class="flex-1">Tú</span><span class="text-xl tabular-nums">15</span></div>
                    <div class="flex items-center gap-2.5 rounded-xl bg-base-300 px-3 h-11 mx-3 font-bold text-base-content/70"><span class="w-5 text-center">2</span><span class="flex-1">Quien lo tenía</span><span class="text-xl tabular-nums">14</span></div>
                </div>
                <div><h3>Pasa al primero y es tuyo</h3><p>Con empatar no basta: se lo queda quien ya lo tenía. Y si te pasan, lo pierdes.</p></div>
            </div>

            <div class="panel lg:col-span-2">
                <dl class="grid grid-cols-3 gap-2 text-center">
                    <div v-for="m in mins" :key="m.text" class="flex flex-col-reverse justify-end gap-1"><dt class="text-xs leading-tight text-base-content/75 text-balance">{{ m.text }}</dt><dd class="text-5xl font-black tabular-nums leading-none">{{ m.n }}</dd></div>
                </dl>
                <div><h3>Partidos para optar</h3><p>Así no lo gana quien tuvo una buena tarde.</p></div>
            </div>

            <div class="panel sm:col-span-2 lg:col-span-2">
                <ul class="grid grid-cols-4 gap-1.5">
                    <li v-for="r in byPosition" :key="r.key" class="flex flex-col items-center gap-1.5 rounded-xl bg-base-300 px-1 py-2.5 min-w-0">
                        <svg class="size-6" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" v-html="RACE_ICONS[r.key]"></svg>
                        <span class="text-xs font-bold truncate max-w-full">{{ r.name }}</span>
                        <span class="rounded-md bg-primary text-primary-content px-1.5 py-0.5 text-[0.6875rem] font-black leading-none">{{ r.place }}</span>
                    </li>
                </ul>
                <div><h3>Los de cada puesto</h3><p>Estos cuatro solo cuentan los partidos que juegas en esa posición.</p></div>
            </div>

            <!-- Un cartel de verdad, con quien lo lleva ahora -->
            <div class="dark-panel wanted sm:col-span-2 lg:col-span-3">
                <div class="relative shrink-0 w-32 sm:w-40 aspect-[3/4] rounded-lg overflow-hidden shadow-lg -rotate-2" aria-hidden="true">
                    <img :src="backgroundUrl('wanted')" alt="" class="absolute inset-0 size-full object-cover" />
                    <img :src="wanted?.image || PLAYER_PLACEHOLDER" alt="" loading="lazy" decoding="async" class="photo-shadow-lg absolute inset-x-0 bottom-0 h-[78%] w-full object-cover object-top scale-[1.15] origin-top" @error="onPlayerImageError" />
                </div>
                <div class="min-w-0 flex-1">
                    <h3>El más buscado</h3>
                    <p>Quien más rojas lleva en la temporada. Mientras lo sea, se puede poner este fondo.</p>
                    <p v-if="wanted" class="mt-2!"><span class="block text-xl sm:text-2xl font-black truncate leading-tight">{{ wanted.name }}</span>{{ wanted.value }}</p>
                    <button type="button" class="btn btn-sm rounded-xl border-0 bg-white text-black hover:bg-white/85 mt-3" @click="emit('open', 'redCards')">Ver el ranking</button>
                </div>
            </div>

            <div class="dark-panel worn sm:col-span-2 lg:col-span-3">
                <div v-if="example" class="relative flex items-center gap-3.5">
                    <LevelAvatar :src="example.image" :look="example.look" class="size-20 sm:size-24" />
                    <span class="min-w-0"><span class="block text-xl sm:text-2xl font-black truncate leading-tight">{{ example.name }}</span><PlayerTitle :title="title" class="text-sm" /></span>
                </div>
                <div class="relative mt-auto">
                    <h3>Póntelo bajo el nombre</h3>
                    <p>Con tu jugador vinculado, lo eliges en tu perfil. Si acabas el mes con él, es tuyo para siempre.</p>
                    <div class="flex flex-wrap gap-2 mt-3">
                        <a :href="editProfileUrl()" class="btn btn-sm rounded-xl border-0 bg-white text-black hover:bg-white/85">Editar perfil</a>
                        <a :href="rankingUrl()" class="btn btn-sm rounded-xl border-0 bg-white/15 text-white hover:bg-white/25"><CasePointsIcon class="size-4" />Ranking de CasePuntos</a>
                    </div>
                </div>
            </div>
        </div>
    </section>
</template>

<style scoped>
.panel, .dark-panel { position: relative; display: flex; flex-direction: column; justify-content: space-between; gap: 1rem; min-width: 0; padding: 1rem; border-radius: var(--radius-box); overflow: hidden; box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1); }
.panel { background: var(--color-base-200); }
.panel > :first-child { flex: 1; align-content: center; justify-content: center; }
.dark-panel { color: #fff; }
.wanted { flex-direction: row; align-items: center; justify-content: flex-start; gap: 1.25rem; background: radial-gradient(80% 120% at 0% 50%, #6b4421, transparent), #1d130a; }
.worn { background: linear-gradient(160deg, var(--color-primary), #0b0c10 75%); }
h3 { font-size: 1.125rem; font-weight: 900; line-height: 1.2; }
p { margin-top: 0.25rem; font-size: 0.875rem; line-height: 1.4; opacity: 0.85; }
</style>
