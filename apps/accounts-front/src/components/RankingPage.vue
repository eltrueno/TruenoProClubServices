<script setup lang="ts">
/**
 * /ranking: los CasePuntos de los jugadores de todos los clubes, de siempre o de este mes (`?ver=mes`), con el
 * nivel de cada uno. Pública; con sesión, tu puesto arriba y tu fila marcada. Debajo, cómo van los niveles.
 */
import { computed, onMounted, ref, watch } from "vue"
import { LEVELS, casePoints, clubShortName, formatPoints, levelArtUrl, lookOf } from "@trueno-proclub-services/shared"
import { useAccount } from "@/composables/useAccount"
import { useRanking } from "@/composables/useRanking"
import { CLUBS } from "@/config/site"
import { clubApi } from "@/lib/api"
import LevelAvatar from "@trueno-proclub-services/ui/levels/LevelAvatar.vue"
import LevelBadge from "@trueno-proclub-services/ui/levels/LevelBadge.vue"
import CasePointsIcon from "@trueno-proclub-services/ui/levels/CasePointsIcon.vue"
import PodiumSteps from "@trueno-proclub-services/ui/levels/PodiumSteps.vue"
import VoteNotice from "./VoteNotice.vue"

const PAGE = 50
const VIEWS = [{ value: "total", label: "Total" }, { value: "month", label: "Este mes" }] as const
type View = (typeof VIEWS)[number]["value"]

const { load, loading, byTotal, byMonth, month, missing } = useRanking()
const view = ref<View>(new URLSearchParams(location.search).get("ver") === "mes" ? "month" : "total")
const search = ref("")
const limit = ref(PAGE)
onMounted(load)
watch(view, (v) => {
    limit.value = PAGE
    history.replaceState(history.state, "", v === "month" ? "?ver=mes" : location.pathname)
})
watch(search, () => { limit.value = PAGE })

const normalize = (t: string) => t.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "")
const ranked = computed(() => (view.value === "total" ? byTotal.value : byMonth.value)
    .map((p) => ({ ...p, value: p[view.value], href: `${p.clubs[0]!.webUrl}/jugador?id=${encodeURIComponent(p.playerId)}` })))
const query = computed(() => normalize(search.value.trim()))
/** Buscando, la lista entera; si no, del cuarto en adelante (los tres primeros van en el podio) */
const showPodium = computed(() => !query.value && ranked.value.length >= 3)
const rows = computed(() => (query.value ? ranked.value.filter((p) => normalize(p.playerName).includes(query.value)) : showPodium.value ? ranked.value.slice(3) : ranked.value))
const monthName = computed(() => {
    const [y, m] = month.value.split("-").map(Number)
    return y && m ? new Date(y, m - 1, 1).toLocaleDateString("es-ES", { month: "long" }) : "este mes"
})

// ── Tu puesto ──
const { isLoggedIn } = useAccount()
const myId = ref<string | null>(null)
watch(isLoggedIn, async (logged) => {
    if (!logged || myId.value) return
    // El vínculo es común: vale lo que diga el primer api que responda
    myId.value = await Promise.any(CLUBS.map((c) => clubApi(c).myPlayerId())).catch(() => null)
}, { immediate: true })
const me = computed(() => ranked.value.find((p) => p.playerId === myId.value) ?? null)

const levels = LEVELS.filter((l) => !l.secret)
</script>

<template>
    <div class="max-w-3xl mx-auto space-y-6">
        <header>
            <h1 class="text-3xl sm:text-4xl font-black tracking-tight">Ranking</h1>
            <p class="text-base-content/75 mt-1">Los CasePuntos se ganan con los logros, en cualquiera de los clubes.</p>
            <p class="text-sm text-base-content/75 mt-1">¿Buscas al Pichichi? Mira el ranking de
                <template v-for="(c, i) in CLUBS" :key="c.id">{{ i ? " o " : "" }}<a :href="`${c.webUrl}/ranking`" class="link font-semibold">{{ clubShortName(c.name) }}</a></template>. Y también hay <a href="/votar" class="link font-semibold">jugador del mes</a>, por votación.</p>
        </header>
        <VoteNotice />

        <div class="flex flex-wrap items-center gap-3">
            <div role="group" aria-label="Qué CasePuntos cuentan" class="inline-flex rounded-full bg-base-200 p-1 ring-1 ring-base-content/10">
                <button v-for="v in VIEWS" :key="v.value" type="button" :aria-pressed="view === v.value" @click="view = v.value"
                    class="min-h-9 rounded-full px-4 text-sm font-bold cursor-pointer transition-colors" :class="view === v.value ? 'bg-primary text-primary-content' : 'hover:bg-base-content/5'">{{ v.label }}</button>
            </div>
            <label class="input rounded-full flex-1 min-w-48">
                <svg class="size-4 opacity-60" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" d="m21 21-4.3-4.3M10.5 18a7.5 7.5 0 1 1 0-15 7.5 7.5 0 0 1 0 15Z" /></svg>
                <input v-model="search" type="search" placeholder="Buscar jugador" aria-label="Buscar jugador" />
            </label>
        </div>
        <p v-if="view === 'month'" class="text-sm text-base-content/75">
            Lo ganado en {{ monthName }} con logros de club. Los de cuenta no cuentan aquí, porque llegan todos de golpe al vincularla.
        </p>

        <div v-if="loading" class="space-y-3" aria-busy="true">
            <div class="skeleton h-72 rounded-box"></div>
            <div v-for="i in 5" :key="i" class="skeleton h-16 rounded-box"></div>
        </div>
        <p v-else-if="missing.length === CLUBS.length" role="alert" class="alert alert-error alert-soft">El ranking no está disponible ahora mismo. Inténtalo en un rato.</p>

        <template v-else>
            <p v-if="missing.length" role="status" class="alert alert-warning alert-soft text-sm">{{ missing.map((c) => c.name).join(" y ") }} no responde: faltan sus jugadores.</p>

            <a v-if="me && !query" :href="me.href" class="flex items-center gap-3 sm:gap-4 rounded-box bg-base-200 ring-2 ring-primary p-3 sm:p-4 hover:bg-base-300/60 transition-colors">
                <LevelAvatar :src="me.imageUrl" :look="lookOf(me.total, me.style)" class="size-16" />
                <span class="min-w-0 flex-1">
                    <span class="block font-black text-lg leading-tight">Vas {{ me.rank }}.º</span>
                    <span class="block text-sm text-base-content/75">{{ me.next ? `A ${casePoints(me.next.left)} del ${me.next.rank}.º` : "Nadie tiene más que tú" }}</span>
                </span>
                <span class="text-2xl font-black tabular-nums whitespace-nowrap">{{ formatPoints(me.value) }} <CasePointsIcon class="text-[0.7em]" /></span>
            </a>

            <PodiumSteps v-if="showPodium" :players="ranked" />

            <p v-if="!ranked.length" class="rounded-box bg-base-200 p-6 text-center text-base-content/75">Todavía nadie ha conseguido un logro en {{ monthName }}.</p>
            <p v-else-if="!rows.length && query" class="rounded-box bg-base-200 p-6 text-center text-base-content/75">Ningún jugador con CasePuntos se llama así.</p>

            <ol v-if="rows.length" class="rounded-box bg-base-200 shadow-md divide-y divide-base-content/8 overflow-hidden">
                <li v-for="p in rows.slice(0, limit)" :key="p.playerId">
                    <a :href="p.href" class="flex items-center gap-2.5 sm:gap-4 px-3 sm:px-4 py-2 hover:bg-base-content/5 transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
                        :class="p.playerId === myId && 'bg-primary/10'">
                        <span class="w-8 shrink-0 text-right font-black tabular-nums text-base-content/70">{{ p.rank }}</span>
                        <LevelAvatar :src="p.imageUrl" :look="lookOf(p.total, p.style)" class="size-14" />
                        <span class="min-w-0 flex-1">
                            <span class="block font-bold truncate">{{ p.playerName }}<span v-if="p.playerId === myId" class="badge badge-xs badge-primary font-bold ml-1.5">Tú</span></span>
                            <span class="flex items-center gap-1.5 min-w-0 text-xs text-base-content/75">
                                <LevelBadge :points="p.total" label />
                                <span v-if="lookOf(p.total, p.style).title" class="truncate">· {{ lookOf(p.total, p.style).title!.name }}</span>
                            </span>
                        </span>
                        <span class="hidden sm:flex gap-1.5">
                            <img v-for="c in p.clubs" :key="c.id" :src="c.logo" :alt="c.name" :title="c.name" width="22" height="22" class="size-5.5 object-contain" />
                        </span>
                        <span class="shrink-0 text-lg font-black tabular-nums whitespace-nowrap">{{ formatPoints(p.value) }} <CasePointsIcon class="text-[0.75em] text-base-content/70" /></span>
                    </a>
                </li>
            </ol>
            <button v-if="rows.length > limit" type="button" class="btn btn-block" @click="limit += PAGE">Ver más (quedan {{ rows.length - limit }})</button>
        </template>

        <section id="niveles" class="rounded-box bg-base-200 shadow-md p-4 sm:p-6 scroll-mt-20" aria-labelledby="niveles-titulo">
            <h2 id="niveles-titulo" class="text-xl font-black">Niveles</h2>
            <p class="text-sm text-base-content/75 mt-1">El nivel sale de tus CasePuntos de siempre y trae su marco, que se ve en tu carta. No se gastan ni se pierden.</p>
            <ul class="grid grid-cols-2 sm:grid-cols-5 gap-4 mt-5">
                <li v-for="l in levels" :key="l.key" class="text-center">
                    <span class="level-card relative block aspect-[3/4] rounded-2xl overflow-hidden max-w-36 mx-auto">
                        <img :src="levelArtUrl('badge', l.key)" alt="" class="absolute inset-0 m-auto size-2/5" />
                        <img :src="levelArtUrl('frame', l.key)" alt="" class="absolute inset-0 size-full" />
                    </span>
                    <span class="block font-black mt-2">{{ l.name }}</span>
                    <span class="block text-xs text-base-content/75">{{ l.min ? `Desde ${casePoints(l.min)}` : "Para empezar" }}</span>
                </li>
            </ul>
        </section>
    </div>
</template>

<style scoped>
.level-card { background: linear-gradient(180deg, color-mix(in oklab, var(--color-primary) 35%, #15191e), #15191e); }
</style>
