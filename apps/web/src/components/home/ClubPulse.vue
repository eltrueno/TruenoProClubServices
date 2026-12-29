<script setup lang="ts">
/**
 * «El club en cifras» de la portada: la única sección de números, en rejilla bento. Cada dato sale una
 * sola vez. De EA (useClub), el balance oficial y las divisiones; de los partidos (los nulos no
 * cuentan), el jugador del momento, la racha, cómo juega el club y quién marca los goles.
 * Cada casilla se anima al verse (`useDrawn`), y con prefers-reduced-motion sale ya terminada.
 */
import { reducedMotion } from "@/lib/fx"
import { computed, onBeforeMount, onBeforeUnmount, ref, watch, type ComponentPublicInstance } from "vue"
import { useClub } from "@/composables/useClub"
import { useMatches } from "@/composables/useMatches"
import { useMembers } from "@/composables/useMembers"
import { usePlayerStats } from "@/composables/usePlayerStats"
import { CLUB } from "@/config/club"
import { routes } from "@/lib/query"
import { backgroundUrl } from "@trueno-proclub-services/shared"
import { useRanking } from "@/composables/useRanking"
import LevelEdge from "@trueno-proclub-services/ui/levels/LevelEdge.vue"
import PlayerTitle from "@trueno-proclub-services/ui/levels/PlayerTitle.vue"
import { playerImage, onPlayerImageError } from "@trueno-proclub-services/ui/lib/playerImage"
import { flyPhotoOnClick } from "@/lib/playerPhotoTransition"
import { translatePosition } from "@/i18n/translations"
import AnimatedNumber from "@/components/ui/AnimatedNumber.vue"
import ClubCrest from "@/components/ui/ClubCrest.vue"
import EmptyState from "@/components/ui/EmptyState.vue"

const { club, loading: clubLoading, load: loadClub } = useClub()
const { matches: allMatches, latest, loading, load: loadMatches } = useMatches()
// Los partidos nulos se ven en la lista, pero no cuentan para rachas ni récords
const matches = computed(() => allMatches.value.filter((m) => m.counts))
const { load: loadMembers, memberFor } = useMembers()
const { stats, load: loadStats, positionsOf } = usePlayerStats()

onBeforeMount(() => {
    loadClub()
    loadMatches()
    loadMembers()
    loadStats()
})

const sorted = computed(() => [...matches.value].sort((a, b) => b.timestamp - a.timestamp))

/**
 * Una casilla que se dibuja al verse: `el` se pone en ella (puede aparecer más tarde, con los datos) y
 * `on` pasa a true, una sola vez, cuando está bien dentro de la pantalla.
 */
const observers: IntersectionObserver[] = []
function useDrawn(onDraw?: () => void) {
    const el = ref<HTMLElement | ComponentPublicInstance | null>(null)
    const on = ref(false)
    watch(el, (node) => {
        if (!(node instanceof HTMLElement) || on.value) return
        const io = new IntersectionObserver(([entry]) => {
            if (!entry?.isIntersecting) return
            io.disconnect()
            on.value = true
            onDraw?.()
        }, { threshold: 0.45, rootMargin: "0px 0px -8% 0px" })
        io.observe(node)
        observers.push(io)
    }, { flush: "post" })
    return { el, on }
}
onBeforeUnmount(() => observers.forEach((io) => io.disconnect()))

const { el: momentCard, on: momentOn } = useDrawn()
const { el: balanceCard, on: balanceOn } = useDrawn()
const { el: ladderCard, on: ladderOn } = useDrawn(climb)
const { el: styleCard, on: styleOn } = useDrawn()
const { el: goalsCard, on: goalsOn } = useDrawn()

// ── Balance oficial (EA) ──
const s = computed(() => club.value?.stats)
const updatedAt = computed(() => {
    const d = club.value?.updatedAt ? new Date(club.value.updatedAt) : null
    return d && !isNaN(d.getTime()) ? d.toLocaleDateString("es-ES") : ""
})
const perGame = (n: number) => (n / (s.value?.gamesPlayed || 1)).toLocaleString("es-ES", { maximumFractionDigits: 1, minimumFractionDigits: 1 })
const R = 70
const CIRCUMFERENCE = 2 * Math.PI * R
/** Un arco del donut por resultado, con un pequeño hueco entre ellos */
const record = computed(() => {
    if (!s.value) return []
    const total = s.value.gamesPlayed || 1
    let offset = 0
    return [
        { label: "Victorias", value: s.value.wins, dot: "bg-success", stroke: "stroke-success" },
        { label: "Empates", value: s.value.ties, dot: "bg-base-content/35", stroke: "stroke-base-content/35" },
        { label: "Derrotas", value: s.value.losses, dot: "bg-error", stroke: "stroke-error" },
    ].map((r) => {
        const full = (r.value / total) * CIRCUMFERENCE
        const arc = { ...r, percent: Math.round((r.value / total) * 100), length: Math.max(0, full - 3), offset }
        offset += full
        return arc
    })
})
/** Resultado señalado con el ratón: el donut enseña el suyo (sin señalar, las victorias) */
const hovered = ref<string | null>(null)
const shown = computed(() => record.value.find((r) => r.label === hovered.value) ?? record.value[0])

// ── Escalera de divisiones: de la 10 (la más baja) a la 1 (élite) ──
/** EA manda 0 mientras no la sabe: entonces, la escalera apagada y sin escudo */
const division = computed(() => (s.value && s.value.bestDivision >= 1 && s.value.bestDivision <= 10 ? s.value.bestDivision : null))
const DIVISIONS = Array.from({ length: 10 }, (_, i) => 10 - i)
const stepHeight = (division: number) => 14 + (10 - division) * 8
const crest = ref<HTMLElement | null>(null)
const STEP_MS = 130
/** El escudo sube a saltos desde la 10 hasta la mejor división; al final se queda donde lo pone el CSS */
function climb() {
    const el = crest.value
    const best = division.value
    if (!el?.parentElement || !best || best >= 10 || reducedMotion()) return
    const step = el.parentElement.clientWidth / 10
    const steps = DIVISIONS.filter((d) => d >= best)
    const frames: Keyframe[] = steps.flatMap((d, i) => {
        const x = -(d - best) * step
        const y = stepHeight(best) - stepHeight(d)
        const land: Keyframe = { translate: `calc(-50% + ${x}px) ${y}px`, easing: "ease-out" }
        // Entre escalón y escalón, un saltito
        return i === steps.length - 1 ? [land] : [land, { translate: `calc(-50% + ${x + step / 2}px) ${y - 22}px`, easing: "ease-in" }]
    })
    el.animate(frames, { duration: STEP_MS * steps.length * 1.6, delay: 250, fill: "backwards" })
}

/** Racha actual: cuántos partidos seguidos con el mismo resultado, desde el último */
const currentStreak = computed(() => {
    const list = sorted.value
    if (list.length === 0) return null
    const first = list[0].result
    let count = 0
    for (const m of list) {
        if (m.result !== first) break
        count++
    }
    const one = count === 1
    const label = first === "win" ? (one ? "victoria" : "victorias seguidas") : first === "loose" ? (one ? "derrota" : "derrotas seguidas") : one ? "empate" : "empates seguidos"
    return { count, label, result: first }
})

/** Los últimos resultados, del más antiguo al más reciente */
const lastResults = computed(() => sorted.value.slice(0, 8).reverse().map((m) => ({ id: m.matchId, result: m.result })))
const RESULT: Record<string, { dot: string; name: string }> = {
    win: { dot: "bg-success", name: "victoria" },
    tie: { dot: "bg-base-content/35", name: "empate" },
    loose: { dot: "bg-error", name: "derrota" },
}

/** Precisión del club: tiros, pases y entradas acumulados */
const accuracy = computed(() => {
    let shots = 0, goals = 0, passes = 0, passesOk = 0, tackles = 0, tacklesOk = 0
    for (const m of matches.value) {
        const s = m.ourClub.matchStats
        shots += s.shots ?? 0
        goals += s.goals ?? 0
        passes += s.passesMade ?? 0
        passesOk += s.passesSuccess ?? 0
        tackles += s.tacklesMade ?? 0
        tacklesOk += s.tackleSuccess ?? 0
    }
    return {
        shotRate: shots > 0 ? (goals / shots) * 100 : 0,
        passRate: passes > 0 ? (passesOk / passes) * 100 : 0,
        tackleRate: tackles > 0 ? (tacklesOk / tackles) * 100 : 0,
        passes
    }
})

const playStyle = computed(() => [
    { label: "Tiros que acaban en gol", percent: accuracy.value.shotRate },
    { label: "Pases buenos", percent: accuracy.value.passRate },
    { label: "Entradas ganadas", percent: accuracy.value.tackleRate },
])
/** Reparto de goles del club por posición de quien los marcó */
const goalsByPosition = computed(() => {
    const totals = new Map<string, number>()
    for (const s of [...stats.value.official, ...stats.value.friendly]) {
        if (!s.playerId || !s.goals) continue
        totals.set(s.position, (totals.get(s.position) ?? 0) + s.goals)
    }
    const all = [...totals.values()].reduce((a, b) => a + b, 0)
    if (all === 0) return []
    return [...totals.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([position, goals]) => ({ position, goals, percent: (goals / all) * 100 }))
})

/** Sobre el campo, de la portería al área rival. El círculo crece (en área) con sus goles */
const LINES = ["goalkeeper", "defender", "midfielder", "forward"]
const pitch = computed(() => {
    const top = Math.max(...goalsByPosition.value.map((g) => g.percent), 1)
    return LINES.map((position) => {
        const row = goalsByPosition.value.find((g) => g.position === position)
        const percent = row?.percent ?? 0
        return { position, goals: row?.goals ?? 0, percent, size: 1.75 + Math.sqrt(percent / top) * 2.5 }
    })
})

/** Jugador del momento: mejor media de los últimos 5 partidos entre quienes jugaron al menos 2 */
const playerOfTheMoment = computed(() => {
    const recent = latest.value.filter((m) => m.counts).slice(0, 5)
    const acc = new Map<string, { playerId: string; playerName: string; games: number; rating: number; goals: number; assists: number }>()
    for (const match of recent) {
        for (const p of match.ourClub.players) {
            if (!p.played || !p.playerId) continue
            const entry = acc.get(p.playerId) ?? { playerId: p.playerId, playerName: p.playerName, games: 0, rating: 0, goals: 0, assists: 0 }
            entry.games++
            entry.rating += p.rating
            entry.goals += p.goals
            entry.assists += p.assists
            acc.set(p.playerId, entry)
        }
    }
    const best = [...acc.values()].filter((p) => p.games >= 2).sort((a, b) => b.rating / b.games - a.rating / a.games)[0]
    return best ? { ...best, avg: best.rating / best.games, member: memberFor(best.playerId), recent: recent.length } : null
})
/** Su marco, su fondo y su título */
const { lookOf, load: loadRanking } = useRanking()
onBeforeMount(() => { void loadRanking() })
const momentLook = computed(() => lookOf(playerOfTheMoment.value?.playerId))
const POSITION_SHORT: Record<string, string> = { goalkeeper: "POR", defender: "DEF", midfielder: "MC", forward: "DEL" }


const STREAK_CLASS: Record<string, string> = { win: "text-success", loose: "text-error", tie: "text-base-content" }
const STREAK_TILE: Record<string, string> = { win: "bg-success/10 ring-1 ring-success/25", loose: "bg-error/10 ring-1 ring-error/25", tie: "bg-base-200" }
</script>

<template>
    <div class="flex flex-col gap-3 lg:gap-4">
    <div class="grid grid-cols-2 lg:grid-cols-12 gap-3 lg:gap-4 reveal-stagger">
        <!-- Jugador del momento: la casilla grande -->
        <a v-if="playerOfTheMoment" ref="momentCard" :class="momentOn && 'is-on'" :href="routes.player(playerOfTheMoment.playerId)" @click="flyPhotoOnClick($event, playerOfTheMoment.playerId)"
            class="moment spot group col-span-2 lg:col-span-5 lg:row-span-2 relative overflow-hidden rounded-3xl ring-1 ring-base-content/10 min-h-80 flex flex-col justify-end text-white
                focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
            <!-- Su fondo y su marco -->
            <img v-if="momentLook?.background" :src="backgroundUrl(momentLook.background, 'panel')" alt="" class="absolute inset-0 size-full object-cover" />
            <span v-if="momentLook?.background" class="moment-shade absolute inset-0" aria-hidden="true"></span>
            <LevelEdge v-if="momentLook" :frame="momentLook.frame" class="z-20 rounded-3xl" />
            <!-- La media, enorme, al fondo -->
            <span aria-hidden="true" class="absolute top-3 right-5 flex flex-col items-end leading-none select-none">
                <AnimatedNumber class="text-[6rem] lg:text-[8rem] font-black tracking-tighter" :class="momentLook?.background ? 'text-white/50' : 'text-white/20'" :value="playerOfTheMoment.avg" :decimals="1" />
                <span class="mt-1.5 text-[0.6875rem] uppercase font-black tracking-[0.25em] text-white/75">de media</span>
            </span>
            <img data-fly-photo :src="playerImage(playerOfTheMoment.member)" alt="" loading="lazy" decoding="async" @error="onPlayerImageError"
                class="photo-shadow-lg moment-photo absolute bottom-0 left-0 h-[92%] w-[70%] sm:w-[58%] object-cover object-top" />
            <span class="moment-beam absolute inset-0 pointer-events-none" aria-hidden="true"></span>
            <span class="moment-info relative z-10 p-4 sm:p-5 lg:p-7">
                <span class="text-[0.7rem] uppercase tracking-[0.25em] font-black text-white/70">Jugador del momento</span>
                <span class="mt-1 flex items-center gap-2 min-w-0">
                    <span v-if="positionsOf(playerOfTheMoment.playerId)[0]" class="badge badge-sm badge-primary font-bold shrink-0">{{ POSITION_SHORT[positionsOf(playerOfTheMoment.playerId)[0]!] }}</span>
                    <span class="text-2xl lg:text-4xl font-black tracking-tight truncate">{{ playerOfTheMoment.playerName }}</span>
                </span>
                <span v-if="momentLook?.title" class="block mt-1"><PlayerTitle :title="momentLook.title" class="text-sm lg:text-base" /></span>
                <span class="mt-4 grid grid-cols-3 gap-2 max-w-sm">
                    <span><AnimatedNumber class="block text-2xl lg:text-3xl font-black tabular-nums" :value="playerOfTheMoment.goals" /><span class="block text-[0.6875rem] uppercase tracking-widest text-white/75">Goles</span></span>
                    <span><AnimatedNumber class="block text-2xl lg:text-3xl font-black tabular-nums" :value="playerOfTheMoment.assists" /><span class="block text-[0.6875rem] uppercase tracking-widest text-white/75">Asist.</span></span>
                    <span><AnimatedNumber class="block text-2xl lg:text-3xl font-black tabular-nums" :value="playerOfTheMoment.games" /><span class="block text-[0.6875rem] uppercase tracking-widest text-white/75">Partidos</span></span>
                </span>
                <span class="mt-3 flex items-center gap-1 text-[0.7rem] text-white/75">
                    En los últimos {{ playerOfTheMoment.recent }} partidos · ver su ficha
                    <svg class="size-3.5 transition-transform group-hover:translate-x-0.5" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M5 12h14m-5-5 5 5-5 5" /></svg>
                </span>
            </span>
        </a>
        <div v-else-if="loading" class="col-span-2 lg:col-span-5 lg:row-span-2 skeleton rounded-3xl min-h-80"></div>
        <div v-else class="col-span-2 lg:col-span-5 lg:row-span-2 rounded-3xl bg-base-200 p-6 grid place-items-center">
            <EmptyState compact icon="trophy" title="Aún no hay partidos suficientes" text="Con unos cuantos más saldrá el jugador del momento." />
        </div>

        <!-- Balance oficial: al señalar un resultado, el donut enseña el suyo -->
        <div v-if="s" ref="balanceCard" class="spot col-span-2 lg:col-span-4 rounded-3xl bg-base-200 p-4 sm:p-5 lg:p-6 flex flex-col gap-4" :class="balanceOn && 'is-on'">
            <h3 class="text-xs uppercase tracking-widest font-black text-base-content/65">Balance oficial</h3>
            <div class="flex items-center gap-4 sm:gap-6">
                <div class="relative size-32 xl:size-36 shrink-0">
                    <svg viewBox="0 0 180 180" class="size-full -rotate-90" aria-hidden="true">
                        <circle cx="90" cy="90" :r="R" fill="none" class="stroke-base-content/10" stroke-width="18" />
                        <circle v-for="(arc, i) in record" :key="arc.label" class="donut-arc" cx="90" cy="90" :r="R" fill="none"
                            :class="[arc.stroke, hovered && hovered !== arc.label && 'opacity-25']" :stroke-width="hovered === arc.label ? 24 : 18"
                            :stroke-dasharray="`${balanceOn ? arc.length : 0} ${CIRCUMFERENCE}`" :stroke-dashoffset="-arc.offset"
                            :style="{ '--d': `${150 + i * 250}ms` }" />
                    </svg>
                    <div class="absolute inset-0 flex flex-col items-center justify-center">
                        <AnimatedNumber class="text-3xl font-black tracking-tight" :value="shown?.percent" suffix="%" :duration="hovered ? 300 : 1600" />
                        <span class="text-[0.6875rem] font-bold text-base-content/65 lowercase">{{ shown?.label }}</span>
                    </div>
                </div>
                <ul class="flex-1 min-w-0" @pointerleave="hovered = null">
                    <li v-for="row in record" :key="row.label" class="flex items-center gap-2.5 py-1.5 text-sm" @pointerenter="(e) => e.pointerType === 'mouse' && (hovered = row.label)">
                        <span class="size-2.5 rounded-full shrink-0" :class="row.dot"></span>
                        <span class="flex-1 font-semibold">{{ row.label }}</span>
                        <AnimatedNumber class="font-black" :value="row.value" />
                    </li>
                    <li class="flex items-center gap-2.5 pt-2 mt-1 text-sm border-t border-base-content/10">
                        <span class="flex-1 text-base-content/75">Partidos</span>
                        <AnimatedNumber class="font-black" :value="s.gamesPlayed" />
                    </li>
                </ul>
            </div>
            <div class="mt-auto">
                <div class="flex justify-between text-sm mb-1.5">
                    <span><AnimatedNumber class="text-lg font-black" :value="s.goals" /> <span class="text-base-content/65">goles a favor</span></span>
                    <span><AnimatedNumber class="text-lg font-black" :value="s.goalsAgainst" /> <span class="text-base-content/65">en contra</span></span>
                </div>
                <div class="flex h-2 rounded-full overflow-hidden gap-0.5" aria-hidden="true">
                    <div class="goals-bar bg-primary origin-left" :style="{ flexGrow: s.goals }"></div>
                    <div class="goals-bar bg-base-content/25 origin-right" :style="{ flexGrow: s.goalsAgainst }"></div>
                </div>
                <p class="mt-2 text-xs text-base-content/65">{{ perGame(s.goals) }} por partido y {{ perGame(s.goalsAgainst) }} encajados<template v-if="updatedAt"> · datos de EA del {{ updatedAt }}</template></p>
            </div>
        </div>
        <div v-else-if="clubLoading" class="col-span-2 lg:col-span-4 skeleton rounded-3xl min-h-72"></div>
        <div v-else class="col-span-2 lg:col-span-4 rounded-3xl bg-base-200 p-6 grid place-items-center">
            <EmptyState compact icon="error" title="EA no responde ahora mismo" text="El balance y las divisiones volverán en un rato." />
        </div>

        <!-- Racha actual: con el color del resultado -->
        <div v-if="currentStreak" class="spot col-span-1 lg:col-span-3 flex flex-col min-h-36 rounded-3xl p-4 sm:p-5 lg:p-6" :class="STREAK_TILE[currentStreak.result]">
            <h3 class="text-xs uppercase tracking-widest font-black text-base-content/65">Racha actual</h3>
            <AnimatedNumber class="block mt-auto pt-3 text-5xl lg:text-7xl font-black tracking-tighter" :class="STREAK_CLASS[currentStreak.result]" :value="currentStreak.count" />
            <p class="mt-1 text-sm font-semibold">{{ currentStreak.label }}</p>
            <p class="text-xs text-base-content/75">contando amistosos</p>
            <ul class="mt-3 flex gap-1" aria-label="Últimos resultados, del más antiguo al más reciente">
                <li v-for="(r, i) in lastResults" :key="r.id" class="h-1.5 flex-1 rounded-full" :class="[RESULT[r.result]?.dot, i < lastResults.length - currentStreak.count && 'opacity-40']">
                    <span class="sr-only">{{ RESULT[r.result]?.name }}</span>
                </li>
            </ul>
        </div>
        <div v-else class="col-span-1 lg:col-span-3 rounded-3xl min-h-36" :class="loading ? 'skeleton' : 'bg-base-200'"></div>

        <!-- Mejor división: el escudo sube la escalera -->
        <div v-if="s" ref="ladderCard" class="spot col-span-1 lg:col-span-7 rounded-3xl bg-base-200 p-4 sm:p-5 lg:p-6 flex flex-col lg:flex-row lg:items-end gap-4 lg:gap-8" :class="ladderOn && 'is-on'">
            <div class="flex-1 lg:flex-none flex flex-col lg:self-stretch">
                <h3 class="text-xs uppercase tracking-widest font-black text-base-content/65">Mejor división</h3>
                <p class="mt-auto pt-3 text-2xl sm:text-3xl lg:text-5xl font-black tracking-tighter" :class="!division && 'text-xl! lg:text-3xl! tracking-tight! text-base-content/75'">{{ division ? s.bestDivisionName ?? `División ${division}` : "Sin dato de EA" }}</p>
                <p class="mt-1 text-xs text-base-content/75">{{ s.promotions }} {{ s.promotions === 1 ? "ascenso" : "ascensos" }} · {{ s.relegations }} {{ s.relegations === 1 ? "descenso" : "descensos" }}</p>
            </div>
            <div class="relative flex-none lg:flex-1 flex items-end h-34 lg:h-36" role="img" :aria-label="division ? `División ${division} de 10, siendo la 1 la más alta` : 'Escalera de divisiones, sin dato'">
                <div v-for="(d, i) in DIVISIONS" :key="d" class="flex-1 px-px sm:px-0.5">
                    <div class="ladder-bar rounded-t-md origin-bottom" :class="d === division ? 'is-best bg-primary' : division && d > division ? 'bg-primary/30' : 'bg-base-content/10'"
                        :style="{ height: `${stepHeight(d)}px`, '--d': `${i * 60}ms` }"></div>
                </div>
                <span v-if="division" ref="crest" class="absolute -translate-x-1/2" :style="{ left: `${(10 - division) * 10 + 5}%`, bottom: `${stepHeight(division) + 4}px` }">
                    <ClubCrest :club="CLUB" :name="CLUB.name" class="size-6 lg:size-7" />
                </span>
            </div>
        </div>
        <div v-else-if="clubLoading" class="col-span-1 lg:col-span-7 skeleton rounded-3xl min-h-36"></div>
    </div>

    <div v-if="matches.length" class="grid lg:grid-cols-2 gap-3 lg:gap-4 reveal-sides">
        <!-- Cómo juega -->
        <div ref="styleCard" class="spot rounded-3xl bg-base-200 p-4 sm:p-5 lg:p-6 flex flex-col gap-5" :class="styleOn && 'is-on'">
            <h3 class="text-xs uppercase tracking-widest font-black text-base-content/65">Cómo juega</h3>
            <div v-for="(row, r) in playStyle" :key="row.label" class="my-auto">
                <div class="flex items-baseline justify-between gap-3 mb-2">
                    <span class="text-sm font-semibold">{{ row.label }}</span>
                    <AnimatedNumber class="text-2xl lg:text-3xl font-black tracking-tight" :value="row.percent" suffix="%" />
                </div>
                <div class="h-2.5 rounded-full bg-base-content/10 overflow-hidden" aria-hidden="true">
                    <div class="style-bar h-full rounded-full bg-primary origin-left" :style="{ width: `${row.percent}%`, '--d': `${r * 180}ms` }"></div>
                </div>
            </div>
        </div>

        <!-- Quién marca los goles, sobre el campo -->
        <div ref="goalsCard" class="spot rounded-3xl bg-base-200 p-4 sm:p-5 lg:p-6 flex flex-col gap-4" :class="goalsOn && 'is-on'">
            <h3 class="text-xs uppercase tracking-widest font-black text-base-content/65">Quién marca los goles</h3>
            <EmptyState v-if="goalsByPosition.length === 0" compact icon="ball" title="Todavía no hay goles registrados" />
            <template v-else>
                <div class="relative flex-1 min-h-36 sm:min-h-44 rounded-2xl overflow-hidden bg-base-300 ring-1 ring-base-content/10" aria-hidden="true">
                    <svg class="pitch-lines absolute inset-0 size-full text-base-content/15" viewBox="0 0 200 100" preserveAspectRatio="none" fill="none" stroke="currentColor">
                        <g stroke-width="1.5">
                            <path vector-effect="non-scaling-stroke" d="M100 0V100" />
                            <path vector-effect="non-scaling-stroke" d="M0 22H28V78H0" />
                            <path vector-effect="non-scaling-stroke" d="M200 22H172V78H200" />
                            <ellipse vector-effect="non-scaling-stroke" cx="100" cy="50" rx="18" ry="24" />
                        </g>
                    </svg>
                    <div class="absolute inset-0 grid grid-cols-4 place-items-center">
                        <span v-for="(p, i) in pitch" :key="p.position" class="bubble grid place-items-center rounded-full font-black tabular-nums"
                            :class="p.goals ? 'bg-primary text-primary-content' : 'bg-base-content/10 text-base-content/65'"
                            :style="{ width: `${p.size}rem`, height: `${p.size}rem`, fontSize: p.size > 3 ? '1rem' : '0.6875rem', '--d': `${300 + i * 160}ms` }">{{ p.percent.toFixed(0) }}%</span>
                    </div>
                </div>
                <dl class="grid grid-cols-4 text-center">
                    <div v-for="p in pitch" :key="p.position" class="flex flex-col-reverse min-w-0">
                        <dt class="text-[0.6875rem] sm:text-xs text-base-content/75 truncate">{{ translatePosition(p.position) }}</dt>
                        <dd class="font-black"><AnimatedNumber :value="p.goals" /> <span class="sr-only">goles, {{ p.percent.toFixed(0) }}%</span></dd>
                    </div>
                </dl>
            </template>
        </div>
    </div>
    <div v-else-if="loading" class="grid lg:grid-cols-2 gap-3 lg:gap-4">
        <div v-for="n in 2" :key="n" class="skeleton rounded-3xl h-72"></div>
    </div>
    </div>
</template>

<style scoped>
/* Jugador del momento: el fondo de las cartas de la plantilla (color del club oscureciéndose hacia
   abajo; las fotos son recortes sin fondo) y un degradado bajo el texto */
.moment {
    background:
        radial-gradient(110% 80% at 25% 0%, color-mix(in oklab, var(--color-primary) 60%, transparent), transparent 70%),
        linear-gradient(160deg, color-mix(in oklab, var(--color-primary) 40%, #15171d), #101217 75%);
}
.moment-info { background: linear-gradient(to top, rgb(8 9 12 / 0.92), rgb(8 9 12 / 0.66) 60%, transparent); }
/* El borde derecho de la foto se funde con el fondo, en vez de cortarse */
.moment-photo { mask-image: linear-gradient(to right, #000 72%, transparent); }
/* Detrás de la foto: apaga su fondo alrededor del jugador, como en la cabecera de la ficha */
.moment-shade { background: linear-gradient(to right, rgb(8 9 12 / 0.3), rgb(8 9 12 / 0.7) 50%, rgb(8 9 12 / 0.55)); }

/* Lo que se dibuja al verse la casilla (.is-on). Todo dentro de no-preference: con movimiento reducido,
   directamente el estado final. --d: el retraso de cada pieza */
.donut-arc { transition: opacity 0.25s, stroke-width 0.25s; }
@media (prefers-reduced-motion: no-preference) {
    /* La foto entra desde abajo y un foco cruza la carta una vez */
    .moment-photo {
        translate: 0 12%;
        opacity: 0;
        transform-origin: bottom left;
        transition: translate 1s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.5s, scale 0.6s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .is-on .moment-photo { translate: 0 0; opacity: 1; }
    .moment:hover .moment-photo { scale: 1.05; }
    /* ::before y ::after ya los usa .spot (con ratón): el foco va en el fondo del texto grande */
    .moment-beam {
        background: linear-gradient(100deg, transparent 35%, rgb(255 255 255 / 0.28) 50%, transparent 65%);
        translate: -120% 0;
    }
    .is-on .moment-beam { translate: 120% 0; transition: translate 1.4s cubic-bezier(0.4, 0, 0.2, 1) 0.45s; }

    .donut-arc { transition: stroke-dasharray 1.1s cubic-bezier(0.22, 1, 0.36, 1) var(--d, 0ms), opacity 0.25s, stroke-width 0.25s; }
    .goals-bar { scale: 0 1; transition: scale 1.2s cubic-bezier(0.22, 1, 0.36, 1) 0.3s; }
    .ladder-bar { scale: 1 0; transition: scale 0.6s cubic-bezier(0.22, 1, 0.36, 1) var(--d); }
    .is-on :is(.goals-bar, .ladder-bar) { scale: 1 1; }
    /* La mejor división late un par de veces cuando llega el escudo */
    .is-on .is-best { animation: best-glow 0.9s ease-out 1.9s 2; }

    .style-bar { scale: 0 1; transition: scale 1.1s cubic-bezier(0.22, 1, 0.36, 1) var(--d); }
    .is-on .style-bar { scale: 1 1; }

    /* El campo se pinta de nuestra portería a la suya */
    .pitch-lines { clip-path: inset(0 100% 0 0); transition: clip-path 0.9s ease-out; }
    .is-on .pitch-lines { clip-path: inset(0); }
    .bubble { scale: 0; transition: scale 0.7s cubic-bezier(0.34, 1.56, 0.64, 1) var(--d); }
    .is-on .bubble { scale: 1; }
}
@keyframes best-glow {
    from { box-shadow: 0 0 0 0 color-mix(in oklab, var(--color-primary) 70%, transparent); }
    to { box-shadow: 0 0 0 1rem transparent; }
}
</style>
