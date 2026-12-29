<script setup lang="ts">
/**
 * /votar: el jugador del mes, de todos los clubes. Del 1 al 5 se vota el del mes anterior; el resto, quién lo es ahora,
 * cuándo es la próxima y quién lo ha sido. Los candidatos los ve cualquiera; para votar hace falta sesión y jugador.
 *
 * El voto es secreto y no se enseña cómo va: salen por orden alfabético (o por lo que se elija), nunca por votos.
 */
import { computed, onMounted, ref, shallowRef, watch } from "vue"
import { MONTH_AWARD, MONTH_VOTE, backgroundUrl, decimal, lastVoteDay, monthAwardName, monthWord, sameClub, votingPeriod, type IMonthAward, type IMonthCandidate, type IMyMonthVote } from "@trueno-proclub-services/shared"
import { useAccount } from "@/composables/useAccount"
import { BRAND_CLUBS } from "@/config/site"
import { ApiError } from "@/lib/api"
import { getMonthAward, getMyVote, sendVote } from "@/lib/monthAward"
import { markFirstStep } from "@/lib/firstStepsApi"
import { PLAYER_PLACEHOLDER, onPlayerImageError } from "@trueno-proclub-services/ui/lib/playerImage"
import { toast } from "@/lib/toast"
import VoteRules from "./account/VoteRules.vue"
import LevelAvatar from "@trueno-proclub-services/ui/levels/LevelAvatar.vue"
import MonthAwardTeaser from "@trueno-proclub-services/ui/levels/MonthAwardTeaser.vue"
import MonthWinnerCard from "@trueno-proclub-services/ui/levels/MonthWinnerCard.vue"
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

async function load() {
    failed.value = false
    try { award.value = await getMonthAward() } catch { failed.value = true }
}
onMounted(load)

/** El elegido, sin mandar */
const picked = ref<string | null>(null)
watch(isLoggedIn, async (logged) => {
    if (!logged) return
    mine.value = await getMyVote().catch(() => null)
    picked.value ??= mine.value?.candidateId ?? null
}, { immediate: true })

// Pasarse es uno de los primeros pasos de la cuenta; mientras se vota, lo apunta el voto
watch([award, isLoggedIn], ([a, logged]) => { if (a && logged && !votingPeriod()) void markFirstStep("month").catch(() => { /* sin jugador, no hay pasos */ }) }, { immediate: true })

// ── Orden ──
const SORTS = [
    { key: "name", label: "Nombre" }, { key: "games", label: "Partidos" }, { key: "goals", label: "Goles" }, { key: "assists", label: "Asistencias" }, { key: "rating", label: "Nota" }, { key: "motm", label: "MVP" },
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
            <div class="skeleton h-96 sm:h-88 rounded-box"></div>
            <div class="grid sm:grid-cols-3 gap-3"><div v-for="i in 3" :key="i" class="skeleton h-48 rounded-box"></div></div>
        </div>

        <!-- ═══ SE PUEDE VOTAR ═══ -->
        <section v-else-if="voting" aria-labelledby="votacion" class="space-y-4">
            <h2 id="votacion" class="sr-only">{{ monthAwardName(voting.period) }}</h2>
            <MonthAwardTeaser :award="award" :pick="choice" :voted="!!choice && choice.playerId === mine?.candidateId" :voters="voters" :steps="false">
                <p class="text-sm sm:text-base text-white/85 text-balance"><template v-if="choice && choice.playerId === mine?.candidateId">Este es tu voto. Lo puedes cambiar hasta el {{ lastVoteDay(voting.period) }}.</template><template v-else>Se vota hasta el {{ lastVoteDay(voting.period) }}, incluido.</template></p>
            </MonthAwardTeaser>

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
                <ul class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
                    <li v-for="c in candidates" :key="c.playerId" class="candidate-slot">
                        <label class="candidate" :class="isMe(c) ? 'cursor-not-allowed' : 'cursor-pointer'">
                            <input v-model="picked" type="radio" name="candidate" class="sr-only" :value="c.playerId" :disabled="isMe(c) || unlinked" />
                            <span class="photo" :class="isMe(c) && 'grayscale opacity-60'">
                                <img v-if="c.look.background" :src="backgroundUrl(c.look.background)" alt="" class="absolute inset-0 size-full object-cover object-top" />
                                <img :src="c.imageUrl || PLAYER_PLACEHOLDER" alt="" loading="lazy" decoding="async" class="photo-shadow absolute inset-x-0 bottom-0 h-[90%] w-full object-cover object-top" @error="onPlayerImageError" />
                                <span class="shade" aria-hidden="true"></span>
                                <span class="absolute top-2 left-2 flex gap-1"><img v-for="b in crests(c)" :key="b.id" :src="b.logo" :alt="b.name" :title="b.name" width="24" height="24" class="size-6 object-contain" /></span>
                                <span class="absolute inset-x-2.5 bottom-2 text-white">
                                    <span v-if="isMe(c)" class="block text-xs font-bold">No puedes votarte</span>
                                    <span v-else-if="c.playerId === mine?.candidateId" class="block text-xs font-bold">Tu voto</span>
                                    <span class="block font-black truncate leading-tight sm:text-lg">{{ c.playerName }}</span>
                                </span>
                            </span>
                            <span class="check" aria-hidden="true"><svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg></span>
                            <span class="grid grid-cols-5 text-center px-1.5 py-2.5">
                                <span v-for="[key, label, name, value] in ([['games', 'PJ', 'partidos', c.games], ['goals', 'G', 'goles', c.goals], ['assists', 'A', 'asistencias', c.assists], ['motm', 'MVP', 'veces MVP', c.motm], ['rating', 'Nota', 'de media', decimal(c.rating)]] as const)" :key="key" class="leading-tight" :class="sort === key && 'text-primary'">
                                    <span class="block text-sm sm:text-base font-black tabular-nums">{{ value }}</span>
                                    <span class="block text-[0.6875rem] sm:text-xs opacity-75"><span aria-hidden="true">{{ label }}</span><span class="sr-only">{{ name }}</span></span>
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

        <!-- Votar: fija abajo mientras haya alguien elegido que no sea ya tu voto -->
        <div v-if="choice && choice.playerId !== mine?.candidateId && !unlinked && !isPending" class="fixed inset-x-0 bottom-(--nav-h) z-30 p-3 pointer-events-none">
            <div class="pointer-events-auto mx-auto max-w-md rounded-2xl bg-base-100 ring-1 ring-base-content/15 shadow-2xl p-2">
                <button v-if="isLoggedIn" type="button" class="btn btn-primary btn-block" :disabled="saving" @click="vote">
                    <span v-if="saving" class="loading loading-spinner loading-xs"></span><LevelAvatar v-else :src="choice.imageUrl" :look="choice.look" class="size-9 -my-1" /><span class="truncate">{{ mine?.candidateId ? "Cambiar mi voto a" : "Votar a" }} {{ choice.playerName }}</span>
                </button>
                <a v-else href="/login?redirect=%2Fvotar" class="btn btn-primary btn-block">Entrar para votar</a>
            </div>
        </div>
        <Toaster />
    </div>
</template>

<style scoped>
/* Con muchos candidatos, lo que no se ve no se pinta */
.candidate-slot { content-visibility: auto; contain-intrinsic-size: auto 17rem; }
.candidate { position: relative; display: flex; flex-direction: column; border-radius: var(--radius-box); overflow: hidden; background: var(--color-base-200); }
.photo { position: relative; display: block; aspect-ratio: 1; overflow: hidden; background: linear-gradient(180deg, var(--color-primary) 10%, #0b0c10 95%); }
.shade { position: absolute; inset: 45% 0 0; background: linear-gradient(transparent, rgb(0 0 0 / 0.85)); }
.check { position: absolute; top: 0.5rem; right: 0.5rem; display: grid; place-items: center; width: 2rem; height: 2rem; border-radius: 50%; background: rgb(0 0 0 / 0.45); color: transparent; box-shadow: inset 0 0 0 2px rgb(255 255 255 / 0.75); }
.candidate:has(input:disabled) .check { display: none; }
.candidate:has(input:checked) .check { background: var(--color-primary); color: var(--color-primary-content); }
/* Por encima de la foto y por dentro: content-visibility recorta lo que sale */
.candidate::after { content: ""; position: absolute; inset: 0; border-radius: inherit; pointer-events: none; }
.candidate:has(input:not(:disabled)):hover::after { box-shadow: inset 0 0 0 2px color-mix(in oklab, var(--color-base-content) 40%, transparent); }
.candidate:has(input:checked)::after { box-shadow: inset 0 0 0 4px var(--color-primary) !important; }
.candidate:has(input:focus-visible)::after { outline: 3px solid var(--color-base-content); outline-offset: -3px; }
</style>
