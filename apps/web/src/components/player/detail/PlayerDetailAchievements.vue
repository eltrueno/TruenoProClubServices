<template>
    <div class="flex flex-col gap-3 sm:gap-5 mt-1 text-left">
        <!-- ═══ RESUMEN ═══ -->
        <SectionCard title="Logros">
            <div class="grid grid-cols-[auto_1fr] lg:grid-cols-[minmax(0,1fr)_auto_auto] items-start lg:items-end gap-x-6 lg:gap-x-10 gap-y-4">
                <div class="col-span-2 lg:col-span-1">
                    <p class="text-base-content/75">
                        <span class="text-4xl font-black tabular-nums text-base-content">{{ clubUnlockedCount }}</span>
                        <template v-if="clubDefinitions.length"> de {{ clubDefinitions.length }}</template> en este club
                    </p>
                    <div v-if="clubDefinitions.length" class="h-2.5 rounded-full bg-base-content/10 overflow-hidden mt-2" aria-hidden="true">
                        <div class="club-bar h-full rounded-full bg-primary origin-left" :style="{ width: `${(clubUnlockedCount / clubDefinitions.length) * 100}%` }"></div>
                    </div>
                    <p v-if="latest" class="text-sm text-base-content/75 mt-2">
                        Último: <button type="button" class="link link-hover font-semibold text-base-content" @click="open(latest.id)">{{ latest.def.name }}</button>, el {{ longDate(latest.unlockedAt) }}
                    </p>
                </div>
                <p>
                    <span class="text-3xl font-black tabular-nums text-primary">{{ formatPoints(clubPoints) }}</span>
                    <span class="block text-sm text-base-content/75">CasePuntos en este club</span>
                </p>
                <p v-if="profile.account">
                    <span class="text-3xl font-black tabular-nums">{{ formatPoints(profile.account.points.total) }}</span>
                    <span class="block text-sm text-base-content/75">en total: {{ totalDetail }}</span>
                </p>
            </div>
            <LevelSummary v-if="standingRow" class="mt-5 pt-5 border-t border-base-content/10" :points="standingRow.total" :standing="standingRow.standing" :ranking-href="rankingUrl()" :you="isOwnProfile" />
        </SectionCard>

        <!-- ═══ TÍTULOS EN JUEGO ═══ -->
        <SectionCard v-if="titles.length" title="Títulos" hint="Los que lleva ahora y los meses que ha ganado.">
            <template #actions><a href="/ranking" class="btn btn-sm bg-base-300 rounded-xl">Ver el ranking</a></template>
            <ul class="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                <li v-for="t in titles" :key="t.key">
                    <a :href="hrefOf(t)" class="flex h-full items-center gap-3 rounded-xl px-3 py-2.5 ring-1 hover:bg-base-content/5" :class="t.live ? 'ring-primary bg-primary/10' : 'ring-base-content/10 bg-base-100/60'">
                        <svg class="size-7 shrink-0" :class="t.rarity === 'legendary' ? 'text-amber-500' : 'text-violet-500'" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.6 7.2a1 1 0 0 1 1.6-.75L8.6 9l2.55-4.25a1 1 0 0 1 1.7 0L15.4 9l3.4-2.55a1 1 0 0 1 1.6.95l-1.5 8.6a1 1 0 0 1-1 .85H6.1a1 1 0 0 1-1-.85L3.6 7.2ZM6 18.5h12v1.5a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-1.5Z" /></svg>
                        <span class="min-w-0"><span class="block font-bold leading-tight">{{ t.name }}</span><span class="block text-xs text-base-content/75">{{ valueOf(t) }}{{ t.live ? " · en juego" : "" }}</span></span>
                    </a>
                </li>
            </ul>
            <p v-if="isOwnProfile" class="text-sm text-base-content/75">Ponte uno bajo el nombre en <a :href="`${editProfileUrl()}#titulo`" class="link font-semibold">Editar perfil</a>.</p>
        </SectionCard>

        <div v-if="loadError" role="alert" class="alert alert-warning alert-soft text-sm">
            No se ha podido cargar la lista completa de logros; se enseñan solo los conseguidos.
        </div>

        <!-- ═══ LO MÁS CERCA Y LO MEJOR ═══ -->
        <div v-if="near.length || best.length" class="grid grid-cols-1 gap-3 sm:gap-5" :class="near.length && best.length ? 'lg:grid-cols-2' : ''">
            <SectionCard v-if="near.length" title="A punto de caer">
                <ul class="flex flex-col gap-2">
                    <li v-for="(item, n) in near" :key="item.id" class="flex"><AchievementTile class="tile-in" :style="{ '--i': n }" :item="item" :you="isOwnProfile" @open="open" /></li>
                </ul>
            </SectionCard>
            <SectionCard v-if="best.length" title="Los más difíciles que tiene">
                <ul class="flex flex-col gap-2">
                    <li v-for="(item, n) in best" :key="item.id" class="flex"><AchievementTile class="tile-in" :style="{ '--i': n }" :item="item" @open="open" /></li>
                </ul>
            </SectionCard>
        </div>

        <!-- ═══ TODOS ═══ -->
        <SectionCard title="Todos los logros">
            <template #actions>
                <div class="flex flex-wrap items-center gap-2.5">
                    <!-- Solo admins: desvela todos los ocultos, los tenga o no el jugador. Los demás no lo ven -->
                    <label v-if="isAdmin && hasHidden" class="flex items-center gap-2 min-h-9 pl-1.5 pr-3 rounded-full border border-dashed border-warning/60 bg-warning/10 text-sm font-semibold cursor-pointer"
                        title="Solo lo ves tú y el resto de admins">
                        <span class="badge badge-sm badge-warning font-bold">Solo admin</span>
                        Ver ocultos
                        <input v-model="revealAll" type="checkbox" class="toggle toggle-sm toggle-warning" />
                    </label>
                    <OptionToggle v-model="show" :options="SHOW_OPTIONS" size="sm" label="Qué logros enseñar" />
                </div>
            </template>

            <div class="grid grid-cols-1 lg:grid-cols-[13rem_minmax(0,1fr)] gap-4 lg:gap-6">
                <!-- Tipos: en móvil, una fila que se desliza. relative z-1: se pinta la última; si no, el texto de los
                     logros (que va después) acaba en una capa aparte por encima de ella -->
                <div role="group" aria-label="Tipo de logro" class="relative z-1 flex lg:flex-col gap-1.5 lg:gap-0.5 overflow-x-auto lg:overflow-visible -mx-3 px-3 py-1 sm:mx-0 sm:px-0.5 [scrollbar-width:none]">
                    <template v-for="c in categories" :key="c.key ?? 'all'">
                        <p v-if="c.firstOfAccount" class="hidden lg:block grow-0 text-xs font-bold text-base-content/65 px-3 pt-3 pb-1">De la cuenta</p>
                        <button type="button" :aria-pressed="category === c.key" :data-category="c.key ?? 'all'"
                            class="shrink-0 flex items-center justify-between gap-2 min-h-10 lg:min-h-9 px-3.5 lg:px-3 rounded-full lg:rounded-lg text-sm font-semibold whitespace-nowrap cursor-pointer transition-colors"
                            :class="category === c.key ? 'bg-primary text-primary-content' : 'bg-base-300 lg:bg-transparent hover:bg-base-content/10'"
                            @click="pickCategory(c.key)">
                            {{ c.label }}
                            <span class="text-xs tabular-nums" :class="category === c.key ? '' : 'text-base-content/65'">{{ c.unlocked }}/{{ c.total }}</span>
                        </button>
                    </template>
                </div>

                <div class="min-w-0 flex flex-col gap-3">
                    <div class="flex flex-wrap items-center justify-between gap-3">
                        <label class="select select-sm rounded-xl bg-base-100 border-base-content/10 w-full sm:w-72 focus-within:border-primary">
                            <span class="label text-[0.6875rem] uppercase tracking-widest font-black text-base-content/65">Ordenar por</span>
                            <select v-model="sort" aria-label="Ordenar los logros" class="font-black text-primary">
                                <option v-for="o in sortOptions" :key="o.value" :value="o.value" class="text-base-content active:bg-primary! active:text-primary-content! active:shadow-none!">{{ o.label }}</option>
                            </select>
                        </label>
                        <!-- Rareza (con lo conseguido de cada una en el tipo elegido) -->
                        <div role="group" aria-label="Rareza" class="flex flex-wrap gap-1.5">
                            <button v-for="r in rarities" :key="r.key" type="button"
                                class="inline-flex items-center gap-1.5 min-h-8 px-3 rounded-full border text-xs font-bold cursor-pointer transition-opacity"
                                :class="[RARITY_CHIP[r.key], rarity === r.key ? 'ring-2 ring-current' : rarity ? 'opacity-60' : '']"
                                :aria-pressed="rarity === r.key" @click="rarity = rarity === r.key ? null : r.key">
                                {{ ACHIEVEMENT_RARITY_LABELS[r.key] }} <span class="tabular-nums">{{ r.unlocked }}/{{ r.total }}</span>
                            </button>
                        </div>
                    </div>

                    <div v-for="g in groups" :key="g.key" class="flex flex-col gap-2">
                        <h3 v-if="g.label" class="font-bold mt-2">{{ g.label }}</h3>
                        <!-- Al reordenar o filtrar, las que siguen se deslizan a su sitio y las nuevas entran en cascada -->
                        <TransitionGroup tag="ul" name="logros" :move-class="arriving ? 'no-move' : undefined" :duration="0" class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                            <li v-for="(item, n) in g.items" :id="`logro-${item.id}`" :key="item.id" class="flex rounded-xl" :class="highlighted === item.id ? 'achievement-target' : ''">
                                <AchievementTile class="tile-in" :style="{ '--i': n % PAGE }" :item="item" :meta="metaOf(item)" :you="isOwnProfile" @open="open" />
                            </li>
                            <li v-if="g.hidden.length" key="hidden" class="flex"><AchievementTile class="tile-in" :item="g.hidden[0]" :hidden-count="g.hidden.length" /></li>
                        </TransitionGroup>
                    </div>
                    <EmptyState v-if="!groups.length" compact icon="trophy" :title="show === 'missing' ? 'Aquí no le falta ninguno' : 'Todavía ninguno'"
                        :text="show === 'missing' ? 'Los tiene todos.' : 'Prueba con otro tipo u otra rareza.'" />

                    <button v-if="rest > 0" type="button" class="btn rounded-xl self-center bg-base-300 border-base-content/10" @click="limit += PAGE">Ver más (quedan {{ rest }})</button>
                </div>
            </div>
        </SectionCard>

        <p v-if="!profile.account" class="text-sm text-base-content/65 text-center px-4">
            Los logros de cuenta (entre clubes, Twitch, Discord…) son solo para jugadores con la cuenta vinculada.
            <a :href="linkPlayerUrl()" class="link">Vincula la tuya</a>.
        </p>

        <AchievementDetail :item="openItem" :you="isOwnProfile" :match-href="openItem?.matchId ? matchUrl(openItem.matchId) : undefined"
            :share-url="openItem ? shareUrls.achievement(profile.member.playerId, openItem.id) : undefined" @close="close" />
    </div>
</template>

<script setup lang="ts">
/**
 * Pestaña "Logros" de la ficha del jugador: los de club (de este club) y, si el jugador
 * tiene cuenta vinculada, los de cuenta (comunes a todos los clubes). Primero lo importante (cuántos
 * tiene, los que están a punto de caer y los más difíciles) y debajo la lista entera, con tipo,
 * rareza y orden. Cada tarjeta abre una ventana con el resto de datos.
 *
 * Con `&logro=<id>` en la URL (las notificaciones y «Compartir» de cada logro) se abre la ventana de
 * ese logro, con su tarjeta detrás. Mientras hay una ventana abierta, la URL lleva el suyo.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue"
import { useAuth } from "@/composables/useAuth"
import {
    ACHIEVEMENT_CATEGORIES, ACHIEVEMENT_CATEGORY_LABELS, ACHIEVEMENT_RARITIES, ACHIEVEMENT_RARITY_LABELS,
    TITLE_RACES, achievementOwnershipLabel, addMonthAwards, addTotms, achievementRatio, decimal, formatPoints, heldTitles, isAchievementNear, isTotmTitle, monthAwardPath, raceValue, titleRankingPath, totmPath,
    type AchievementCategory, type AchievementRarity, type HeldTitle, type IAchievementDefinitionWithStats, type IAchievementProgressValue, type TitleRaceKey, type TitleStanding
} from "@trueno-proclub-services/shared"
import type PlayerProfileEntity from "@/model/PlayerProfileEntity"
import { tpcsApi } from "@/lib/api"
import { useAchievementDefinitions } from "@/composables/useAchievementDefinitions"
import { editProfileUrl, linkPlayerUrl, rankingUrl } from "@/lib/accounts"
import { CLUB } from "@/config/club"
import { useTitles } from "@/composables/useTitles"
import { useMonthAward } from "@/composables/useMonthAward"
import { useRanking } from "@/composables/useRanking"
import LevelSummary from "@trueno-proclub-services/ui/levels/LevelSummary.vue"
import { getQueryParam, setQueryParams, shareUrls } from "@/lib/query"
import AchievementTile, { type AchievementTileItem } from "@trueno-proclub-services/ui/achievements/AchievementTile.vue"
import AchievementDetail from "@trueno-proclub-services/ui/achievements/AchievementDetail.vue"
import OptionToggle, { type ToggleOption } from "@/components/ui/OptionToggle.vue"
import SectionCard from "@/components/ui/SectionCard.vue"
import EmptyState from "@/components/ui/EmptyState.vue"

const props = defineProps<{ profile: PlayerProfileEntity }>()

type Definition = Omit<IAchievementDefinitionWithStats, "_id" | "unlockedCount" | "unlockedPercent"> & Partial<Pick<IAchievementDefinitionWithStats, "unlockedCount" | "unlockedPercent">>
type Item = AchievementTileItem & { def: Definition }

const RARITY_CHIP: Record<AchievementRarity, string> = {
    common: "border-base-content/20 bg-base-content/5",
    rare: "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30",
    epic: "bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30",
    legendary: "bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30",
}
const RARITY_RANK: Record<AchievementRarity, number> = { legendary: 3, epic: 2, rare: 1, common: 0 }

const matchUrl = (matchId: string) => `/partido?id=${encodeURIComponent(matchId)}&player=${encodeURIComponent(props.profile.member.playerId)}`
const { data: definitions, hasError: loadError, loaded: definitionsLoaded, load: loadDefinitions } = useAchievementDefinitions()
const clubDefinitions = computed(() => definitions.value.club)
const accountDefinitions = computed(() => definitions.value.account)
onMounted(() => loadDefinitions())
// Su nivel y su puesto
const { rowOf, load: loadRanking } = useRanking()
const standingRow = computed(() => rowOf(props.profile.member.playerId))
onMounted(() => loadRanking())
// Los títulos que lleva y los meses que ha ganado aquí, y los de jugador del mes
const { data: clubTitles, load: loadTitles } = useTitles()
const { data: award, load: loadAward } = useMonthAward()
onMounted(() => { void loadTitles(); void loadAward() })
const titles = computed(() => {
    const { month, season, winners } = clubTitles.value
    const past = winners.map((w) => ({ period: w.period, races: Object.fromEntries(TITLE_RACES.map((r) => [r.key, { holder: w.holders[r.key], table: [] }])) as Record<TitleRaceKey, TitleStanding> }))
    const held = heldTitles([month, season, ...past].map((p) => ({ ...p, clubId: 0, clubName: CLUB.name })))
    const all = addMonthAwards(held, (award.value?.winners ?? []).map((w) => ({ period: w.period, winner: w, closedAt: new Date(0) })))
    const { playerId } = props.profile.member
    // Los onces del derbi en los que sale vienen en su ficha
    return addTotms(all, props.profile.totm.map((t) => ({ period: t.period, star: t.star ? playerId : null, eleven: [{ playerId, stats: { rating: t.rating } }], closedAt: new Date(0) }))).get(playerId) ?? []
})
/** Los del derbi y el jugador del mes no son una carrera del ranking: van a su sitio y su valor es otro */
const hrefOf = ({ race, period }: HeldTitle) => (race === "vote" ? monthAwardPath(period) : isTotmTitle(race) ? totmPath(period) : titleRankingPath(period, race))
const valueOf = ({ race, value }: HeldTitle) => (race === "vote" ? `${value} ${value === 1 ? "voto" : "votos"}` : isTotmTitle(race) ? `${decimal(value)} de media` : raceValue(race, value))

/*
 * Logros ocultos: solo se desvelan a quien también los tiene. En el perfil de otro, uno oculto
 * que él tiene y tú no sale como "Logro oculto" (conseguido, pero sin decir cuál). En el tuyo
 * los ves todos; los admins pueden verlos todos con "Ver ocultos". Es para no destripar: los
 * datos llegan igual del api.
 */
const { isLoggedIn, isAdmin, myMember, loadMyMember } = useAuth()
const revealAll = ref(false)
/** Logros (de club y de cuenta) de quien mira; vacío sin sesión */
const viewerUnlocked = ref<Set<string>>(new Set())
const isOwnProfile = computed(() => !!myMember.value && myMember.value.playerId === props.profile.member.playerId)
const viewerCanSee = (id: string) => isOwnProfile.value || viewerUnlocked.value.has(id)

async function loadViewer() {
    if (!isLoggedIn.value) { viewerUnlocked.value = new Set(); return }
    await loadMyMember()
    const me = myMember.value
    const [account, club] = await Promise.all([
        tpcsApi.members.getMyAchievements().catch(() => null),
        // Si juega en este club, sus logros de club (los de cuenta valen en cualquier club)
        me && me.playerId !== props.profile.member.playerId ? tpcsApi.members.getProfile(me.playerId).catch(() => null) : null,
    ])
    viewerUnlocked.value = new Set([
        ...(account?.achievements ?? []).map((a) => a.achievementId),
        ...(club?.achievements ?? []).map((a) => a.achievementId),
    ])
}
watch(isLoggedIn, loadViewer, { immediate: true })

type Unlock = { achievementId: string, reached?: number, unlockedAt: Date | string, matchId?: string, definition?: Definition }

/** Definiciones (las de la lista completa, o las que traen los desbloqueos si no ha cargado) + lo conseguido */
function buildItems(definitions: IAchievementDefinitionWithStats[], unlocks: Unlock[], progress: Record<string, IAchievementProgressValue>, noun: { one: string, many: string }): Item[] {
    const defs = new Map<string, Definition>(definitions.map(({ _id, ...def }) => [_id, def]))
    for (const u of unlocks) if (!defs.has(u.achievementId) && u.definition) defs.set(u.achievementId, u.definition)
    // Desbloqueos agrupados por logro de una pasada (antes se filtraba la lista entera por cada logro)
    const byId = new Map<string, Unlock[]>()
    for (const u of unlocks) {
        const list = byId.get(u.achievementId)
        if (list) list.push(u)
        else byId.set(u.achievementId, [u])
    }

    return [...defs.entries()].map(([id, def]) => {
        const mine = byId.get(id) ?? []
        const last = mine.reduce<Unlock | undefined>((best, u) => (!best || new Date(u.unlockedAt) >= new Date(best.unlockedAt) ? u : best), undefined)
        return {
            id, def,
            unlocked: mine.length > 0,
            // Oculto: si no lo tiene, o si lo tiene pero quien mira no (para no destripárselo). Con «Ver ocultos», ninguno
            secret: !!def.hidden && !revealAll.value && (mine.length === 0 || !viewerCanSee(id)),
            times: mine.length,
            reached: mine.reduce<number | undefined>((max, u) => (u.reached && u.reached > (max ?? 0) ? u.reached : max), undefined),
            unlockedAt: last?.unlockedAt,
            matchId: last?.matchId || undefined,
            progress: progress[id],
            ownership: def.unlockedCount !== undefined ? achievementOwnershipLabel(def.unlockedCount, def.unlockedPercent ?? 0, noun) : undefined,
        }
    })
}

const clubItems = computed(() => buildItems(clubDefinitions.value, props.profile.achievements, props.profile.progress, { one: "jugador", many: "jugadores" }))
const accountItems = computed(() => (props.profile.account ? buildItems(accountDefinitions.value, props.profile.account.achievements, props.profile.account.progress ?? {}, { one: "cuenta", many: "cuentas" }) : []))

const allItems = computed(() => [...clubItems.value, ...accountItems.value])

// ── Resumen ──
const time = (i: Item) => (i.unlockedAt ? new Date(i.unlockedAt).getTime() : 0)
const ratioOf = (i: Item) => (i.progress && !i.secret ? achievementRatio(i.def, i.progress) : 0)
const clubUnlockedCount = computed(() => clubItems.value.filter((i) => i.unlocked).length)
const clubPoints = computed(() => clubItems.value.reduce((sum, i) => sum + i.def.points * i.times, 0))
const latest = computed(() => clubItems.value.filter((i) => i.unlocked && !i.secret).sort((a, b) => time(b) - time(a))[0])
/** De dónde salen los CasePuntos del total: «350 aquí, 315 en otros clubes y 305 de la cuenta» */
const totalDetail = computed(() => {
    const p = props.profile.account?.points
    if (!p) return ""
    const elsewhere = p.total - p.account - clubPoints.value
    return elsewhere > 0 ? `estos, ${elsewhere} en otros clubes y ${p.account} de la cuenta` : `estos y ${p.account} de la cuenta`
})

const TOP = 3
/** Los que menos le faltan; uno por métrica (100 y 250 partidos serían el mismo dos veces) */
const near = computed(() => {
    const seen = new Set<string>()
    return allItems.value
        .filter((i) => !i.secret && i.progress && isAchievementNear(i.def, i.progress))
        .sort((a, b) => ratioOf(b) - ratioOf(a))
        .filter((i) => !seen.has(i.def.metric) && seen.add(i.def.metric))
        .slice(0, TOP)
})
/** Los de más rareza de este club y, a igual rareza, los que tiene menos gente (los hitos no cuentan: caen solos jugando) */
const best = computed(() => clubItems.value
    .filter((i) => i.unlocked && !i.secret && i.def.mode !== "infinite" && i.def.rarity !== "common")
    .sort((a, b) => RARITY_RANK[b.def.rarity] - RARITY_RANK[a.def.rarity] || (a.def.unlockedPercent ?? 100) - (b.def.unlockedPercent ?? 100))
    .slice(0, TOP))

// ── Lista: qué se enseña ──
type Show = "all" | "unlocked" | "missing"
const SHOW_OPTIONS: ToggleOption<Show>[] = [
    { value: "all", label: "Todos" },
    { value: "unlocked", label: "Conseguidos" },
    { value: "missing", label: "Le faltan" },
]
const show = ref<Show>("all")
const rarity = ref<AchievementRarity | null>(null)
/** null = todos los tipos */
const category = ref<AchievementCategory | null>(null)
const isAccountCategory = (c: AchievementCategory) => ["account", "global", "collection"].includes(c)
const labelOf = (c: AchievementCategory) => (c === "account" ? "Cuenta" : ACHIEVEMENT_CATEGORY_LABELS[c])

const categories = computed(() => {
    const count = (items: Item[]) => ({ unlocked: items.filter((i) => i.unlocked).length, total: items.length })
    const list = ACHIEVEMENT_CATEGORIES.map((key) => ({ key: key as AchievementCategory | null, label: labelOf(key), ...count(allItems.value.filter((i) => i.def.category === key)), firstOfAccount: false }))
        .filter((c) => c.total > 0)
    const first = list.find((c) => c.key && isAccountCategory(c.key))
    if (first) first.firstOfAccount = true
    return [{ key: null as AchievementCategory | null, label: "Todos", ...count(allItems.value), firstOfAccount: false }, ...list]
})
const inCategory = computed(() => allItems.value.filter((i) => !category.value || i.def.category === category.value))
const rarities = computed(() => ACHIEVEMENT_RARITIES.map((key) => {
    const of = inCategory.value.filter((i) => i.def.rarity === key)
    return { key, unlocked: of.filter((i) => i.unlocked).length, total: of.length }
}).filter((r) => r.total > 0 || r.key === rarity.value))

// ── Orden ──
type Sort = "recent" | "type" | "rarity" | "near" | "owners"
const SORTS: { value: Sort, label: string }[] = [
    { value: "recent", label: "Más recientes" },
    { value: "type", label: "Tipo" },
    { value: "rarity", label: "Rareza" },
    { value: "near", label: "Lo que menos falta" },
    { value: "owners", label: "Los tiene menos gente" },
]
const sort = ref<Sort>("recent")
/** Con un tipo ya elegido, ordenar por tipo no hace nada */
const sortOptions = computed(() => SORTS.filter((s) => s.value !== "type" || !category.value))
function pickCategory(key: AchievementCategory | null) {
    category.value = key
    if (key && sort.value === "type") sort.value = "recent"
}

const byName = (a: Item, b: Item) => a.def.name.localeCompare(b.def.name)
/** Conseguidos primero (del último al primero) y después lo que falta, de lo más cercano a lo más lejano */
const byRecent = (a: Item, b: Item) => Number(b.unlocked) - Number(a.unlocked) || time(b) - time(a) || ratioOf(b) - ratioOf(a) || a.def.points - b.def.points || byName(a, b)
const COMPARE: Record<Sort, (a: Item, b: Item) => number> = {
    recent: byRecent,
    type: (a, b) => ACHIEVEMENT_CATEGORIES.indexOf(a.def.category) - ACHIEVEMENT_CATEGORIES.indexOf(b.def.category) || byRecent(a, b),
    rarity: (a, b) => RARITY_RANK[b.def.rarity] - RARITY_RANK[a.def.rarity] || byRecent(a, b),
    near: (a, b) => ratioOf(b) - ratioOf(a) || byRecent(a, b),
    // Un oculto sin desvelar, al final: no dice cuánta gente lo tiene
    owners: (a, b) => Number(a.secret) - Number(b.secret) || (a.def.unlockedPercent ?? 101) - (b.def.unlockedPercent ?? 101) || byRecent(a, b),
}

const matching = computed(() => inCategory.value.filter((i) =>
    (show.value === "all" || i.unlocked === (show.value === "unlocked")) && (!rarity.value || i.def.rarity === rarity.value)))
/** Los ocultos sin conseguir van aparte, juntos en una tarjeta */
const isHiddenYet = (i: Item) => i.secret && !i.unlocked
const listed = computed(() => matching.value.filter((i) => !isHiddenYet(i)).sort(COMPARE[sort.value]))

const PAGE = 12
const limit = ref(PAGE)
watch([category, rarity, show, sort], () => (limit.value = PAGE), { flush: "sync" })
const rest = computed(() => listed.value.length - limit.value)

const groups = computed(() => {
    const visible = listed.value.slice(0, limit.value)
    const hidden = matching.value.filter(isHiddenYet)
    const done = rest.value <= 0
    if (sort.value !== "type") return visible.length || hidden.length ? [{ key: "all", label: "", items: visible, hidden: done ? hidden : [] }] : []
    return ACHIEVEMENT_CATEGORIES.map((key) => {
        const items = visible.filter((i) => i.def.category === key)
        // Los ocultos de un tipo salen cuando ya se ven todos los demás del mismo
        const complete = items.length === listed.value.filter((i) => i.def.category === key).length && (items.length > 0 || done)
        return { key: key as string, label: labelOf(key), items, hidden: complete ? hidden.filter((i) => i.def.category === key) : [] }
    }).filter((g) => g.items.length || g.hidden.length)
})

const thisYear = new Date().getFullYear()
const shortDate = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short" })
const fullDate = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", year: "numeric" })
const longDateFormat = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "long" })
const longDate = (value?: Date | string) => (value ? longDateFormat.format(new Date(value)) : "")
/** El dato por el que están ordenados, si la tarjeta no lo lleva ya (cuánta gente lo tiene sale siempre) */
function metaOf(i: Item): string | undefined {
    if (sort.value === "rarity") return ACHIEVEMENT_RARITY_LABELS[i.def.rarity]
    if (sort.value === "owners" || !i.unlockedAt) return undefined
    const date = new Date(i.unlockedAt)
    return (date.getFullYear() === thisYear ? shortDate : fullDate).format(date)
}

// ── Ventana de un logro ──
const openId = ref<string | null>(null)
const openItem = computed(() => allItems.value.find((i) => i.id === openId.value) ?? null)
function open(id: string) {
    openId.value = id
    setQueryParams({ logro: id })
}
function close() {
    openId.value = null
    setQueryParams({ logro: null })
}

/*
 * Llegar a un logro (`&logro=`): se elige su tipo, se baja hasta su tarjeta (de golpe, como un ancla) y
 * se abre su ventana. Espera a las definiciones: hasta entonces solo están los conseguidos y, al llegar el
 * resto, la página crece y la tarjeta se iría de su sitio.
 */
const HIGHLIGHT_MS = 4000
const highlighted = ref<string | null>(null)
let target = getQueryParam("logro")
/** Mientras se llega, sin deslizar las tarjetas: a medio camino, la suya aún no está en su sitio y se bajaba de más */
const arriving = ref(!!target)
let highlightTimer: ReturnType<typeof setTimeout> | undefined
async function goToTarget() {
    if (!definitionsLoaded.value && !loadError.value) return
    const item = target ? allItems.value.find((i) => i.id === target) : undefined
    if (!item) return
    target = ""
    pickCategory(item.def.category)
    limit.value = Infinity
    await nextTick()
    document.getElementById(`logro-${item.id}`)?.scrollIntoView({ block: "center", behavior: "instant" })
    arriving.value = false
    highlighted.value = item.id
    highlightTimer = setTimeout(() => (highlighted.value = null), HIGHLIGHT_MS)
    openId.value = item.id
}
onMounted(goToTarget)
watch([allItems, definitionsLoaded, loadError], goToTarget)
onBeforeUnmount(() => clearTimeout(highlightTimer))

const hasHidden = computed(() => [...clubDefinitions.value, ...accountDefinitions.value].some((d) => d.hidden))
</script>

<style scoped>
.logros-leave-active { display: none; }
/* El logro al que se ha venido (`&logro=`): un anillo que late un par de veces y se va */
.achievement-target {
    outline: 3px solid var(--color-primary);
    outline-offset: 3px;
}
@media (prefers-reduced-motion: no-preference) {
    .club-bar { animation: club-bar 1.1s cubic-bezier(0.22, 1, 0.36, 1) backwards; }
    @keyframes club-bar { from { scale: 0 1; } }
    .tile-in { animation: tile-in 0.45s cubic-bezier(0.22, 1, 0.36, 1) calc(var(--i, 0) * 35ms) backwards; }
    @keyframes tile-in { from { opacity: 0; translate: 0 1rem; } }
    .logros-move { transition: transform 0.5s cubic-bezier(0.22, 1, 0.36, 1); }
    /* En móvil entran todas a la vez con la pestaña y se recolocan de golpe: animar cada tarjeta le da
       su propia capa, y con decenas a la vez Android se queda sin memoria gráfica y las deja en blanco */
    :root:not([data-fx="full"]) .tile-in { animation: none; }
    :root:not([data-fx="full"]) .logros-move { transition: none; }
    .achievement-target { animation: achievement-target 4s ease-out both; }
    @keyframes achievement-target {
        0%, 30%, 60% { outline-color: var(--color-primary); outline-offset: 3px; }
        15%, 45% { outline-color: color-mix(in oklab, var(--color-primary) 35%, transparent); outline-offset: 7px; }
        100% { outline-color: transparent; outline-offset: 3px; }
    }
}
</style>
