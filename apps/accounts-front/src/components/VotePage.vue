<script setup lang="ts">
/**
 * /votar: el jugador del mes, de todos los clubes. Del 1 al 5 se vota el del mes anterior; el resto, quién lo es ahora,
 * cuándo es la próxima y quién lo ha sido. Los candidatos los ve cualquiera; para votar hace falta sesión y jugador.
 *
 * Cada candidato, en una carta o en una tabla, con los números de su puesto si se filtra por él, y su mes entero al
 * pulsarlo (vote/CandidateDetail). El voto es secreto: se enseña cómo se reparten, sin decir entre quiénes (vote/VoteSplit), y
 * los candidatos salen por orden alfabético (o por lo que se elija), nunca por votos.
 */
import { computed, onMounted, ref, shallowRef, watch } from "vue"
import { MONTH_AWARD, MONTH_VOTE, PLAYER_POSITIONS, lastVoteDay, monthAwardName, monthWord, periodName, votingPeriod, type IMonthAward, type IMonthDetail, type IMyMonthVote } from "@trueno-proclub-services/shared"
import { useAccount } from "@/composables/useAccount"
import { ApiError } from "@/lib/api"
import { getMonthAward, getMonthDetails, getMyVote, sendVote } from "@/lib/monthAward"
import { POSITION_NAMES, arrange, countIn, metricsOf, nominees, playerHref, type Nominee, type PositionFilter, type SortKey, type VoteState } from "@/lib/monthVote"
import { markFirstStep } from "@/lib/firstStepsApi"
import { toast } from "@/lib/toast"
import CandidateCard from "./vote/CandidateCard.vue"
import CandidateDetail from "./vote/CandidateDetail.vue"
import CandidateTable from "./vote/CandidateTable.vue"
import VoteRules from "./vote/VoteRules.vue"
import VoteSplit from "./vote/VoteSplit.vue"
import LevelAvatar from "@trueno-proclub-services/ui/levels/LevelAvatar.vue"
import MonthAwardTeaser from "@trueno-proclub-services/ui/levels/MonthAwardTeaser.vue"
import MonthWinnerCard from "@trueno-proclub-services/ui/levels/MonthWinnerCard.vue"
import Toaster from "./ui/Toaster.vue"

const { isPending, isLoggedIn } = useAccount()
const award = shallowRef<IMonthAward | null>(null)
const details = shallowRef<IMonthDetail[]>([])
const mine = ref<IMyMonthVote | null>(null)
const failed = ref(false)
const voting = computed(() => award.value?.voting ?? null)
/** Es época de votar pero nadie ha jugado bastante */
const nobody = computed(() => !!award.value && !voting.value && !!votingPeriod())
const voters = computed(() => Math.max(voting.value?.voters ?? 0, mine.value?.voters ?? 0))
const winners = computed(() => award.value?.winners.filter((w) => w.period !== award.value?.current?.period) ?? [])

const DETAIL_WAIT = 4000
async function load() {
    failed.value = false
    // El detalle, a la vez: si no llega (un api sin actualizar, o tarda), se vota igual con los números de siempre
    const detail = votingPeriod() ? Promise.race([getMonthDetails().catch(() => null), new Promise<null>((r) => setTimeout(r, DETAIL_WAIT, null))]) : null
    try {
        const next = await getMonthAward()
        details.value = (await detail)?.candidates ?? []
        award.value = next
    } catch { failed.value = true }
}
onMounted(load)

watch(isLoggedIn, async (logged) => {
    if (!logged) return
    mine.value = await getMyVote().catch(() => null)
}, { immediate: true })

// Pasarse es uno de los primeros pasos de la cuenta; mientras se vota, lo apunta el voto
watch([award, isLoggedIn], ([a, logged]) => { if (a && logged && !votingPeriod()) void markFirstStep("month").catch(() => { /* sin jugador, no hay pasos */ }) }, { immediate: true })

// ── Quiénes y en qué orden ──
const all = computed(() => nominees(voting.value?.candidates ?? [], details.value))
const detailed = computed(() => !!all.value[0]?.detail)
const filter = ref<PositionFilter>("all")
const FILTERS = computed(() => [{ key: "all" as PositionFilter, label: "Todos", count: all.value.length }, ...PLAYER_POSITIONS.map((p) => ({ key: p as PositionFilter, label: POSITION_NAMES[p].many, count: countIn(all.value, p) }))])
/** Por partido de inicio: con los totales, quien más ha jugado siempre parece mejor. Sin el detalle, los de siempre */
const numbers = ref<"game" | "total">("game")
const byGame = computed(() => detailed.value && numbers.value === "game")
const metrics = computed(() => metricsOf(filter.value, detailed.value, byGame.value))
const sort = ref<SortKey>("name")
// Cada puesto tiene sus números: si el que ordenaba no está, por nombre
watch(metrics, (list) => { if (!list.some((m) => m.key === sort.value)) sort.value = "name" })
const list = computed(() => arrange(all.value, filter.value, sort.value, byGame.value))
const view = ref<"cards" | "table">("cards")

// ── El detalle ──
const openId = ref<string | null>(null)
const place = computed(() => list.value.findIndex((n) => n.c.playerId === openId.value))
const opened = computed(() => list.value[place.value] ?? null)
function open(playerId: string | null) { openId.value = playerId; problem.value = "" }
const step = (by: 1 | -1) => open(list.value[(place.value + by + list.value.length) % list.value.length]?.c.playerId ?? null)

// ── Votar ──
const choice = computed(() => voting.value?.candidates.find((c) => c.playerId === mine.value?.candidateId) ?? null)
const stateOf = (n: Nominee): VoteState =>
    n.c.playerId === mine.value?.playerId ? "me" : n.c.playerId === mine.value?.candidateId ? "mine" : mine.value?.candidateId ? "change" : "vote"
const unlinked = computed(() => isLoggedIn.value && !!mine.value && !mine.value.playerId)
/** Lo que falta para votar; null: nada */
const needs = computed(() => (isPending.value ? null : !isLoggedIn.value ? "/login?redirect=%2Fvotar" : unlinked.value ? "/bienvenida?redirect=/votar" : null))
/** A quién se está votando ahora mismo */
const sending = ref<string | null>(null)
const problem = ref("")
const ERRORS: Record<string, string> = {
    VOTE_CLOSED: "La votación ya ha terminado",
    NOT_LINKED: "Para votar tienes que vincular tu jugador",
    SELF_VOTE: "No puedes votarte",
    NOT_A_CANDIDATE: "Ese jugador ya no es candidato",
}
async function vote({ c }: Nominee) {
    if (sending.value) return
    sending.value = c.playerId
    problem.value = ""
    try {
        mine.value = await sendVote(c.playerId)
        toast(`Has votado a ${c.playerName}`)
    } catch (e) {
        const code = e instanceof ApiError ? e.code : ""
        const text = ERRORS[code] ?? "No se ha podido votar. Inténtalo otra vez"
        // Los avisos quedan detrás de la ventana: con ella abierta, se dice dentro
        if (openId.value) problem.value = text
        else toast(text, "error")
        if (code === "VOTE_CLOSED" || code === "NOT_A_CANDIDATE") void load()
    } finally {
        sending.value = null
    }
}
</script>

<template>
    <div class="space-y-6">
        <header>
            <h1 class="text-3xl sm:text-4xl font-black tracking-tight">{{ MONTH_AWARD.name }}</h1>
            <p class="text-base-content/75 mt-1">Uno solo entre todos los clubes, y lo elegís vosotros. Se lleva el título para siempre y un marco que solo tiene quien lo es.</p>
        </header>

        <div v-if="failed" role="alert" class="alert alert-error alert-soft">
            <span>La votación no está disponible ahora mismo.</span><button type="button" class="btn btn-sm" @click="load">Reintentar</button>
        </div>
        <div v-else-if="!award" class="space-y-3" aria-busy="true">
            <div class="skeleton h-96 sm:h-88 rounded-box"></div>
            <div class="grid sm:grid-cols-3 gap-3"><div v-for="i in 3" :key="i" class="skeleton h-48 rounded-box"></div></div>
        </div>

        <!-- ═══ SE PUEDE VOTAR ═══ -->
        <section v-else-if="voting" aria-labelledby="votacion" class="space-y-4">
            <h2 id="votacion" class="sr-only">{{ monthAwardName(voting.period) }}</h2>
            <div class="grid gap-4" :class="voting.split !== undefined && 'lg:grid-cols-[3fr_2fr]'">
                <MonthAwardTeaser class="flex flex-col justify-center" :award="award" :pick="choice" :voted="!!choice" :voters="voters" :steps="false">
                    <p class="text-sm sm:text-base text-white/85 text-balance"><template v-if="choice">Este es tu voto. Lo puedes cambiar hasta el {{ lastVoteDay(voting.period) }}.</template><template v-else>Se vota hasta el {{ lastVoteDay(voting.period) }}, incluido.</template></p>
                </MonthAwardTeaser>
                <!-- Un api sin actualizar no lo manda -->
                <VoteSplit v-if="voting.split !== undefined" :split="voting.split" />
            </div>

            <p v-if="!isPending && !isLoggedIn" class="alert alert-info alert-soft">Para votar hay que entrar con tu cuenta y tener tu jugador vinculado.</p>
            <div v-else-if="unlinked" role="status" class="alert alert-warning alert-soft">
                <span>Solo votan las cuentas con un jugador vinculado.</span><a href="/bienvenida?redirect=/votar" class="btn btn-sm whitespace-nowrap">Vincular</a>
            </div>

            <!-- Puesto, números y vista: se queda arriba al bajar -->
            <div v-if="detailed" class="bar sticky top-0 z-20 -mx-3 px-3 sm:-mx-4 sm:px-4 py-2 flex flex-col lg:flex-row lg:items-center gap-2 lg:gap-4">
                <div class="flex gap-1.5 overflow-x-auto -mx-3 px-3 sm:mx-0 sm:px-0 lg:flex-1 no-bar" role="group" aria-label="Candidatos por puesto">
                    <button v-for="f in FILTERS" :key="f.key" type="button" :aria-pressed="filter === f.key" :disabled="!f.count" @click="filter = f.key"
                        class="min-h-10 shrink-0 rounded-full px-3.5 text-sm font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed" :class="filter === f.key ? 'bg-primary text-primary-content' : 'bg-base-200 hover:bg-base-300 dark:hover:bg-base-100'">{{ f.label }} <span class="font-semibold opacity-80 tabular-nums">{{ f.count }}</span></button>
                </div>
                <div class="flex items-center justify-between gap-2">
                    <div role="group" aria-label="Números" class="switch">
                        <button v-for="v in ([['game', 'Por partido'], ['total', 'Totales']] as const)" :key="v[0]" type="button" :aria-pressed="numbers === v[0]" @click="numbers = v[0]">{{ v[1] }}</button>
                    </div>
                    <div role="group" aria-label="Vista" class="switch">
                        <button v-for="v in ([['cards', 'Cartas'], ['table', 'Tabla']] as const)" :key="v[0]" type="button" :aria-pressed="view === v[0]" @click="view = v[0]">{{ v[1] }}</button>
                    </div>
                </div>
            </div>

            <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-6">
                <p class="text-sm text-base-content/75 text-pretty" aria-live="polite">
                    <template v-if="filter === 'all'">{{ all.length }} candidatos: quienes jugaron al menos {{ MONTH_VOTE.minGames }} partidos en {{ monthWord(voting.period) }}, sumando los clubes.</template>
                    <template v-else>Quienes han jugado bastante {{ POSITION_NAMES[filter].as }}, aunque también jueguen en otro puesto. Los números son de todo el mes<template v-if="filter === 'goalkeeper'">; las paradas y los goles encajados, solo de portero</template>.</template>
                </p>
                <label v-if="detailed" class="select select-sm h-10 rounded-full w-full sm:w-64 shrink-0"><span class="label">Ordenar</span>
                    <select v-model="sort"><option value="name">Nombre</option><option v-for="m in metrics" :key="m.key" :value="m.key">{{ m.label }}</option></select>
                </label>
            </div>

            <CandidateTable v-if="detailed && view === 'table'" v-model:sort="sort" :list="list" :metrics="metrics" :state-of="stateOf" @open="open" />
            <ul v-else class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
                <li v-for="n in list" :key="n.c.playerId" class="candidate-slot">
                    <CandidateCard :nominee="n" :metrics="metrics" :sort="sort" :state="stateOf(n)" :needs="needs" :busy="sending === n.c.playerId" :disabled="!!sending || isPending" @open="open(n.c.playerId)" @vote="vote(n)" />
                </li>
            </ul>
            <CandidateDetail v-if="detailed" :nominee="opened" :month="periodName(voting.period)" :by-game="byGame" :state="opened ? stateOf(opened) : 'vote'" :needs="needs" :busy="!!sending" :error="problem" :place="place + 1" :count="list.length" @close="open(null)" @step="step" @vote="opened && vote(opened)" />
        </section>

        <!-- ═══ EL VIGENTE Y LA PRÓXIMA ═══ -->
        <template v-if="award">
            <p v-if="nobody" class="rounded-box bg-base-200 p-5">Nadie jugó {{ MONTH_VOTE.minGames }} partidos el mes pasado: esta vez no hay votación.</p>
            <p v-if="award.counting" role="status" class="rounded-box bg-base-200 p-5 font-semibold">Contando los votos de {{ monthWord(award.counting) }}: en unos minutos se sabrá.</p>
            <section v-if="award.current" aria-labelledby="vigente">
                <h2 id="vigente" class="text-xl font-black mb-3">{{ voting ? "Hasta que acabe la votación" : "Ahora mismo" }}</h2>
                <MonthWinnerCard :winner="award.current" :href="playerHref(award.current)" />
            </section>
            <MonthAwardTeaser v-if="!voting && !award.counting" :award="award">
                <template v-if="!isPending">
                    <a v-if="!isLoggedIn" href="/login?redirect=%2Fvotar" class="btn btn-sm sm:btn-md rounded-xl border-0 bg-white text-black hover:bg-white/85">Entrar para poder votar</a>
                    <a v-else-if="unlinked" href="/bienvenida?redirect=/votar" class="btn btn-sm sm:btn-md rounded-xl border-0 bg-white text-black hover:bg-white/85">Vincular mi jugador</a>
                    <p v-else-if="mine?.playerId" class="flex items-start gap-2 text-sm sm:text-base font-semibold"><svg class="size-5 shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>Lo tienes todo para votar. Te avisaremos cuando empiece.</p>
                </template>
            </MonthAwardTeaser>
            <section aria-labelledby="reglas">
                <h2 id="reglas" class="text-xl font-black mb-3">Cómo se vota</h2>
                <VoteRules />
            </section>
            <section v-if="winners.length" aria-labelledby="anteriores">
                <h2 id="anteriores" class="text-xl font-black mb-3">Meses anteriores</h2>
                <ul class="grid sm:grid-cols-2 gap-3">
                    <li v-for="w in winners" :key="w.period">
                        <a :href="playerHref(w)" class="flex items-center gap-3 rounded-box bg-base-200 p-3 hover:bg-base-300/70">
                            <LevelAvatar :src="w.imageUrl" :look="w.look" class="size-14" />
                            <span class="min-w-0"><span class="block text-xs font-bold text-base-content/75 first-letter:uppercase">{{ monthWord(w.period) }} de {{ w.period.slice(0, 4) }}</span><span class="block font-black truncate">{{ w.playerName }}</span></span>
                        </a>
                    </li>
                </ul>
            </section>
        </template>

        <Toaster />
    </div>
</template>

<style scoped>
/* Con muchos candidatos, lo que no se ve no se pinta */
.candidate-slot { content-visibility: auto; contain-intrinsic-size: auto 21rem; }
/* El fondo de la página, casi opaco: sin desenfoque, que en el móvil cuesta */
.bar { background: color-mix(in oklab, var(--color-base-100) 94%, transparent); }
[data-theme="dark"] .bar { background: color-mix(in oklab, var(--color-base-300) 94%, transparent); }
.no-bar { scrollbar-width: none; }
.switch { display: inline-flex; border-radius: 9999px; padding: 0.25rem; background: var(--color-base-200); }
.switch button { min-height: 2rem; border-radius: 9999px; padding: 0 0.75rem; font-size: 0.875rem; font-weight: 700; white-space: nowrap; cursor: pointer; }
.switch button:hover { background: color-mix(in oklab, var(--color-base-content) 6%, transparent); }
/* Lo elegido, sin el rojo: ese es para el puesto y para votar */
.switch button[aria-pressed="true"] { background: var(--color-base-content); color: var(--color-base-100); }
.switch button:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 2px; }
</style>
