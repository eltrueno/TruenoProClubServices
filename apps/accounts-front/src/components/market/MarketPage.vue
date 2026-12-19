<script setup lang="ts">
/**
 * /mercado: el mercado de fichajes de la comunidad, el del Discord (bot ProclubsMarketBot), por su api
 * (`PUBLIC_MARKET_API_URL`). Pestañas jugadores / equipos, filtros y orden (en la URL).
 * Con tu cuenta (sesión + Discord conectado + estar en el servidor): tus anuncios, publicar, editar,
 * renovar y borrar, con las mismas reglas que en Discord (MyListings, MarketForm). Los admins, además,
 * mueven cualquier anuncio de canal (competitivo / no competitivo) y lo borran.
 */
import { computed, onMounted, ref, watch } from "vue"
import { MARKET_API_URL } from "@/config/site"
import { DAYS, MARKET_SORTS, POSITIONS, SECTION_LABEL, filterListings, type MarketData, type MarketFilter, type MarketKind, type MarketSort } from "@/lib/market"
import { useAccount } from "@/composables/useAccount"
import { MarketApiError, marketApi, type MarketMe } from "@/lib/marketApi"
import type { MarketListing, MarketSection } from "@/lib/market"
import { toast } from "@/lib/toast"
import Toaster from "@/components/ui/Toaster.vue"
import MarketCard from "./MarketCard.vue"
import MarketForm from "./MarketForm.vue"
import MyListings from "./MyListings.vue"

const data = ref<MarketData | null>(null)
const loading = ref(true)
const failed = ref(false)

/**
 * `fresh`: tras un cambio, sin cachés por el camino (navegador o Cloudflare): una URL que no se ha
 * pedido nunca. La caché del bot ya se ha vaciado al escribir.
 */
async function load(fresh = false) {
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
watch(filter, (f) => {
    const q = new URLSearchParams()
    if (f.kind === "team") q.set("tipo", "equipos")
    if (f.positions.length) q.set("pos", f.positions.join(","))
    if (f.days.length) q.set("dias", f.days.join(","))
    if (f.section !== "all") q.set("liga", f.section === "competitive" ? "competi" : "nocompeti")
    if (f.verifiedOnly) q.set("verificados", "1")
    if (f.mine) q.set("mios", "1")
    if (f.sort !== "verified") q.set("orden", f.sort)
    if (f.q.trim()) q.set("q", f.q.trim())
    const s = q.toString()
    history.replaceState(history.state, "", `${location.pathname}${s ? `?${s}` : ""}`)
}, { deep: true })

const toggle = (arr: string[], v: string) => { const i = arr.indexOf(v); if (i >= 0) arr.splice(i, 1); else arr.push(v) }
const setKind = (k: MarketKind) => { filter.value.kind = k }
const clearFilters = () => { filter.value = { ...filter.value, positions: [], days: [], section: "all", verifiedOnly: false, mine: false, q: "" } }
const hasFilters = computed(() => { const f = filter.value; return !!(f.positions.length || f.days.length || f.section !== "all" || f.verifiedOnly || f.mine || f.q.trim()) })

// ── Tus anuncios: los de tu Discord (si tu cuenta lo tiene conectado) ──
const { user, isLoggedIn, isPending } = useAccount()
const myDiscordId = computed(() => (user.value as { discordId?: string | null } | null)?.discordId ?? null)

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

const form = ref<InstanceType<typeof MarketForm> | null>(null)
const busyId = ref<string | null>(null)
const refresh = () => Promise.all([load(true), loadMe()])
const errText = (e: unknown) => (e instanceof MarketApiError ? e.message : "Algo ha fallado, prueba otra vez.")

/** Publicar: el que te falte (el de la pestaña en la que estás, si no lo tienes) */
function startCreate(kind?: MarketKind) {
    const has = (k: MarketKind) => !!me.value?.listings.some((l) => l.kind === k)
    const k = kind ?? (!has(filter.value.kind) ? filter.value.kind : !has("player") ? "player" : "team")
    if (has(k)) return toast(k === "player" ? "Ya tienes un anuncio de jugador: edítalo desde «Tus anuncios»." : "Ya tienes una oferta de equipo: edítala desde «Tus anuncios».", "info")
    form.value?.open(k)
}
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
const counts = computed(() => ({ player: all.value.filter((l) => l.kind === "player").length, team: all.value.filter((l) => l.kind === "team").length }))
const shown = computed(() => filterListings(all.value, filter.value, myDiscordId.value))
const myCount = computed(() => (myDiscordId.value ? all.value.filter((l) => l.userId === myDiscordId.value).length : 0))
const verifiedCount = computed(() => all.value.filter((l) => l.kind === filter.value.kind && l.verified).length)
const invite = computed(() => data.value?.discordInvite ?? null)
const totalVerified = computed(() => all.value.filter((l) => l.verified).length)
/** Pestañas (iconos: Heroicons outline) */
const TABS = [
    { kind: "player" as const, label: "Jugadores buscan equipo", short: "Jugadores", icon: "M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z" },
    { kind: "team" as const, label: "Equipos buscan jugadores", short: "Equipos", icon: "M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z" },
]

onMounted(load)
</script>

<template>
    <div class="flex flex-col gap-6">
        <!-- Cabecera: fondo de marca, qué es y cifras -->
        <header class="market-hero relative overflow-hidden rounded-box bg-base-200 shadow-md ring-1 ring-base-content/5 px-4 py-5 sm:p-8">
            <div class="relative flex flex-col lg:flex-row lg:items-end justify-between gap-6">
                <div class="max-w-2xl">
                    <p class="inline-flex items-center gap-2 text-xs font-black uppercase tracking-[0.25em]">
                        <svg class="size-4 text-primary" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M7.5 21 3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 12M21 7.5H7.5" /></svg>
                        <span class="text-brand">Comunidad Casemuro</span>
                    </p>
                    <h1 class="text-3xl lg:text-5xl font-black tracking-tight mt-1">Mercado de fichajes</h1>
                    <p class="text-sm sm:text-base text-base-content/75 mt-2">
                        Jugadores que buscan equipo y equipos que buscan jugadores, del Discord de la comunidad. Se publica y se habla allí; aquí lo ves todo de un vistazo.
                        Los <span class="text-success font-semibold">verificados</span> tienen cuenta con su jugador de EA: sus números son de verdad.
                    </p>
                </div>
                <button v-if="canPost" type="button" class="publish-btn btn btn-primary btn-lg gap-2 w-full sm:w-auto sm:self-start lg:self-auto shadow-lg" @click="startCreate()">
                    <svg class="size-5" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4.5v15m7.5-7.5h-15" /></svg>
                    Publicar mi anuncio
                </button>
                <a v-else-if="invite" :href="invite" target="_blank" rel="noopener" class="publish-btn btn btn-primary btn-lg gap-2 w-full sm:w-auto sm:self-start lg:self-auto shadow-lg">
                    <svg class="size-5" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4.5v15m7.5-7.5h-15" /></svg>
                    Publicar en Discord
                </a>
            </div>
            <!-- Cifras -->
            <dl v-if="data" class="relative mt-6 grid grid-cols-3 gap-2 sm:gap-3 max-w-xl">
                <div class="rounded-field bg-base-100/70 dark:bg-base-300/60 px-3 py-2.5">
                    <dt class="text-[0.65rem] uppercase tracking-widest font-black text-base-content/55">Buscan equipo</dt>
                    <dd class="text-2xl font-black tabular-nums">{{ counts.player }}</dd>
                </div>
                <div class="rounded-field bg-base-100/70 dark:bg-base-300/60 px-3 py-2.5">
                    <dt class="text-[0.65rem] uppercase tracking-widest font-black text-base-content/55">Buscan jugadores</dt>
                    <dd class="text-2xl font-black tabular-nums">{{ counts.team }}</dd>
                </div>
                <div class="rounded-field bg-success/10 px-3 py-2.5">
                    <dt class="text-[0.65rem] uppercase tracking-widest font-black text-success">Verificados</dt>
                    <dd class="text-2xl font-black tabular-nums text-success">{{ totalVerified }}</dd>
                </div>
            </dl>
        </header>

        <!-- Tus anuncios (o qué te falta para tenerlos aquí) -->
        <MyListings v-if="MARKET_API_URL" :me="me" :logged-in="isLoggedIn" :pending="isPending" :me-loading="meLoading" :me-error="meError" :busy-id="busyId"
            @retry="loadMe" @create="startCreate" @edit="startEdit" @renew="renew" @remove="askRemove" />

        <!-- Jugadores / equipos -->
        <div role="tablist" aria-label="Qué buscas" class="grid grid-cols-2 gap-1 rounded-box bg-base-200 p-1 sm:inline-grid sm:self-start">
            <button v-for="t in TABS" :key="t.kind" type="button" role="tab" :aria-selected="filter.kind === t.kind"
                class="btn border-0 gap-2 rounded-field" :class="filter.kind === t.kind ? 'btn-primary shadow' : 'btn-ghost'" @click="setKind(t.kind)">
                <svg class="size-5" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" :d="t.icon" /></svg>
                <span><span class="sm:hidden">{{ t.short }}</span><span class="hidden sm:inline">{{ t.label }}</span></span>
                <span class="badge badge-sm tabular-nums border-0" :class="filter.kind === t.kind ? 'bg-white/20 text-inherit' : 'bg-base-300'">{{ counts[t.kind] }}</span>
            </button>
        </div>

        <!-- Filtros -->
        <!-- Fijos arriba al bajar (en escritorio; en móvil ocuparían media pantalla) -->
        <section class="rounded-box bg-base-200/95 backdrop-blur ring-1 ring-base-content/5 shadow-sm p-4 flex flex-col gap-3 lg:sticky lg:top-3 lg:z-20" aria-label="Filtros">
            <div class="flex flex-wrap items-center gap-3">
                <label class="input input-sm flex-1 min-w-48">
                    <svg class="size-4 opacity-60" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" /></svg>
                    <input v-model="filter.q" type="search" :placeholder="filter.kind === 'player' ? 'Buscar EA ID, nombre o lo que busca' : 'Buscar club, nombre o requisitos'" aria-label="Buscar" />
                </label>
                <div class="join" role="group" aria-label="Liga">
                    <button v-for="s in ([['all', 'Todas'], ['competitive', SECTION_LABEL.competitive], ['casual', SECTION_LABEL.casual]] as const)" :key="s[0]" type="button" class="btn btn-sm join-item"
                        :aria-pressed="filter.section === s[0]" :class="filter.section === s[0] ? 'btn-neutral' : 'btn-ghost bg-base-100'" @click="filter.section = s[0]">{{ s[1] }}</button>
                </div>
                <label class="label cursor-pointer gap-2 text-sm">
                    <input v-model="filter.verifiedOnly" type="checkbox" class="toggle toggle-success toggle-sm" />
                    Solo verificados <span class="text-base-content/60 tabular-nums">({{ verifiedCount }})</span>
                </label>
                <!-- Tus anuncios: con Discord conectado; si no, cómo conseguirlo -->
                <label v-if="myDiscordId" class="label cursor-pointer gap-2 text-sm">
                    <input v-model="filter.mine" type="checkbox" class="toggle toggle-primary toggle-sm" />
                    Mis anuncios <span class="text-base-content/60 tabular-nums">({{ myCount }})</span>
                </label>
                <a v-else-if="isLoggedIn" href="/#conexiones-card" class="link link-hover text-xs text-base-content/70">Conecta Discord para ver los tuyos</a>
                <a v-else-if="!isPending" href="/login?redirect=%2Fmercado" class="link link-hover text-xs text-base-content/70">Entra para ver los tuyos</a>
                <label class="select select-sm w-auto ml-auto">
                    <span class="label text-xs">Orden</span>
                    <select v-model="filter.sort" aria-label="Ordenar">
                        <option v-for="o in MARKET_SORTS" :key="o.value" :value="o.value">{{ o.label }}</option>
                    </select>
                </label>
            </div>
            <div class="flex flex-wrap items-center gap-1.5" role="group" aria-label="Posiciones">
                <span class="text-[0.65rem] uppercase tracking-widest font-black text-base-content/50 mr-1">Posición</span>
                <button v-for="p in POSITIONS" :key="p" type="button" class="btn btn-xs rounded-full" :aria-pressed="filter.positions.includes(p)"
                    :class="filter.positions.includes(p) ? 'btn-primary' : 'btn-ghost bg-base-100'" @click="toggle(filter.positions, p)">{{ p }}</button>
            </div>
            <div class="flex flex-wrap items-center gap-1.5" role="group" aria-label="Días">
                <span class="text-[0.65rem] uppercase tracking-widest font-black text-base-content/50 mr-1">Puede jugar</span>
                <button v-for="d in DAYS" :key="d" type="button" class="btn btn-xs rounded-full" :aria-pressed="filter.days.includes(d)"
                    :class="filter.days.includes(d) ? 'btn-primary' : 'btn-ghost bg-base-100'" @click="toggle(filter.days, d)">{{ d }}</button>
                <button v-if="hasFilters" type="button" class="btn btn-xs btn-link ml-auto" @click="clearFilters">Quitar filtros</button>
            </div>
        </section>

        <!-- Resultados -->
        <div v-if="loading" class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4" aria-busy="true">
            <div v-for="n in 6" :key="n" class="skeleton h-72 rounded-box"></div>
        </div>
        <div v-else-if="failed" role="alert" class="rounded-box bg-base-200 p-8 text-center flex flex-col items-center gap-3">
            <p class="font-black">El mercado no está disponible ahora mismo</p>
            <p class="text-sm text-base-content/70">Los anuncios siguen en el Discord de la comunidad.</p>
            <button v-if="MARKET_API_URL" type="button" class="btn btn-sm" @click="load()">Reintentar</button>
        </div>
        <div v-else-if="!shown.length" class="rounded-box bg-base-200 p-8 text-center flex flex-col items-center gap-3">
            <p class="font-black">{{ filter.mine ? (filter.kind === "player" ? "No tienes anuncios de jugador" : "No tienes anuncios de equipo") : hasFilters ? "Nada con esos filtros" : filter.kind === "player" ? "Ahora mismo nadie busca equipo" : "Ahora mismo ningún equipo busca jugadores" }}</p>
            <button v-if="hasFilters" type="button" class="btn btn-sm" @click="clearFilters">Quitar filtros</button>
            <a v-else-if="invite" :href="invite" target="_blank" rel="noopener" class="btn btn-sm btn-primary">Publica el primero en Discord</a>
        </div>
        <TransitionGroup v-else tag="div" name="market" class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 auto-rows-fr gap-4">
            <MarketCard v-for="l in shown" :key="l.id" :listing="l" :mine="!!myDiscordId && l.userId === myDiscordId && canPost" :admin="isAdmin" :busy="busyId === l.id"
                @edit="startEdit(l)" @remove="askRemove(l)" @move="(to) => move(l, to)" />
        </TransitionGroup>
        <p v-if="data && !loading && !failed" class="text-xs text-base-content/60 text-center">
            {{ shown.length }} de {{ filter.kind === "player" ? counts.player : counts.team }} anuncios · se actualiza cada medio minuto
        </p>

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
