<script setup lang="ts">
/**
 * El mercado de fichajes de la comunidad, el del Discord (bot ProclubsMarketBot), por su api
 * (`PUBLIC_MARKET_API_URL`). Pestañas jugadores / equipos, filtros (FilterMenu) y orden, en la URL. Pulsar un anuncio lo abre entero (`?anuncio=<id>`, enlace directo).
 * Con tu cuenta (sesión + Discord conectado + estar en el servidor): tus anuncios, publicar, editar,
 * renovar y borrar, con las mismas reglas que en Discord (MyListings, MarketForm). Los admins, además,
 * mueven cualquier anuncio de canal (competitivo / no competitivo) y lo borran.
 */
import { computed, onMounted, ref, watch } from "vue"
import { INTRO, MARKET_API_URL } from "../config/site"
import { DAYS, LINE_DOT, MARKET_SORTS, POSITIONS, SECTION_LABEL, filterListings, marketQuery, positionLine, type MarketData, type MarketFilter, type MarketKind, type MarketSort } from "../lib/market"
import { useAccount } from "@/composables/useAccount"
import { MarketApiError, marketApi, type MarketMe } from "../lib/marketApi"
import type { MarketListing, MarketSection } from "../lib/market"
import { toast } from "@/lib/toast"
import Toaster from "@/components/ui/Toaster.vue"
import FilterMenu from "./FilterMenu.vue"
import MarketCard from "./MarketCard.vue"
import MarketDetail from "./MarketDetail.vue"
import MarketForm from "./MarketForm.vue"
import MyListings from "./MyListings.vue"

const data = ref<MarketData | null>(null)
const loading = ref(true)
const failed = ref(false)
/**
 * Google ejecuta la página: sin esto, los nombres de quien se anuncia acabarían en los buscadores (como las
 * fichas de jugador, que tampoco van). La página en sí, sí se indexa. `cu`: los móviles Cubot no son un robot.
 */
const isCrawler = typeof navigator !== "undefined" && /(?<!cu)bot\b|crawl|spider|slurp|inspectiontool/i.test(navigator.userAgent)

/**
 * `fresh`: tras un cambio, sin cachés por el camino (navegador o Cloudflare): una URL que no se ha
 * pedido nunca. La caché del bot ya se ha vaciado al escribir.
 */
async function load(fresh = false) {
    if (isCrawler) { loading.value = false; return }
    if (!MARKET_API_URL) { loading.value = false; failed.value = true; return }
    if (!fresh) loading.value = true
    failed.value = false
    try {
        const r = await fetch(`${MARKET_API_URL}/listings${fresh ? `?t=${Date.now()}` : ""}`, fresh ? { cache: "no-store" } : undefined)
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        data.value = ((await r.json()) as { response: MarketData }).response
    } catch (e) {
        console.warn("[mercado]", e)
        failed.value = true
    } finally {
        loading.value = false
    }
}

// ── Filtros (en la URL) ──
const params = new URLSearchParams(typeof window !== "undefined" ? window.location.search : "")
const list = (k: string) => (params.get(k) ?? "").split(",").filter(Boolean)
const filter = ref<MarketFilter>({
    kind: params.get("tipo") === "equipos" ? "team" : "player",
    positions: list("pos").filter((p) => (POSITIONS as readonly string[]).includes(p)),
    days: list("dias").filter((d) => (DAYS as readonly string[]).includes(d)),
    section: params.get("liga") === "competi" ? "competitive" : params.get("liga") === "nocompeti" ? "casual" : "all",
    verifiedOnly: params.get("verificados") === "1",
    mine: params.get("mios") === "1",
    q: params.get("q") ?? "",
    sort: (MARKET_SORTS.some((o) => o.value === params.get("orden")) ? params.get("orden") : "verified") as MarketSort,
})
/** El anuncio abierto (`anuncio` en la URL): del enlace directo o al pulsar una tarjeta */
const openId = ref<string | null>(params.get("anuncio"))
const syncUrl = () => history.replaceState(history.state, "", `${location.pathname}${marketQuery(filter.value, openId.value)}`)
watch([filter, openId], syncUrl, { deep: true })
// Al llegar desde accounts/mercado, fuera el `desde` (ver mercado.astro de accounts)
if (params.has("desde")) syncUrl()

const setKind = (k: MarketKind) => { filter.value.kind = k }
const clearFilters = () => { filter.value = { ...filter.value, positions: [], days: [], section: "all", verifiedOnly: false, mine: false, q: "" } }
const hasFilters = computed(() => {
    const f = filter.value
    return !!(f.positions.length || f.days.length || f.section !== "all" || f.verifiedOnly || f.mine || f.q.trim())
})
/** Las opciones de cada filtro (las posiciones, con el color de su línea, como en las tarjetas) */
const POSITION_OPTIONS = POSITIONS.map((p) => ({ value: p, label: p, class: LINE_DOT[positionLine(p)!] }))
const DAY_OPTIONS = DAYS.map((d) => ({ value: d, label: d }))
const SECTION_OPTIONS = (["competitive", "casual"] as const).map((s) => ({ value: s, label: SECTION_LABEL[s] }))
const section = computed({ get: () => (filter.value.section === "all" ? [] : [filter.value.section]), set: (v: string[]) => { filter.value.section = (v[0] ?? "all") as MarketFilter["section"] } })
const sort = computed({ get: () => [filter.value.sort], set: (v: string[]) => { filter.value.sort = v[0] as MarketSort } })

const { isLoggedIn, isPending } = useAccount()

// ── Con tu cuenta: tus anuncios y lo que puedes hacer (la api del bot con tu sesión) ──
const me = ref<MarketMe | null>(null)
const meLoading = ref(false)
/** /me ha fallado: se dice (no «conecta Discord», que despista) */
const meError = ref<string | null>(null)
async function loadMe() {
    if (!isLoggedIn.value || !MARKET_API_URL) { me.value = null; meError.value = null; return }
    meLoading.value = !me.value
    try {
        me.value = await marketApi.me()
        meError.value = null
    } catch (e) {
        console.warn("[mercado] /me", e)
        me.value = null
        meError.value = !(e instanceof MarketApiError) ? "No se ha podido conectar con el mercado."
            : e.status === 401 ? "El mercado no ve tu sesión. Prueba a cerrar sesión y volver a entrar."
            : e.status === 404 ? "El mercado todavía no permite gestionar anuncios desde aquí."
            : e.message
    } finally {
        meLoading.value = false
    }
}
watch(isLoggedIn, (logged) => { if (logged) void loadMe(); else me.value = null }, { immediate: true })
/** Puede publicar desde aquí */
const canPost = computed(() => !!me.value?.discordId && !!me.value.inGuild)
const isAdmin = computed(() => !!me.value?.isAdmin)
/** Los tuyos los dice /me: la lista pública no tiene por qué llevar el ID de Discord de nadie */
const myIds = computed(() => new Set(me.value?.listings.map((l) => l.id)))

const form = ref<InstanceType<typeof MarketForm> | null>(null)
const busyId = ref<string | null>(null)
const refresh = () => Promise.all([load(true), loadMe()])
const errText = (e: unknown) => (e instanceof MarketApiError ? e.message : "Algo ha fallado, prueba otra vez.")

/** Editar: siempre con tu copia de /me (la pública lleva los teléfonos tapados y se guardarían así) */
function startEdit(l: MarketListing) {
    form.value?.open(me.value?.listings.find((x) => x.id === l.id) ?? l)
}
function onSaved(l: MarketListing, created: boolean) {
    toast(created ? "¡Publicado! Ya está en el Discord." : "Anuncio actualizado.")
    filter.value.kind = l.kind
    void refresh()
}
async function act(l: MarketListing, run: () => Promise<unknown>, done: string) {
    busyId.value = l.id
    try {
        await run()
        toast(done)
        await refresh()
    } catch (e) {
        toast(errText(e), "error")
    } finally {
        busyId.value = null
    }
}
const renew = (l: MarketListing) => act(l, () => marketApi.renew(l.id), "Renovado: sigues buscando.")
const move = (l: MarketListing, to: MarketSection) => act(l, () => marketApi.move(l.id, to), `Movido a ${SECTION_LABEL[to]}.`)

// Borrar, con confirmación
const confirmDialog = ref<HTMLDialogElement | null>(null)
const toRemove = ref<MarketListing | null>(null)
function askRemove(l: MarketListing) {
    toRemove.value = l
    confirmDialog.value?.showModal()
}
function confirmRemove() {
    const l = toRemove.value
    confirmDialog.value?.close()
    if (l) void act(l, () => marketApi.remove(l.id), "Anuncio borrado.")
}

const all = computed(() => data.value?.listings ?? [])

// ── El anuncio abierto ──
const opened = computed(() => all.value.find((l) => l.id === openId.value) ?? null)
const isMine = (l: MarketListing) => canPost.value && myIds.value.has(l.id)
// Con el enlace directo: su pestaña detrás, o decir que ya no está (caducado o borrado)
watch(data, (d) => {
    if (!d || !openId.value) return
    if (opened.value) filter.value.kind = opened.value.kind
    else {
        openId.value = null
        toast("Ese anuncio ya no está en el mercado.", "info")
    }
})
/** Desde el anuncio abierto: se cierra antes (el formulario y los avisos van fuera de ese diálogo) */
function fromDetail(l: MarketListing, run: (l: MarketListing) => unknown) {
    openId.value = null
    void run(l)
}
const counts = computed(() => ({ player: all.value.filter((l) => l.kind === "player").length, team: all.value.filter((l) => l.kind === "team").length }))
const shown = computed(() => filterListings(all.value, filter.value, myIds.value))
/** «4 jugadores» (y, si cabe, «buscan equipo») o, con filtros, «2 de 4 jugadores» */
const resultText = computed(() => {
    const n = counts.value[filter.value.kind], player = filter.value.kind === "player", one = n === 1
    const who = player ? (one ? "jugador" : "jugadores") : one ? "equipo" : "equipos"
    return hasFilters.value ? `${shown.value.length} de ${n} ${who}` : `${n} ${who}`
})
const resultVerb = computed(() => `${counts.value[filter.value.kind] === 1 ? "busca" : "buscan"} ${filter.value.kind === "player" ? "equipo" : "jugadores"}`)
const myCount = computed(() => all.value.filter((l) => l.kind === filter.value.kind && myIds.value.has(l.id)).length)
const verifiedCount = computed(() => all.value.filter((l) => l.kind === filter.value.kind && l.verified).length)
const invite = computed(() => data.value?.discordInvite ?? null)
/** Pestañas (iconos: Heroicons outline) */
const TABS = [
    { kind: "player" as const, label: "Jugadores", icon: "M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z" },
    { kind: "team" as const, label: "Equipos", icon: "M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z" },
]

onMounted(() => load())
</script>

<template>
    <div class="flex flex-col gap-4 sm:gap-5">
        <!-- Cabecera: qué es y tus anuncios (o qué te falta para tenerlos aquí) -->
        <header class="market-hero relative overflow-hidden rounded-box bg-base-200 shadow-md ring-1 ring-base-content/5 p-4 sm:p-6">
            <div class="relative flex flex-col gap-4 sm:gap-5">
                <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-6">
                    <div class="max-w-2xl">
                        <h1 class="text-2xl lg:text-4xl font-black tracking-tight">Mercado de fichajes</h1>
                        <p class="text-sm text-base-content/75 mt-1">
                            {{ INTRO }} <span class="max-sm:hidden">Los <span class="text-success font-semibold">verificados</span> tienen su jugador de EA vinculado: sus números son de verdad.</span>
                        </p>
                    </div>
                    <!-- Quien puede publicar desde aquí lo hace en «Tus anuncios» -->
                    <a v-if="invite && !canPost && !isPending && !meLoading" :href="invite" target="_blank" rel="noopener" class="publish-btn btn btn-primary gap-2 w-full sm:w-auto shrink-0">
                        <svg class="size-5" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4.5v15m7.5-7.5h-15" /></svg>
                        Publicar en Discord
                    </a>
                </div>
                <MyListings v-if="MARKET_API_URL" :me="me" :logged-in="isLoggedIn" :pending="isPending" :me-loading="meLoading" :me-error="meError" :busy-id="busyId"
                    @retry="loadMe" @create="(kind) => form?.open(kind)" @edit="startEdit" @renew="renew" @remove="askRemove" />
            </div>
        </header>

        <!-- Qué buscas y filtros, en una sola barra (en escritorio, fija arriba al bajar) -->
        <section class="rounded-box bg-base-200/95 backdrop-blur ring-1 ring-base-content/5 shadow-md p-2 sm:p-3 flex flex-col gap-2 sm:gap-3 lg:sticky lg:top-3 lg:z-20" aria-label="Filtros">
            <div class="flex flex-col md:flex-row gap-2 sm:gap-3">
                <div role="tablist" aria-label="Qué buscas" class="grid grid-cols-2 gap-1 rounded-field bg-base-300/60 p-1 shrink-0">
                    <button v-for="t in TABS" :key="t.kind" type="button" role="tab" :aria-selected="filter.kind === t.kind"
                        class="btn btn-sm h-9 border-0 gap-2" :class="filter.kind === t.kind ? 'btn-primary shadow' : 'btn-ghost'" @click="setKind(t.kind)">
                        <svg class="size-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" :d="t.icon" /></svg>
                        {{ t.label }}
                        <span class="text-xs tabular-nums opacity-75">{{ counts[t.kind] }}</span>
                    </button>
                </div>
                <label class="input w-full h-11 border-base-content/10">
                    <svg class="size-4 opacity-60" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" /></svg>
                    <input v-model="filter.q" type="search" :placeholder="filter.kind === 'player' ? 'EA ID, nombre o lo que busca' : 'Club, nombre o requisitos'" aria-label="Buscar" />
                </label>
            </div>
            <div class="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <FilterMenu v-model="filter.positions" label="Posición" :options="POSITION_OPTIONS" multiple wide />
                <FilterMenu v-model="filter.days" label="Días" :options="DAY_OPTIONS" multiple />
                <FilterMenu v-model="section" label="Liga" :options="SECTION_OPTIONS" />
                <button type="button" class="btn btn-sm rounded-full gap-1.5 font-semibold" :aria-pressed="filter.verifiedOnly"
                    :class="filter.verifiedOnly ? 'btn-primary' : 'bg-base-100 border-base-content/10'" @click="filter.verifiedOnly = !filter.verifiedOnly">
                    Verificados <span class="text-xs tabular-nums opacity-70">{{ verifiedCount }}</span>
                </button>
                <button v-if="myCount || filter.mine" type="button" class="btn btn-sm rounded-full gap-1.5 font-semibold" :aria-pressed="filter.mine"
                    :class="filter.mine ? 'btn-primary' : 'bg-base-100 border-base-content/10'" @click="filter.mine = !filter.mine">
                    Míos <span class="text-xs tabular-nums opacity-70">{{ myCount }}</span>
                </button>
                <button v-if="hasFilters" type="button" class="btn btn-sm btn-ghost rounded-full gap-1 text-base-content/75" @click="clearFilters"><span aria-hidden="true">✕</span> Quitar filtros</button>
            </div>
        </section>

        <!-- Cuántos salen y en qué orden -->
        <div v-if="data && !loading && !failed" class="flex items-center justify-between gap-2 -mb-1 pl-1">
            <h2 class="text-sm font-bold" aria-live="polite">{{ resultText }}<span v-if="!hasFilters" class="max-sm:hidden">{{ ` ${resultVerb}` }}</span></h2>
            <FilterMenu v-model="sort" label="Orden" :options="MARKET_SORTS" required>
                <template #icon><svg class="size-4 opacity-70" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M3 7.5 7.5 3m0 0L12 7.5M7.5 3v13.5m13.5 0L16.5 21m0 0L12 16.5m4.5 4.5V7.5" /></svg></template>
            </FilterMenu>
        </div>

        <!-- Resultados -->
        <div v-if="loading" class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4" aria-busy="true">
            <div v-for="n in 6" :key="n" class="skeleton h-60 rounded-box"></div>
        </div>
        <div v-else-if="failed" role="alert" class="rounded-box bg-base-200 p-8 text-center flex flex-col items-center gap-3">
            <p class="font-black">El mercado no está disponible ahora mismo</p>
            <p class="text-sm text-base-content/70">Los anuncios siguen en el Discord de la comunidad.</p>
            <button v-if="MARKET_API_URL" type="button" class="btn btn-sm" @click="load()">Reintentar</button>
        </div>
        <p v-else-if="isCrawler" class="rounded-box bg-base-200 p-8 text-center font-bold">Los anuncios de jugadores y equipos se ven al entrar en el mercado.</p>
        <div v-else-if="!shown.length" class="rounded-box bg-base-200 p-8 text-center flex flex-col items-center gap-3">
            <p class="font-black">{{ filter.mine ? (filter.kind === "player" ? "No tienes anuncios de jugador" : "No tienes anuncios de equipo") : hasFilters ? "Nada con esos filtros" : filter.kind === "player" ? "Ahora mismo nadie busca equipo" : "Ahora mismo ningún equipo busca jugadores" }}</p>
            <button v-if="hasFilters" type="button" class="btn btn-sm" @click="clearFilters">Quitar filtros</button>
            <a v-else-if="invite" :href="invite" target="_blank" rel="noopener" class="btn btn-sm btn-primary">Publica el primero en Discord</a>
        </div>
        <TransitionGroup v-else tag="div" name="market" class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            <MarketCard v-for="l in shown" :key="l.id" :listing="l" :mine="isMine(l)" :admin="isAdmin" :busy="busyId === l.id"
                @open="openId = l.id" @edit="startEdit(l)" @remove="askRemove(l)" @move="(to) => move(l, to)" />
        </TransitionGroup>
        <p v-if="data && !loading && !failed" class="text-xs text-base-content/65 text-center">Se actualiza cada medio minuto</p>

        <MarketDetail :listing="opened" :mine="!!opened && isMine(opened)" :busy="!!opened && busyId === opened.id" @close="openId = null" @edit="(l) => fromDetail(l, startEdit)" @renew="(l) => fromDetail(l, renew)" />
        <MarketForm ref="form" @saved="onSaved" />
        <!-- Borrar: confirmación -->
        <dialog ref="confirmDialog" class="modal" closedby="any" aria-labelledby="remove-title">
            <div class="modal-box max-w-sm">
                <h3 id="remove-title" class="text-lg font-black">¿Borrar el anuncio?</h3>
                <p class="text-sm text-base-content/75 mt-2">Se quita también la tarjeta del Discord. No se puede deshacer.</p>
                <div class="modal-action">
                    <form method="dialog"><button class="btn btn-ghost">Cancelar</button></form>
                    <button type="button" class="btn btn-error" @click="confirmRemove">Borrar</button>
                </div>
            </div>
            <form method="dialog" class="modal-backdrop"><button tabindex="-1">Cerrar</button></form>
        </dialog>
        <Toaster />
    </div>
</template>

<style scoped>
/* Cabecera: dos manchas de los colores de los clubes, muy suaves */
.market-hero::before {
    content: "";
    position: absolute;
    inset: 0;
    background:
        radial-gradient(40rem 18rem at 100% 0%, rgb(200 13 13 / 0.16), transparent 70%),
        radial-gradient(30rem 16rem at 0% 100%, rgb(185 10 52 / 0.12), transparent 70%);
    pointer-events: none;
}
@media (prefers-reduced-motion: no-preference) {
    .market-enter-active { transition: opacity 0.3s ease, translate 0.3s ease; }
    .market-enter-from { opacity: 0; translate: 0 8px; }
    .market-leave-active { display: none; }
    .publish-btn svg { transition: rotate 0.3s cubic-bezier(0.34, 1.56, 0.64, 1); }
    .publish-btn:hover svg { rotate: 90deg; }
}
</style>
