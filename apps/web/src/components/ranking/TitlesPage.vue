<script setup lang="ts">
/**
 * /ranking: los títulos en juego del club, del mes o de la temporada (`?ver=temporada`, `?ver=2026-11`), todos o
 * uno solo (`&titulo=pichichi`), y debajo el jugador del mes (`&titulo=jugador-del-mes`, que se vota) y el palmarés: quién ganó cada mes ya acabado. Los calcula el worker (ver shared/titles.ts).
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue"
import { ACHIEVEMENT_CATEGORY_ICONS, ACHIEVEMENT_ICONS, MONTH_AWARD, SEASON, TITLE_MIN_GAMES, TITLE_RACES, isMonth, monthAwardPath, periodName, raceBySlug, racesIn, raceValue, titleRace, titleRankingPath, type TitleHolder, type TitleRaceKey } from "@trueno-proclub-services/shared"
import EmptyState from "@/components/ui/EmptyState.vue"
import LevelAvatar from "@/components/levels/LevelAvatar.vue"
import ShareButton from "@/components/ui/ShareButton.vue"
import { CLUB } from "@/config/club"
import MonthAwardSection from "./MonthAwardSection.vue"
import TitleRaceCard from "./TitleRaceCard.vue"
import VoteBanner from "./VoteBanner.vue"
import { useAuth } from "@/composables/useAuth"
import { useMembers } from "@/composables/useMembers"
import { useMonthAward } from "@/composables/useMonthAward"
import { useRanking } from "@/composables/useRanking"
import { useTitles } from "@/composables/useTitles"
import { editProfileUrl, rankingUrl } from "@/lib/accounts"
import { navTop } from "@/lib/navOffset"
import { RACE_ICONS, RACE_SHORT } from "@/lib/raceIcons"
import { getQueryParam, monthWinnerUrl, routes, setQueryParams, shareUrls } from "@/lib/query"

const { data, loaded, hasError, load, past } = useTitles()
const { memberFor, imageFor, load: loadMembers } = useMembers()
const { lookOf, load: loadRanking } = useRanking()
const { isLoggedIn, myPlayerId, loadMyMember } = useAuth()
const { data: award, load: loadAward } = useMonthAward()
onMounted(() => { void load(); void loadMembers(); void loadRanking(); void loadAward() })
watch(isLoggedIn, (logged) => { if (logged) void loadMyMember() }, { immediate: true })

/** `month`, `season` o un mes acabado (YYYY-MM) */
const asked = getQueryParam("ver")
/** Un enlace al jugador del mes: `ver` es el suyo, no el de los títulos, y hay que bajar hasta él */
let toAward = getQueryParam("titulo") === MONTH_AWARD.slug
const seasonOnly = (key: TitleRaceKey | "all" | undefined) => !!key && key !== "all" && !!titleRace(key).seasonOnly
const view = ref(asked === "temporada" || seasonOnly(raceBySlug(getQueryParam("titulo"))?.key) ? "season" : isMonth(asked) && !toAward ? asked : "month")
/** Un título solo, o todos */
const race = ref<TitleRaceKey | "all">(raceBySlug(getQueryParam("titulo"))?.key ?? "all")
// Los que son solo de la temporada: elegirlos lleva a ella, y al ir a un mes se vuelve a todos
watch(race, (r) => { if (seasonOnly(r)) view.value = "season" }, { flush: "sync" })
watch(view, (v) => { if (v !== "season" && seasonOnly(race.value)) race.value = "all" }, { flush: "sync" })
watch([view, race], ([v, r]) => setQueryParams({ ver: v === "month" ? null : v === "season" ? "temporada" : v, titulo: r === "all" ? null : titleRace(r).slug }))
const races = computed(() => racesIn(view.value === "season" ? SEASON.key : view.value).filter((r) => race.value === "all" || r.key === race.value))
/** De dos en dos: si son impares, el MVP ocupa la fila entera */
const odd = computed(() => race.value === "all" && races.value.length % 2 === 1)
const RACE_OPTIONS: { value: TitleRaceKey | "all"; label: string; title: string }[] = [{ value: "all", label: "Todos", title: "Todos los títulos" },
    ...TITLE_RACES.map((r) => ({ value: r.key, label: RACE_SHORT[r.key] ?? r.name, title: `${r.name}: ${r.what.toLowerCase()}${seasonOnly(r.key) ? " (solo de la temporada)" : ""}` }))]

/** El jugador del mes que se ha pedido ver; null: el vigente */
const awardMonth = ref(toAward && isMonth(asked) ? asked : null)
const awardOf = (period: string) => award.value?.winners.find((w) => w.period === period)
const showAward = () => nextTick(() => document.getElementById(MONTH_AWARD.slug)?.scrollIntoView({ block: "start" }))
function openAward(period: string) {
    awardMonth.value = period
    setQueryParams({ ver: period, titulo: MONTH_AWARD.slug })
    void showAward()
}

const months = computed(() => data.value.winners.map((w) => w.period))
// Hasta que no están pintados los títulos de encima no se sabe a qué altura queda
watch([loaded, award], ([ok, a]) => { if (toAward && ok && a) { toAward = false; void showAward() } }, { immediate: true })
// Un enlace con un mes que no se jugó (o que es el de ahora)
watch(loaded, (ok) => { if (ok && isMonth(view.value) && !months.value.includes(view.value)) view.value = "month" }, { immediate: true })
const old = computed(() => (isMonth(view.value) ? past(view.value) : null))
watch(old, (r) => { void r?.load() }, { immediate: true })
const current = computed(() => (view.value === "season" ? data.value.season : old.value ? old.value.data.value : data.value.month))
const failed = computed(() => hasError.value || !!old.value?.hasError.value)
const retry = () => { void load(true); void old.value?.load(true) }

const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
/** «Nov 2026» */
const shortMonth = (period: string) => `${capital(periodName(period)).slice(0, 3)} ${period.slice(0, 4)}`
const OPTIONS = [{ value: "month", label: "Este mes", svg: ACHIEVEMENT_CATEGORY_ICONS.curiosities.solid }, { value: "season", label: "Temporada", svg: ACHIEVEMENT_ICONS.crown.solid }]
const heading = computed(() => (current.value ? (current.value.period === SEASON.key ? `Temporada ${SEASON.name}` : capital(periodName(current.value.period))) : ""))
const nameOf = (h: TitleHolder) => memberFor(h.playerId)?.playerName ?? h.playerName
function open(period: string, only: TitleRaceKey | "all" = "all") {
    view.value = isMonth(period) && !months.value.includes(period) ? "month" : period === SEASON.key ? "season" : period
    race.value = only
    toTitles()
}

/** Barra de filtros pegada (fondo translúcido y sombra) */
const sentinel = ref<HTMLElement | null>(null)
const stuck = ref(false)
const updateStuck = () => { stuck.value = !!sentinel.value && sentinel.value.getBoundingClientRect().top < navTop() + 1 }
onMounted(() => {
    addEventListener("scroll", updateStuck, { passive: true })
    addEventListener("resize", updateStuck, { passive: true })
    updateStuck()
})
onBeforeUnmount(() => { removeEventListener("scroll", updateStuck); removeEventListener("resize", updateStuck) })
function toTitles() { document.getElementById("titulos")?.scrollIntoView({ block: "start" }) }
// Al elegir otra cosa con la barra pegada, a su principio: si no, te quedas a mitad de una lista distinta
watch([view, race], () => { if (stuck.value) toTitles() }, { flush: "post" })

/** El título elegido, a la vista en su fila (en el móvil se desliza) */
const raceRow = ref<HTMLElement | null>(null)
const showRace = () => {
    const row = raceRow.value, on = row?.querySelector<HTMLElement>("[aria-pressed=true]")
    if (row && on) row.scrollTo({ left: row.scrollLeft + on.getBoundingClientRect().left - row.getBoundingClientRect().left - (row.clientWidth - on.offsetWidth) / 2 })
}
onMounted(showRace)
watch(race, showRace, { flush: "post" })
</script>

<template>
    <div class="flex flex-col gap-10 lg:gap-14">
        <VoteBanner class="-mb-4 lg:-mb-8" />
        <!-- Un bloque con su barra de filtros, como el de plantilla; en el móvil, hasta los bordes para no perder ancho -->
        <div id="titulos" class="scroll-mt-[var(--nav-h,4rem)] flex flex-col gap-5 rounded-3xl bg-(--block-bg) max-sm:-mx-2 px-2 sm:px-3 lg:px-5 pb-4 lg:pb-6
            [--block-bg:color-mix(in_oklab,var(--color-base-200)_50%,var(--color-base-100))]
            dark:[--block-bg:color-mix(in_oklab,var(--color-base-200)_50%,var(--color-base-300))]
            [--toolbar-bg:color-mix(in_oklab,var(--color-base-200)_94%,var(--color-base-content))] dark:[--toolbar-bg:color-mix(in_oklab,var(--color-base-200)_92%,var(--color-base-content))]">
            <!-- Marcador justo encima de la barra: cuando pasa bajo el menú, la barra está pegada -->
            <div ref="sentinel" aria-hidden="true" class="h-0 -mb-5"></div>
            <div class="sticky top-(--nav-top) z-30 -mx-2 sm:-mx-3 lg:-mx-5 px-2 sm:px-3 lg:px-5 py-2.5 flex flex-col xl:flex-row xl:items-center gap-2 xl:gap-4 transition-[top,border-radius,background-color,box-shadow] duration-300"
                :class="stuck
                    ? 'rounded-b-2xl bg-[color-mix(in_oklab,var(--toolbar-bg)_var(--bar-alpha,88%),transparent)] backdrop-blur-md shadow-lg shadow-black/25'
                    : 'rounded-t-3xl bg-(--toolbar-bg)'">
                <div role="group" aria-label="Qué periodo ver" class="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-base-100 w-full sm:w-96 xl:w-84 shrink-0">
                    <button v-for="o in OPTIONS" :key="o.value" type="button" :aria-pressed="view === o.value" class="tile" @click="view = o.value">
                        <svg class="size-4 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" v-html="o.svg"></svg>{{ o.label }}
                    </button>
                    <!-- El desplegable del navegador, invisible encima del botón -->
                    <label v-if="months.length" class="tile relative" :class="isMonth(view) && 'on'">
                        <svg class="size-4 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" v-html="ACHIEVEMENT_ICONS.clock.solid"></svg>
                        <span aria-hidden="true">{{ isMonth(view) ? shortMonth(view) : "Otro mes" }}</span>
                        <svg class="size-2.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 9l7 7 7-7" /></svg>
                        <select class="absolute inset-0 size-full opacity-0 cursor-pointer" aria-label="Meses anteriores" :value="isMonth(view) ? view : ''" @change="view = ($event.target as HTMLSelectElement).value || 'month'">
                            <option class="bg-base-200 text-base-content" value="">Este mes</option>
                            <option v-for="m in months" :key="m" class="bg-base-200 text-base-content" :value="m">{{ capital(periodName(m)) }}</option>
                        </select>
                    </label>
                </div>
                <!-- En el móvil se desliza; con sitio, todos a la vista con el icono encima -->
                <div ref="raceRow" role="group" aria-label="Qué título ver" class="races flex gap-1 max-md:-mx-2 max-md:px-2 max-md:overflow-x-auto md:grid md:grid-cols-9 flex-1 min-w-0">
                    <button v-for="o in RACE_OPTIONS" :key="o.value" type="button" :aria-pressed="race === o.value" :title="o.title" class="tile tall" @click="race = o.value">
                        <svg class="size-4 md:size-5 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" v-html="RACE_ICONS[o.value]"></svg>{{ o.label }}
                    </button>
                </div>
            </div>

            <EmptyState v-if="failed" icon="trophy" title="No se ha podido cargar el ranking" text="Inténtalo en un rato.">
                <button type="button" class="btn btn-primary rounded-xl" @click="retry">Reintentar</button>
            </EmptyState>
            <template v-else>
                <div class="min-h-12 flex items-start justify-between gap-3">
                    <div>
                    <h2 class="text-2xl font-black tracking-tight">{{ heading || " " }}</h2>
                    <p v-if="current" class="text-sm text-base-content/75">{{ current.games }} {{ current.games === 1 ? "partido" : "partidos" }} del club, oficiales y amistosos. El empate se lo queda quien ya lo tenía.</p>
                    </div>
                    <ShareButton v-if="loaded && current && race === 'all'" :url="shareUrls.ranking(current.period)" :title="`Ranking de ${CLUB.name}`" />
                </div>
                <div class="grid gap-4 lg:gap-6" :class="race === 'all' && 'lg:grid-cols-2'">
                    <template v-if="!loaded || !current">
                        <div v-for="r in races" :key="r.key" class="skeleton h-[26rem] rounded-box"></div>
                    </template>
                    <template v-else>
                        <TitleRaceCard v-for="r in races" :key="`${current.period}-${r.key}`" :race="r.key" :period="current.period" :standing="current.races[r.key] ?? { holder: null, table: [] }" :my-id="myPlayerId" :full="race !== 'all'" :wide="odd && r.key === 'motm'" :class="odd && r.key === 'motm' && 'lg:col-span-2'" @open="(key) => open(current!.period, key)" />
                    </template>
                </div>
            </template>
        </div>

        <MonthAwardSection v-if="award" :award="award" :period="awardMonth" />

        <section v-if="loaded && data.winners.length" aria-labelledby="palmares">
            <h2 id="palmares" class="text-2xl lg:text-3xl font-black tracking-tight">Palmarés</h2>
            <p class="text-sm text-base-content/75 mt-1">Quien acaba el mes con un título se lo queda para siempre, con el nombre de ese mes.</p>
            <ol class="mt-4 flex flex-col gap-3">
                <li v-for="w in data.winners" :key="w.period" class="rounded-box bg-base-200 shadow-md p-3 sm:p-4">
                    <h3 class="font-black text-lg"><a :href="titleRankingPath(w.period)" class="hover:text-primary" :title="`Ver el ranking de ${periodName(w.period)}`" @click.exact.prevent="open(w.period)">{{ capital(periodName(w.period)) }}</a></h3>
                    <ul class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-3 gap-y-3 mt-2 max-sm:text-sm">
                        <li v-for="a in [awardOf(w.period)].filter((x) => !!x)" :key="a.period" class="min-w-0 flex items-center gap-2.5">
                            <a :href="monthWinnerUrl(a)" class="rounded-full" tabindex="-1" aria-hidden="true"><LevelAvatar :src="a.imageUrl" :look="a.look" class="size-11 sm:size-13" /></a>
                            <span class="min-w-0">
                                <a :href="monthAwardPath(a.period)" class="block text-xs font-bold text-primary hover:underline" @click.exact.prevent="openAward(a.period)">{{ MONTH_AWARD.name }}</a>
                                <a :href="monthWinnerUrl(a)" class="block font-bold truncate leading-tight hover:underline">{{ a.playerName }}</a>
                                <span class="block text-xs text-base-content/75">{{ a.votes }} {{ a.votes === 1 ? "voto" : "votos" }}</span>
                            </span>
                        </li>
                        <li v-for="r in racesIn(w.period)" :key="r.key" class="min-w-0">
                            <div v-if="w.holders[r.key]" class="flex items-center gap-2.5">
                                <a :href="routes.player(w.holders[r.key]!.playerId)" class="rounded-full" tabindex="-1" aria-hidden="true"><LevelAvatar :src="imageFor(w.holders[r.key]!.playerId)" :look="lookOf(w.holders[r.key]!.playerId)" class="size-11 sm:size-13" /></a>
                                <span class="min-w-0">
                                    <a :href="titleRankingPath(w.period, r.key)" class="block text-xs font-bold text-primary hover:underline" :title="`Ver el podio de ${r.name}, ${periodName(w.period)}`" @click.exact.prevent="open(w.period, r.key)">{{ r.name }}</a>
                                    <a :href="routes.player(w.holders[r.key]!.playerId)" class="block font-bold truncate leading-tight hover:underline">{{ nameOf(w.holders[r.key]!) }}</a>
                                    <span class="block text-xs text-base-content/75">{{ raceValue(r.key, w.holders[r.key]!.value) }}</span>
                                </span>
                            </div>
                            <p v-else class="flex items-center gap-2.5 min-h-11 sm:min-h-13 text-sm text-base-content/75"><span class="grid place-items-center size-11 sm:size-13 shrink-0" aria-hidden="true">–</span><span><span class="block text-xs font-bold">{{ r.name }}</span>Sin dueño</span></p>
                        </li>
                    </ul>
                </li>
            </ol>
        </section>

        <section class="rounded-box bg-base-200 shadow-md p-4 sm:p-6" aria-labelledby="como-va">
            <h2 id="como-va" class="text-xl font-black">Cómo va esto</h2>
            <ul class="list-disc pl-5 mt-2 space-y-1.5 text-sm text-base-content/85">
                <li>Cada título es de uno solo: lo lleva quien va primero y lo pierde si alguien le pasa.</li>
                <li>Hay que haber jugado {{ TITLE_MIN_GAMES.month }} partidos en el mes o {{ TITLE_MIN_GAMES.season }} en la temporada.</li>
                <li>Cerebro, Mariscal, Muro y Zamora solo cuentan los partidos jugados de medio, de defensa o de portero. En la temporada bastan {{ TITLE_MIN_GAMES.seasonPosition }} en esa posición.</li>
                <li>«El más buscado» es solo de la temporada, y quien lo lleva puede ponerse el fondo «Se busca».</li>
                <li>Si tienes tu jugador vinculado, te lo puedes poner bajo el nombre en <a :href="editProfileUrl()" class="link font-semibold">Editar perfil</a>.</li>
            </ul>
            <a :href="rankingUrl()" class="btn btn-sm btn-primary rounded-xl mt-4">Ver el ranking de CasePuntos</a>
        </section>
    </div>
</template>

<style scoped>
.tile { display: flex; align-items: center; justify-content: center; gap: 0.3125rem; min-width: 0; min-height: 2.25rem; padding-inline: 0.25rem; border-radius: 0.75rem; font-size: 0.75rem; font-weight: 700; line-height: 1.1; white-space: nowrap; cursor: pointer; transition: background-color 0.15s; }
.tile:hover { background: color-mix(in oklab, var(--color-base-content) 12%, transparent); }
.tile[aria-pressed="true"], .tile.on { background: var(--color-primary); color: var(--color-primary-content); }
.tile:focus-visible, .tile:has(:focus-visible) { outline: 2px solid var(--color-base-content); outline-offset: -2px; }
.races { scrollbar-width: none; overscroll-behavior-x: contain; }
.tall:not([aria-pressed="true"], :hover) { background: color-mix(in oklab, var(--color-base-100) 60%, transparent); }
@media (width < 48rem) { .tall { flex-shrink: 0; min-height: 2.5rem; padding-inline: 0.75rem; } }
/* Con sitio, el icono encima del nombre */
@media (width >= 48rem) { .tall { flex-direction: column; min-height: 3rem; font-size: 0.6875rem; } }
</style>
