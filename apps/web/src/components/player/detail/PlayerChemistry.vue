<script setup lang="ts">
/**
 * Química (pestaña Estadísticas de la ficha): con quién encaja mejor y con quién le cuesta más.
 * El cálculo está en lib/chemistry.ts (juntos contra sin ese compañero, con un mínimo de partidos).
 * - Arriba, dos tarjetas destacadas: su mejor socio y con quien más le cuesta, con las fotos de los dos
 *   y la explicación en una frase.
 * - Debajo, la química con todos: barras que salen del centro (verde a la derecha, roja a la izquierda).
 * - Al final, cómo se calcula, en desplegable.
 * Respeta el filtro de oficiales / amistosos de la ficha. Cada compañero lleva al Comparador con él.
 */
import { computed, ref } from "vue"
import type ClubMatchEntity from "@/model/match/ClubMatchEntity"
import { chemistry, type Mate } from "@/lib/chemistry"
import { useMembers } from "@/composables/useMembers"
import { useInView } from "@/composables/useInView"
import { onPlayerImageError } from "@/lib/playerImage"
import { getQueryParam, routes } from "@/lib/query"
import SectionCard from "@/components/ui/SectionCard.vue"

/** Mínimo de partidos juntos. En desarrollo, ?quimicamin=2 lo baja para probar con pocos partidos */
const devMin = import.meta.env.DEV ? Number(getQueryParam("quimicamin")) : NaN
const MIN_GAMES = Number.isFinite(devMin) && devMin > 0 ? devMin : 5
const SHOWN = 8

const props = defineProps<{
    playerId: string
    playerName: string
    matches: ClubMatchEntity[] | undefined
    currentFilter: string
}>()

const { imageFor } = useMembers()
const { target, inView } = useInView({ threshold: 0 })

const result = computed(() => {
    const list = (props.matches ?? []).filter((m) => {
        const official = m.matchType === "league" || m.matchType === "playoff"
        return props.currentFilter === "official" ? official : props.currentFilter === "friendly" ? !official : true
    })
    return chemistry(list, props.playerId, { minGames: MIN_GAMES })
})

const fmt = (n: number, d = 0) => n.toLocaleString("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d })
const signed = (n: number, d = 0) => {
    const v = Number(n.toFixed(d))
    return `${v > 0 ? "+" : v < 0 ? "−" : "±"}${fmt(Math.abs(v), d)}`
}
const compareHref = (mate: Mate) => `${routes.player(props.playerId, "compare")}&vs=${encodeURIComponent(mate.playerId)}`

/** Las dos tarjetas de arriba (la de "le cuesta" solo si hay alguien con química negativa) */
const featured = computed(() => {
    const out: { kind: "good" | "bad"; label: string; mate: Mate }[] = []
    const best = result.value.best[0], worst = result.value.worst[0]
    if (best) out.push({ kind: "good", label: "Su mejor socio", mate: best })
    if (worst) out.push({ kind: "bad", label: "Con quien más le cuesta", mate: worst })
    return out
})

/** Frases de las tarjetas: qué pasa juntos y qué pasa sin él */
const winLine = (m: Mate) => `Juntos han ganado ${m.wins} de ${m.games} (${fmt(m.winRate)} %).`
const withoutLine = (m: Mate) => m.winRateWithout === null
    ? "Siempre han jugado juntos: no hay partidos sin él para comparar."
    : `Sin ${m.playerName}, gana el ${fmt(m.winRateWithout)} %.`
const ratingLine = (m: Mate) => m.ratingWithout === null
    ? `Su nota media juntos: ${fmt(m.rating, 1)}.`
    : `Su nota: ${fmt(m.rating, 1)} con él y ${fmt(m.ratingWithout, 1)} sin él.`

// ── Gráfica con todos ──
const showAll = ref(false)
const rows = computed(() => (showAll.value ? result.value.all : result.value.all.slice(0, SHOWN)))
const maxScore = computed(() => Math.max(1, ...result.value.all.map((m) => Math.abs(m.score))))
/** Ancho de la barra: hasta la mitad del carril (sale del centro) */
const barWidth = (m: Mate) => `${(Math.abs(m.score) / maxScore.value) * 50}%`
</script>

<template>
    <SectionCard title="Química" hint="Con quién rinde más y con quién le cuesta. Se compara cómo le va jugando con cada compañero contra cómo le va cuando ese compañero no está.">
        <template #icon>
            <svg class="size-6 text-primary" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M13.19 8.688a4.5 4.5 0 0 1 1.242 7.244l-4.5 4.5a4.5 4.5 0 0 1-6.364-6.364l1.757-1.757m13.35-.622 1.757-1.757a4.5 4.5 0 0 0-6.364-6.364l-4.5 4.5a4.5 4.5 0 0 0 1.242 7.244" /></svg>
        </template>

        <!-- El observador va en un bloque que siempre está (si no, al cambiar el filtro y aparecer las
             barras después de montar, se quedarían a cero) -->
        <div ref="target" :class="inView && 'is-in'">
        <p v-if="!result.eligible" class="text-sm text-base-content/65">
            Todavía no tiene compañeros con {{ MIN_GAMES }} partidos juntos{{ currentFilter === "all" ? "" : " con este filtro" }}: en cuanto los haya, aquí saldrá con quién se entiende mejor.
        </p>

        <div v-else class="flex flex-col gap-6">
            <!-- ── Las dos tarjetas destacadas ── -->
            <div v-if="featured.length" class="grid gap-3 sm:gap-4" :class="featured.length > 1 && 'md:grid-cols-2'">
                <a v-for="(f, i) in featured" :key="f.kind" :href="compareHref(f.mate)" :title="`Compararle con ${f.mate.playerName}`"
                    class="duo group relative isolate overflow-hidden rounded-3xl p-5 sm:p-6 text-white flex flex-col gap-4" :class="f.kind" :style="{ '--d': `${i * 120}ms` }">
                    <!-- El número grande al fondo -->
                    <span class="duo-big absolute -right-2 -bottom-6 -z-10 font-black tracking-tighter leading-none tabular-nums select-none" aria-hidden="true">{{ signed(f.mate.winDelta) }}</span>

                    <span class="self-start rounded-full px-3 py-1 text-[0.65rem] font-black uppercase tracking-[0.18em] bg-black/30 backdrop-blur-sm ring-1 ring-white/15">{{ f.label }}</span>

                    <!-- Las dos caras, juntas -->
                    <div class="flex items-center gap-4">
                        <div class="flex items-center shrink-0">
                            <span class="face size-16 sm:size-20 rounded-full overflow-hidden ring-4 bg-black/30">
                                <img :src="imageFor(playerId)" alt="" class="w-full h-full object-contain object-top scale-[1.6] origin-top" @error="onPlayerImageError" />
                            </span>
                            <span class="link-dot -mx-3 z-10 size-8 rounded-full grid place-items-center ring-4" aria-hidden="true">
                                <svg v-if="f.kind === 'good'" class="size-4" fill="currentColor" viewBox="0 0 24 24"><path d="m11.645 20.91-.007-.003-.022-.012a15.247 15.247 0 0 1-.383-.218 25.18 25.18 0 0 1-4.244-3.17C4.688 15.36 2.25 12.174 2.25 8.25 2.25 5.322 4.714 3 7.688 3A5.5 5.5 0 0 1 12 5.052 5.5 5.5 0 0 1 16.313 3c2.973 0 5.437 2.322 5.437 5.25 0 3.925-2.438 7.111-4.739 9.256a25.175 25.175 0 0 1-4.244 3.17 15.247 15.247 0 0 1-.383.219l-.022.012-.007.004-.003.001a.752.752 0 0 1-.704 0l-.003-.001Z" /></svg>
                                <svg v-else class="size-4" fill="currentColor" viewBox="0 0 24 24"><path fill-rule="evenodd" d="M14.615 1.595a.75.75 0 0 1 .359.852L12.982 9.75h7.268a.75.75 0 0 1 .548 1.262l-10.5 11.25a.75.75 0 0 1-1.272-.71l1.992-7.302H3.75a.75.75 0 0 1-.548-1.262l10.5-11.25a.75.75 0 0 1 .913-.143Z" clip-rule="evenodd" /></svg>
                            </span>
                            <span class="face size-16 sm:size-20 rounded-full overflow-hidden ring-4 bg-black/30">
                                <img :src="imageFor(f.mate.playerId)" alt="" class="w-full h-full object-contain object-top scale-[1.6] origin-top" @error="onPlayerImageError" />
                            </span>
                        </div>
                        <div class="min-w-0">
                            <p class="text-xs text-white/70 truncate">{{ playerName }} +</p>
                            <p class="text-xl sm:text-2xl font-black leading-tight truncate group-hover:underline underline-offset-4">{{ f.mate.playerName }}</p>
                            <p class="text-xs text-white/70">{{ f.mate.games }} partidos juntos</p>
                        </div>
                    </div>

                    <!-- La cifra y lo que significa -->
                    <div>
                        <p class="flex items-baseline gap-2">
                            <span class="text-4xl sm:text-5xl font-black tabular-nums leading-none">{{ signed(f.mate.winDelta) }}</span>
                            <span class="text-sm font-bold text-white/80">puntos de % de victorias</span>
                        </p>
                        <ul class="mt-3 flex flex-col gap-1 text-sm text-white/85">
                            <li>{{ winLine(f.mate) }}</li>
                            <li>{{ withoutLine(f.mate) }}</li>
                            <li>{{ ratingLine(f.mate) }}</li>
                        </ul>
                    </div>

                    <span class="mt-auto inline-flex items-center gap-1 text-[0.7rem] font-black uppercase tracking-widest text-white/65 group-hover:text-white transition-colors">
                        Compararlos
                        <svg class="size-3.5 transition-transform group-hover:translate-x-0.5" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M5 12h14m-5-5 5 5-5 5" /></svg>
                    </span>
                </a>
            </div>
            <p v-else class="text-sm text-base-content/65">Con nadie cambia mucho la cosa: rinde parecido juegue con quien juegue.</p>

            <!-- ── La química con todos: barras desde el centro ── -->
            <div>
                <div class="flex items-end justify-between gap-3 mb-3">
                    <h3 class="text-xs font-black uppercase tracking-widest text-base-content/65">Con cada compañero</h3>
                    <p class="text-xs text-base-content/60 tabular-nums">En todos sus partidos: {{ fmt(result.winRate) }} % de victorias · nota {{ fmt(result.rating, 1) }}</p>
                </div>
                <!-- Leyenda del eje -->
                <div class="grid grid-cols-[minmax(0,7rem)_1fr_auto] sm:grid-cols-[minmax(0,12rem)_1fr_7rem] gap-3 text-[0.65rem] font-black uppercase tracking-widest mb-1.5" aria-hidden="true">
                    <span></span>
                    <span class="flex justify-between whitespace-nowrap"><span class="text-error">← <span class="hidden sm:inline">Le </span>cuesta</span><span class="text-success">Encaja →</span></span>
                    <span class="hidden sm:block"></span>
                </div>
                <ol class="flex flex-col gap-1">
                    <li v-for="(m, i) in rows" :key="m.playerId">
                        <a :href="compareHref(m)" :title="`${m.playerName}: ${m.games} juntos. ${winLine(m)} ${withoutLine(m)}`"
                            class="grid grid-cols-[minmax(0,7rem)_1fr_auto] sm:grid-cols-[minmax(0,12rem)_1fr_7rem] items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-base-content/5 transition-colors">
                            <span class="flex items-center gap-2 min-w-0">
                                <span class="hidden sm:block size-8 shrink-0 rounded-lg overflow-hidden bg-base-300 dark:bg-base-100">
                                    <img :src="imageFor(m.playerId)" alt="" loading="lazy" class="w-full h-full object-contain object-top scale-[1.55] origin-top" @error="onPlayerImageError" />
                                </span>
                                <span class="min-w-0 leading-tight">
                                    <span class="block text-sm font-bold truncate">{{ m.playerName }}</span>
                                    <span class="block text-[0.7rem] text-base-content/60 tabular-nums">{{ m.games }} juntos</span>
                                </span>
                            </span>
                            <span class="track relative h-3 rounded-full bg-base-content/6">
                                <span class="absolute left-1/2 -top-1 -bottom-1 w-px bg-base-content/25" aria-hidden="true"></span>
                                <span class="bar absolute top-0 bottom-0 rounded-full" :class="m.score >= 0 ? 'left-1/2 bg-success origin-left' : 'right-1/2 bg-error origin-right'"
                                    :style="{ width: barWidth(m), '--k': i }"></span>
                            </span>
                            <span class="text-right tabular-nums leading-tight">
                                <span class="block text-sm font-black" :class="m.winDelta > 0.5 ? 'text-success' : m.winDelta < -0.5 ? 'text-error' : ''">{{ m.winRateWithout === null ? "—" : `${signed(m.winDelta)} pts` }}</span>
                                <span class="hidden sm:block text-[0.7rem] text-base-content/60">{{ fmt(m.winRate) }} % juntos</span>
                            </span>
                        </a>
                    </li>
                </ol>
                <button v-if="result.all.length > SHOWN" type="button" class="btn btn-ghost btn-sm rounded-xl mt-2" @click="showAll = !showAll">
                    {{ showAll ? "Ver menos" : `Ver los ${result.all.length}` }}
                </button>
            </div>

            <!-- ── Cómo se calcula ── -->
            <details class="how rounded-2xl bg-base-content/5 px-4 py-3 text-sm">
                <summary class="cursor-pointer font-bold select-none">¿Cómo se calcula?</summary>
                <ul class="mt-2 flex flex-col gap-1.5 text-base-content/75 list-disc pl-5">
                    <li>Para cada compañero se miran sus partidos <b>juntos</b> y sus partidos <b>sin ese compañero</b>, y se comparan: el % de victorias y su nota media.</li>
                    <li>Así se compara consigo mismo: no sale mejor por ser buen jugador, sino porque <b>con ese compañero rinde más</b> que sin él.</li>
                    <li>Solo cuentan compañeros con <b>{{ MIN_GAMES }} partidos juntos</b> o más, y los partidos nulos no entran.</li>
                    <li>Para ordenar, la diferencia de victorias se suma a la de nota (medio punto de nota vale como 10 puntos de victorias) y <b>pesa menos cuantos menos partidos juntos haya</b>: 40 partidos con +15 dicen más que 6 con +30.</li>
                    <li>Sigue el filtro de arriba: oficiales, todos o amistosos.</li>
                </ul>
            </details>
        </div>
        </div>
    </SectionCard>
</template>

<style scoped>
/* Tarjetas destacadas: oscuras en los dos temas, con el verde o el rojo de fondo */
.duo {
    --tone: var(--color-success);
    background:
        radial-gradient(80% 100% at 0% 0%, color-mix(in oklab, var(--tone) 55%, transparent), transparent 70%),
        linear-gradient(160deg, color-mix(in oklab, var(--tone) 30%, #0b0c10), #0b0c10);
    box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.1), 0 20px 40px -24px color-mix(in oklab, var(--tone) 70%, black);
    transition: translate 0.3s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.3s;
}
.duo.bad { --tone: var(--color-error); }
.duo:hover { translate: 0 -3px; box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.25), 0 26px 50px -24px color-mix(in oklab, var(--tone) 80%, black); }
.duo-big {
    font-size: clamp(6rem, 16vw, 10rem);
    color: transparent;
    -webkit-text-stroke: 2px rgb(255 255 255 / 0.12);
}
.face { --tw-ring-color: #0b0c10; }
.link-dot { background: var(--tone); color: #fff; --tw-ring-color: #0b0c10; }

/* Barras: crecen desde el centro al entrar en pantalla, en cascada */
.bar { transform: scaleX(0); transition: transform 0.7s cubic-bezier(0.22, 1, 0.36, 1) calc(var(--k, 0) * 50ms); }
.is-in .bar { transform: scaleX(1); }

@keyframes duo-in { from { opacity: 0; translate: 0 1rem; scale: 0.98; } }
@keyframes beat { 50% { scale: 1.18; } }
@media (prefers-reduced-motion: no-preference) {
    .is-in .duo { animation: duo-in 0.6s cubic-bezier(0.22, 1, 0.36, 1) var(--d, 0ms) both; }
    .duo.good .link-dot { animation: beat 1.6s ease-in-out infinite; }
}
@media (prefers-reduced-motion: reduce) {
    .bar { transform: none; transition: none; }
    .duo { transition: none; }
}
</style>
