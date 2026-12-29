<script setup lang="ts">
/**
 * Pestaña «Química» de la ficha: con quién encaja mejor y con quién le cuesta más.
 * El cálculo está en shared (chemistry.ts: juntos contra sin ese compañero), el mismo de la imagen que
 * sale al compartir una pareja. `&con=<playerId>` en la URL abre la de ese compañero.
 * - Arriba, su mejor socio y con quien más le cuesta (ChemistryDuo: caras, corazón o corazón roto,
 *   anillo con el % de victorias juntos y las frases que lo explican).
 * - «Con cualquiera»: un selector para ver la química con el compañero que quieras, aunque hayan
 *   jugado pocos partidos juntos (se avisa).
 * - La química con todos: barras que salen del centro (verde a la derecha, roja a la izquierda).
 * - Cómo se calcula, en desplegable.
 * Respeta el filtro de oficiales / amistosos de la ficha. Cada compañero lleva al Comparador con él.
 */
import PlayerFace from "@/components/player/PlayerFace.vue"
import { reducedMotion } from "@/lib/fx"
import { computed, nextTick, onMounted, ref, watch } from "vue"
import type ClubMatchEntity from "@/model/match/ClubMatchEntity"
import { chemistry, CHEMISTRY_MIN_GAMES, type Mate } from "@trueno-proclub-services/shared"
import { useMembers } from "@/composables/useMembers"
import { useRanking } from "@/composables/useRanking"
import LevelBadge from "@trueno-proclub-services/ui/levels/LevelBadge.vue"
import { useInView } from "@/composables/useInView"
import { onPlayerImageError, PLAYER_PLACEHOLDER } from "@trueno-proclub-services/ui/lib/playerImage"
import { getQueryParam, routes, setQueryParams, shareUrls } from "@/lib/query"
import SectionCard from "@/components/ui/SectionCard.vue"
import HelpTip from "@/components/ui/HelpTip.vue"
import PlayerPickerModal, { type PickerItem } from "@/components/ui/PlayerPickerModal.vue"
import ChemistryDuo from "./ChemistryDuo.vue"

/** Mínimo de partidos juntos para el ranking. En desarrollo, ?quimicamin=2 lo baja para probar con pocos partidos */
const devMin = import.meta.env.DEV ? Number(getQueryParam("quimicamin")) : NaN
const MIN_GAMES = Number.isFinite(devMin) && devMin > 0 ? devMin : CHEMISTRY_MIN_GAMES
const SHOWN = 8

const props = defineProps<{
    playerId: string
    playerName: string
    matches: ClubMatchEntity[] | undefined
    currentFilter: string
}>()

const { imageFor, memberFor } = useMembers()
const { pointsOf, load: loadRanking } = useRanking()
onMounted(() => loadRanking())
const { target, inView } = useInView({ threshold: 0 })

const filtered = computed(() => (props.matches ?? []).filter((m) => {
    const official = m.matchType === "league" || m.matchType === "playoff"
    return props.currentFilter === "official" ? official : props.currentFilter === "friendly" ? !official : true
}))
const newestFirst = computed(() => [...filtered.value].sort((a, b) => b.timestamp - a.timestamp))
/** Ranking: solo los que llegan al mínimo */
const result = computed(() => chemistry(newestFirst.value, props.playerId, { minGames: MIN_GAMES }))
/** Todos con los que ha coincidido alguna vez (para el selector) */
const everyone = computed(() => chemistry(newestFirst.value, props.playerId, { minGames: 1 }).all)

const fmt = (n: number, d = 0) => n.toLocaleString("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d })
const pct = (m: Mate) => {
    if (m.winRateWithout === null) return "—"
    const v = Math.round(m.winDelta)
    return `${v > 0 ? "+" : v < 0 ? "−" : "±"}${fmt(Math.abs(v))} %`
}
const compareHref = (m: Mate) => `${routes.player(props.playerId, "compare")}&vs=${encodeURIComponent(m.playerId)}`

const best = computed(() => result.value.best[0] ?? null)
const worst = computed(() => result.value.worst[0] ?? null)

// ── Con cualquiera ──
const pickerItems = computed<PickerItem[]>(() => [...everyone.value]
    .sort((a, b) => b.games - a.games)
    .map((m) => ({
        id: m.playerId,
        name: m.playerName,
        subtitle: `${m.games} ${m.games === 1 ? "partido" : "partidos"} juntos`,
        image: memberFor(m.playerId)?.imageUrl ?? null,
    })))
/** El del enlace (`con`) o, por defecto, con el que más ha jugado */
const linked = getQueryParam("con")
const picked = ref<string | null>(linked || null)
/** Al elegir uno va a la URL: así se puede copiar tal cual */
const pick = (id: string | string[] | null) => {
    if (typeof id !== "string") return
    picked.value = id
    setQueryParams({ con: id })
}
const shareUrl = (m: Mate) => shareUrls.chemistry(props.playerId, m.playerId, props.currentFilter)
const reduced = () => reducedMotion()
const goToPicked = (behavior: ScrollBehavior) => document.getElementById("quimica-con")?.scrollIntoView({ behavior, block: "start" })
let arrived = false
watch(everyone, (list) => {
    if (!list.length) return
    // Quien llega con un enlace a una pareja, va directo a ella
    if (linked && !arrived && list.some((m) => m.playerId === linked)) void nextTick(() => goToPicked("instant"))
    arrived = true
    if (!picked.value || !list.some((m) => m.playerId === picked.value)) {
        picked.value = [...list].sort((a, b) => b.games - a.games)[0]?.playerId ?? null
    }
}, { immediate: true })
const pickedMate = computed(() => everyone.value.find((m) => m.playerId === picked.value) ?? null)

// ── Gráfica con todos ──
const showAll = ref(false)
const rows = computed(() => (showAll.value ? result.value.all : result.value.all.slice(0, SHOWN)))
const maxScore = computed(() => Math.max(1, ...result.value.all.map((m) => Math.abs(m.score))))
/** Ancho de la barra: hasta la mitad del carril (sale del centro) */
const barWidth = (m: Mate) => `${(Math.abs(m.score) / maxScore.value) * 50}%`
const choose = (m: Mate) => { pick(m.playerId); goToPicked(reduced() ? "instant" : "smooth") }
</script>

<template>
    <div ref="target" class="flex flex-col gap-2 text-left" :class="inView && 'is-in'">
        <SectionCard title="Química" hint="Con quién rinde más y con quién le cuesta. Se compara cómo le va jugando con cada compañero contra cómo le va cuando ese compañero no está.">
            <template v-if="everyone.length" #help>
                <HelpTip label="Cómo se calcula la química">
                    <p class="font-black mb-2">¿Cómo se calcula?</p>
                    <ul class="flex flex-col gap-1.5 text-base-content/75 list-disc pl-4">
                        <li>Para cada compañero se miran sus partidos <b>juntos</b> y sus partidos <b>sin ese compañero</b>, y se comparan el % de victorias y su nota media.</li>
                        <li>El «+18 %» quiere decir que juntos gana 18 puntos de porcentaje más que sin él (por ejemplo, un 68 % frente a un 50 %).</li>
                        <li>Así se compara consigo mismo: no sale mejor por ser buen jugador, sino porque <b>con ese compañero rinde más</b> que sin él.</li>
                        <li>Para el ranking solo cuentan compañeros con <b>{{ MIN_GAMES }} partidos juntos</b> o más, y los partidos nulos no entran. Con «Su química con…» puedes ver cualquiera, aunque con pocos partidos el dato baila mucho.</li>
                        <li>Para ordenar, la diferencia de victorias se suma a la de nota (medio punto de nota vale como 10 % de victorias) y <b>pesa menos cuantos menos partidos juntos haya</b>: 40 partidos con +15 % dicen más que 6 con +30 %.</li>
                        <li>Sigue el filtro de arriba: oficiales, todos o amistosos.</li>
                    </ul>
                </HelpTip>
            </template>
            <template #icon>
                <svg class="size-6 text-primary" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m11.645 20.91-.007-.003-.022-.012a15.247 15.247 0 0 1-.383-.218 25.18 25.18 0 0 1-4.244-3.17C4.688 15.36 2.25 12.174 2.25 8.25 2.25 5.322 4.714 3 7.688 3A5.5 5.5 0 0 1 12 5.052 5.5 5.5 0 0 1 16.313 3c2.973 0 5.437 2.322 5.437 5.25 0 3.925-2.438 7.111-4.739 9.256a25.175 25.175 0 0 1-4.244 3.17 15.247 15.247 0 0 1-.383.219l-.022.012-.007.004-.003.001a.752.752 0 0 1-.704 0l-.003-.001Z" /></svg>
            </template>

            <p v-if="!everyone.length" class="text-sm text-base-content/65">
                Todavía no ha jugado con nadie{{ currentFilter === "all" ? "" : " con este filtro" }}.
            </p>
            <template v-else>
                <!-- ── Mejor socio y con quien le cuesta ── -->
                <div v-if="best || worst" class="duos grid gap-3 sm:gap-4" :class="best && worst && 'md:grid-cols-2'">
                    <ChemistryDuo v-if="best" :mate="best" :share-url="shareUrl(best)" :player-id="playerId" :player-name="playerName" label="Su mejor socio" style="--d: 0ms" />
                    <ChemistryDuo v-if="worst" :mate="worst" :share-url="shareUrl(worst)" :player-id="playerId" :player-name="playerName" label="Con quien más le cuesta" style="--d: 120ms" />
                </div>
                <p v-else-if="result.eligible" class="text-sm text-base-content/65">Con nadie cambia mucho la cosa: rinde parecido juegue con quien juegue.</p>
                <p v-else class="text-sm text-base-content/65">
                    Aún no tiene compañeros con {{ MIN_GAMES }} partidos juntos para sacar un ranking fiable. Abajo puedes mirar la química con cualquiera.
                </p>
            </template>
        </SectionCard>

        <!-- ── Con cualquiera ── -->
        <SectionCard v-if="everyone.length" id="quimica-con" class="scroll-mt-[calc(var(--nav-h,4rem)+var(--tabs-h,4rem)+0.5rem)]" title="Su química con…" hint="Elige cualquier compañero con el que haya coincidido.">
            <template #icon>
                <svg class="size-6 text-primary" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" /></svg>
            </template>
            <div class="flex flex-col gap-4">
                <div class="max-w-sm">
                    <PlayerPickerModal :model-value="picked" @update:model-value="pick" :items="pickerItems" zoom="xl" :fallback-image="PLAYER_PLACEHOLDER" :clearable="false"
                        title="Ver su química con…" placeholder="Elige un compañero" search-placeholder="Buscar compañero…" size="md" />
                </div>
                <ChemistryDuo v-if="pickedMate" :key="pickedMate.playerId" :mate="pickedMate" :share-url="shareUrl(pickedMate)" :player-id="playerId" :player-name="playerName"
                    label="Juntos" :few="pickedMate.games < MIN_GAMES" />
            </div>
        </SectionCard>

        <!-- ── La química con todos: barras desde el centro ── -->
        <SectionCard v-if="result.eligible" title="Con cada compañero" :hint="`Los que llevan ${MIN_GAMES} partidos juntos o más. Pulsa uno para verlo arriba.`">
            <template #icon>
                <svg class="size-6 text-primary" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M3.75 6h16.5M3.75 12h10.5m-10.5 6h6.5" /></svg>
            </template>
            <p class="text-xs text-base-content/65 tabular-nums mb-3">En todos sus partidos: {{ fmt(result.winRate) }} % de victorias · nota {{ fmt(result.rating, 1) }}</p>
            <!-- Leyenda del eje -->
            <div class="grid grid-cols-[minmax(0,7rem)_1fr_auto] sm:grid-cols-[minmax(0,12rem)_1fr_7rem] gap-3 text-[0.6875rem] font-black uppercase tracking-widest mb-1.5" aria-hidden="true">
                <span></span>
                <span class="flex justify-between whitespace-nowrap"><span class="text-error">← <span class="hidden sm:inline">Le </span>cuesta</span><span class="text-success">Encaja →</span></span>
                <span class="hidden sm:block"></span>
            </div>
            <ol class="flex flex-col gap-1">
                <li v-for="(m, i) in rows" :key="m.playerId">
                    <button type="button" :title="`${m.playerName}: ${m.games} juntos, ${fmt(m.winRate)} % de victorias`" @click="choose(m)"
                        class="w-full text-left grid grid-cols-[minmax(0,7rem)_1fr_auto] sm:grid-cols-[minmax(0,12rem)_1fr_7rem] items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-base-content/5 transition-colors cursor-pointer"
                        :class="picked === m.playerId && 'bg-base-content/5'">
                        <span class="flex items-center gap-2 min-w-0">
                            <span class="hidden sm:block shrink-0"><PlayerFace square :player-id="m.playerId" class="w-9 h-10.5" /></span>
                            <span class="min-w-0 leading-tight">
                                <span class="flex items-center gap-1 text-sm font-bold"><span class="truncate">{{ m.playerName }}</span><LevelBadge v-if="pointsOf(m.playerId) !== null" :points="pointsOf(m.playerId)!" /></span>
                                <span class="block text-[0.7rem] text-base-content/65 tabular-nums">{{ m.games }} juntos</span>
                            </span>
                        </span>
                        <span class="relative h-3 rounded-full bg-base-content/6">
                            <span class="absolute left-1/2 -top-1 -bottom-1 w-px bg-base-content/25" aria-hidden="true"></span>
                            <span class="bar absolute top-0 bottom-0 rounded-full" :class="m.score >= 0 ? 'left-1/2 bg-success origin-left' : 'right-1/2 bg-error origin-right'"
                                :style="{ width: barWidth(m), '--k': i }"></span>
                        </span>
                        <span class="text-right tabular-nums leading-tight">
                            <span class="block text-sm font-black" :class="m.winDelta >= 0.5 ? 'text-success' : m.winDelta <= -0.5 ? 'text-error' : ''">{{ pct(m) }}</span>
                            <span class="hidden sm:block text-[0.7rem] text-base-content/65">{{ fmt(m.winRate) }} % juntos</span>
                        </span>
                    </button>
                </li>
            </ol>
            <button v-if="result.all.length > SHOWN" type="button" class="btn btn-ghost btn-sm rounded-xl mt-2" @click="showAll = !showAll">
                {{ showAll ? "Ver menos" : `Ver los ${result.all.length}` }}
            </button>
        </SectionCard>
    </div>
</template>

<style scoped>
/* Barras: crecen desde el centro al entrar en pantalla, en cascada */
.bar { transform: scaleX(0); transition: transform 0.7s cubic-bezier(0.22, 1, 0.36, 1) calc(var(--k, 0) * 50ms); }
.is-in .bar { transform: scaleX(1); }

@keyframes duo-in { from { opacity: 0; translate: 0 1rem; scale: 0.98; } }
@media (prefers-reduced-motion: no-preference) {
    .is-in .duos > :deep(*) { animation: duo-in 0.6s cubic-bezier(0.22, 1, 0.36, 1) var(--d, 0ms) backwards; }
}
/* Sin efectos completos: entran las dos primeras y las barras ya están puestas (cada una es una capa) */
:root:not([data-fx="full"]) .duos > :deep(:nth-child(n + 3)) { animation: none !important; }
:root:not([data-fx="full"]) .bar { transition: none; }
@media (prefers-reduced-motion: reduce) {
    .bar { transform: none; transition: none; }
}
</style>
