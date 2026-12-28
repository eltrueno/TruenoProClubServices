<script setup lang="ts">
/**
 * /votar: el jugador del mes, de todos los clubes. Del 1 al 5 se vota el del mes anterior; el resto, quién lo es ahora,
 * cuándo es la próxima y quién lo ha sido. Los candidatos los ve cualquiera; para votar hace falta sesión y jugador.
 *
 * El voto es secreto y no se enseña cómo va: salen por orden alfabético (o por lo que se elija), nunca por votos.
 */
import { computed, onMounted, ref, shallowRef, watch } from "vue"
import { MONTH_AWARD, MONTH_VOTE, decimal, lastVoteDay, monthAwardName, monthWord, sameClub, voteTimeLeft, votingPeriod, type IMonthAward, type IMonthCandidate, type IMyMonthVote } from "@trueno-proclub-services/shared"
import { useAccount } from "@/composables/useAccount"
import { BRAND_CLUBS } from "@/config/site"
import { ApiError } from "@/lib/api"
import { getMonthAward, getMyVote, sendVote } from "@/lib/monthAward"
import { markFirstStep } from "@/lib/firstStepsApi"
import { toast } from "@/lib/toast"
import LevelAvatar from "./levels/LevelAvatar.vue"
import MonthWinnerCard from "./levels/MonthWinnerCard.vue"
import Toaster from "./ui/Toaster.vue"

const { isPending, isLoggedIn } = useAccount()
const award = shallowRef<IMonthAward | null>(null)
const mine = ref<IMyMonthVote | null>(null)
const failed = ref(false)
const voting = computed(() => award.value?.voting ?? null)
/** Es época de votar pero nadie ha jugado bastante */
const nobody = computed(() => !!award.value && !voting.value && !!votingPeriod())
const voters = computed(() => Math.max(voting.value?.voters ?? 0, mine.value?.voters ?? 0))
const winners = computed(() => award.value?.winners.filter((w) => w.period !== award.value?.current?.period) ?? [])
const nextMonth = computed(() => (award.value ? new Date(award.value.next.opensAt).toLocaleDateString("es-ES", { month: "long", timeZone: "Europe/Madrid" }) : ""))

async function load() {
    failed.value = false
    try { award.value = await getMonthAward() } catch { failed.value = true }
}
onMounted(load)

/** El elegido, sin mandar */
const picked = ref<string | null>(null)
watch(isLoggedIn, async (logged) => {
    if (!logged || !votingPeriod()) return
    mine.value = await getMyVote().catch(() => null)
    picked.value ??= mine.value?.candidateId ?? null
}, { immediate: true })

// Pasarse es uno de los primeros pasos de la cuenta; mientras se vota, lo apunta el voto
watch([award, isLoggedIn], ([a, logged]) => { if (a && logged && !votingPeriod()) void markFirstStep("month").catch(() => { /* sin jugador, no hay pasos */ }) }, { immediate: true })

// ── Orden ──
const SORTS = [
    { key: "name", label: "Nombre" }, { key: "games", label: "Partidos" }, { key: "goals", label: "Goles" }, { key: "assists", label: "Asistencias" }, { key: "rating", label: "Media" }, { key: "motm", label: "MVP" },
] as const
const sort = ref<(typeof SORTS)[number]["key"]>("name")
const candidates = computed(() => {
    const list = voting.value?.candidates ?? [], key = sort.value
    return key === "name" ? list : [...list].sort((a, b) => b[key] - a[key])
})
const crests = (c: IMonthCandidate) => BRAND_CLUBS.filter((b) => c.clubs.some((x) => sameClub(x.name, b.name)))
const playerHref = (c: Pick<IMonthCandidate, "playerId" | "clubs">) => `${(BRAND_CLUBS.find((b) => sameClub(b.name, c.clubs[0]?.name ?? "")) ?? BRAND_CLUBS[0]!).webUrl}/jugador?id=${encodeURIComponent(c.playerId)}`

// ── Votar ──
const choice = computed(() => voting.value?.candidates.find((c) => c.playerId === picked.value) ?? null)
const isMe = (c: IMonthCandidate) => c.playerId === mine.value?.playerId
const unlinked = computed(() => isLoggedIn.value && !!mine.value && !mine.value.playerId)
const saving = ref(false)
const ERRORS: Record<string, string> = {
    VOTE_CLOSED: "La votación ya ha terminado",
    NOT_LINKED: "Para votar tienes que vincular tu jugador",
    SELF_VOTE: "No puedes votarte",
    NOT_A_CANDIDATE: "Ese jugador ya no es candidato",
}
async function vote() {
    if (!choice.value || saving.value) return
    saving.value = true
    try {
        mine.value = await sendVote(choice.value.playerId)
        toast(`Has votado a ${choice.value.playerName}`)
    } catch (e) {
        const code = e instanceof ApiError ? e.code : ""
        toast(ERRORS[code] ?? "No se ha podido votar. Inténtalo otra vez", "error")
        if (code === "VOTE_CLOSED" || code === "NOT_A_CANDIDATE") void load()
    } finally {
        saving.value = false
    }
}
</script>

<template>
    <div class="max-w-4xl mx-auto space-y-6" :class="choice && 'pb-20'">
        <header>
            <h1 class="text-3xl sm:text-4xl font-black tracking-tight">{{ MONTH_AWARD.name }}</h1>
            <p class="text-base-content/75 mt-1">Uno solo entre todos los clubes, y lo elegís vosotros. Se lleva el título para siempre y un marco que solo tiene quien lo es.</p>
        </header>

        <div v-if="failed" role="alert" class="alert alert-error alert-soft">
            <span>La votación no está disponible ahora mismo.</span><button type="button" class="btn btn-sm" @click="load">Reintentar</button>
        </div>
        <div v-else-if="!award" class="space-y-3" aria-busy="true">
            <div class="skeleton h-28 rounded-box"></div>
            <div class="grid sm:grid-cols-2 gap-3"><div v-for="i in 8" :key="i" class="skeleton h-24 rounded-box"></div></div>
        </div>

        <!-- ═══ SE PUEDE VOTAR ═══ -->
        <section v-else-if="voting" aria-labelledby="votacion" class="space-y-4">
            <div class="ballot rounded-box p-4 sm:p-6 text-white shadow-md">
                <h2 id="votacion" class="text-xl sm:text-2xl font-black leading-tight">{{ monthAwardName(voting.period) }}</h2>
                <p class="mt-1 text-white/85">{{ voteTimeLeft() }}: se puede votar, y cambiar el voto, hasta el {{ lastVoteDay(voting.period) }} incluido.</p>
                <p class="mt-1 text-white/85" aria-live="polite"><template v-if="voters">{{ voters === 1 ? "Ha votado 1 persona" : `Han votado ${voters} personas` }}. </template>Cómo va no se ve hasta el final.</p>
            </div>

            <p v-if="!isPending && !isLoggedIn" class="alert alert-info alert-soft">Para votar hay que entrar con tu cuenta y tener tu jugador vinculado.</p>
            <div v-else-if="unlinked" role="status" class="alert alert-warning alert-soft">
                <span>Solo votan las cuentas con un jugador vinculado.</span><a href="/bienvenida?redirect=/votar" class="btn btn-sm whitespace-nowrap">Vincular</a>
            </div>

            <div class="flex gap-2 overflow-x-auto -mx-3 px-3 py-1 sm:mx-0 sm:px-0 sm:flex-wrap" role="group" aria-label="Ordenar candidatos por">
                <button v-for="s in SORTS" :key="s.key" type="button" :aria-pressed="sort === s.key" @click="sort = s.key"
                    class="min-h-10 shrink-0 rounded-full px-4 text-sm font-bold cursor-pointer" :class="sort === s.key ? 'bg-primary text-primary-content' : 'bg-base-200 hover:bg-base-300'">{{ s.label }}</button>
            </div>

            <fieldset>
                <legend class="text-sm text-base-content/75 pb-3">{{ candidates.length }} candidatos: quienes jugaron al menos {{ MONTH_VOTE.minGames }} partidos en {{ monthWord(voting.period) }}, sumando los clubes.</legend>
                <ul class="grid sm:grid-cols-2 gap-3">
                    <li v-for="c in candidates" :key="c.playerId">
                        <label class="candidate" :class="isMe(c) ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer hover:bg-base-300/70'">
                            <input v-model="picked" type="radio" name="candidate" class="radio radio-primary shrink-0" :value="c.playerId" :disabled="isMe(c) || unlinked" />
                            <LevelAvatar :src="c.imageUrl" :look="c.look" class="size-16" />
                            <span class="min-w-0 flex-1">
                                <span class="flex items-center gap-1.5 min-w-0">
                                    <span class="font-black truncate">{{ c.playerName }}</span>
                                    <img v-for="b in crests(c)" :key="b.id" :src="b.logo" :alt="b.name" :title="b.name" width="18" height="18" class="size-4.5 object-contain shrink-0" />
                                </span>
                                <span v-if="isMe(c)" class="block text-xs font-bold">Eres tú: no puedes votarte</span>
                                <span v-else-if="c.playerId === mine?.candidateId" class="block text-xs font-bold text-success">Tu voto</span>
                                <span class="mt-1.5 grid grid-cols-5 text-center">
                                    <span v-for="[label, name, value] in ([['PJ', 'partidos', c.games], ['G', 'goles', c.goals], ['A', 'asistencias', c.assists], ['MVP', 'veces MVP', c.motm], ['Media', 'de media', decimal(c.rating)]] as const)" :key="label" class="leading-tight">
                                        <span class="block font-black tabular-nums">{{ value }}</span>
                                        <span class="block text-xs text-base-content/75"><span aria-hidden="true">{{ label }}</span><span class="sr-only">{{ name }}</span></span>
                                    </span>
                                </span>
                            </span>
                        </label>
                    </li>
                </ul>
            </fieldset>
        </section>

        <!-- ═══ EL VIGENTE Y LA PRÓXIMA ═══ -->
        <template v-if="award">
            <p v-if="nobody" class="rounded-box bg-base-200 p-5">Nadie jugó {{ MONTH_VOTE.minGames }} partidos el mes pasado: esta vez no hay votación.</p>
            <p v-if="award.counting" role="status" class="rounded-box bg-base-200 p-5 font-semibold">Contando los votos de {{ monthWord(award.counting) }}: en unos minutos se sabrá.</p>
            <section v-if="award.current" aria-labelledby="vigente">
                <h2 id="vigente" class="text-xl font-black mb-3">{{ voting ? "Hasta que acabe la votación" : "Ahora mismo" }}</h2>
                <MonthWinnerCard :winner="award.current" :href="playerHref(award.current)" />
            </section>
            <section v-if="!voting" class="rounded-box bg-base-200 shadow-md p-4 sm:p-6">
                <h2 class="text-xl font-black">Próxima votación</h2>
                <p class="mt-1 text-base-content/85">El {{ monthAwardName(award.next.period) }} se vota del 1 al {{ MONTH_VOTE.lastDay }} de {{ nextMonth }}.</p>
                <ul class="mt-3 space-y-1 text-sm text-base-content/75 list-disc pl-5">
                    <li>Candidatos: quienes jueguen al menos {{ MONTH_VOTE.minGames }} partidos en el mes, sumando los clubes.</li>
                    <li>Vota quien tenga su jugador vinculado: un voto por cuenta, y no a uno mismo.</li>
                    <li>Si hay empate, gana quien haya sido más veces MVP ese mes; si siguen igual, quien tenga mejor media.</li>
                </ul>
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

        <!-- Votar: fija abajo mientras haya alguien elegido que no sea ya tu voto -->
        <div v-if="choice && choice.playerId !== mine?.candidateId && !unlinked && !isPending" class="fixed inset-x-0 bottom-(--nav-h) z-30 p-3 pointer-events-none">
            <div class="pointer-events-auto mx-auto max-w-md rounded-2xl bg-base-100 ring-1 ring-base-content/15 shadow-2xl p-2">
                <button v-if="isLoggedIn" type="button" class="btn btn-primary btn-block" :disabled="saving" @click="vote">
                    <span v-if="saving" class="loading loading-spinner loading-xs"></span><span class="truncate">{{ mine?.candidateId ? "Cambiar mi voto a" : "Votar a" }} {{ choice.playerName }}</span>
                </button>
                <a v-else href="/login?redirect=%2Fvotar" class="btn btn-primary btn-block">Entrar para votar</a>
            </div>
        </div>
        <Toaster />
    </div>
</template>

<style scoped>
.ballot { background: radial-gradient(90% 140% at 0% 0%, color-mix(in oklab, #2f74ff 45%, transparent), transparent 65%), #0a0f1d; }
.candidate { display: flex; align-items: center; gap: 0.75rem; height: 100%; padding: 0.75rem; border-radius: var(--radius-box); background: var(--color-base-200); }
.candidate:has(input:checked) { box-shadow: inset 0 0 0 2px var(--color-primary); }
.candidate:has(input:focus-visible) { outline: 3px solid var(--color-base-content); outline-offset: 2px; }
</style>
