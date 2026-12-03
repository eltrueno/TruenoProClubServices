<script setup lang="ts">
/**
 * /mercado: el mercado de fichajes de la comunidad, el del Discord (bot ProclubsMarketBot). Solo se
 * lee su api pública (`GET {PUBLIC_MARKET_API_URL}/listings`, cacheada 30 s allí); publicar y hablar
 * se hace en Discord. Pestañas jugadores / equipos y filtros (posición, día, competi, verificados,
 * texto) que quedan en la URL para poder compartirla.
 */
import { computed, onMounted, ref, watch } from "vue"
import { MARKET_API_URL } from "@/config/site"
import { DAYS, POSITIONS, filterListings, type MarketData, type MarketFilter, type MarketKind } from "@/lib/market"
import MarketCard from "./MarketCard.vue"

const data = ref<MarketData | null>(null)
const loading = ref(true)
const failed = ref(false)

async function load() {
    if (!MARKET_API_URL) { loading.value = false; failed.value = true; return }
    loading.value = true
    failed.value = false
    try {
        const r = await fetch(`${MARKET_API_URL}/listings`)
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
    q: params.get("q") ?? "",
})
watch(filter, (f) => {
    const q = new URLSearchParams()
    if (f.kind === "team") q.set("tipo", "equipos")
    if (f.positions.length) q.set("pos", f.positions.join(","))
    if (f.days.length) q.set("dias", f.days.join(","))
    if (f.section !== "all") q.set("liga", f.section === "competitive" ? "competi" : "nocompeti")
    if (f.verifiedOnly) q.set("verificados", "1")
    if (f.q.trim()) q.set("q", f.q.trim())
    const s = q.toString()
    history.replaceState(history.state, "", `${location.pathname}${s ? `?${s}` : ""}`)
}, { deep: true })

const toggle = (arr: string[], v: string) => { const i = arr.indexOf(v); if (i >= 0) arr.splice(i, 1); else arr.push(v) }
const setKind = (k: MarketKind) => { filter.value.kind = k }
const clearFilters = () => { filter.value = { ...filter.value, positions: [], days: [], section: "all", verifiedOnly: false, q: "" } }
const hasFilters = computed(() => { const f = filter.value; return !!(f.positions.length || f.days.length || f.section !== "all" || f.verifiedOnly || f.q.trim()) })

const all = computed(() => data.value?.listings ?? [])
const counts = computed(() => ({ player: all.value.filter((l) => l.kind === "player").length, team: all.value.filter((l) => l.kind === "team").length }))
const shown = computed(() => filterListings(all.value, filter.value))
const verifiedCount = computed(() => all.value.filter((l) => l.kind === filter.value.kind && l.verified).length)
const invite = computed(() => data.value?.discordInvite ?? null)

onMounted(load)
</script>

<template>
    <div class="flex flex-col gap-6">
        <!-- Cabecera -->
        <header class="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
                <p class="text-xs font-black uppercase tracking-[0.25em] text-brand">Comunidad Casemuro</p>
                <h1 class="text-3xl lg:text-4xl font-black tracking-tight">Mercado de fichajes</h1>
                <p class="text-sm text-base-content/75 mt-1 max-w-2xl">
                    Jugadores que buscan equipo y equipos que buscan jugadores, del Discord de la comunidad. Los anuncios se publican y se habla de ellos allí;
                    los <span class="text-success font-semibold">verificados</span> tienen cuenta aquí con su jugador de EA, y se ven sus números de verdad.
                </p>
            </div>
            <a v-if="invite" :href="invite" target="_blank" rel="noopener" class="btn btn-primary gap-2 self-start md:self-auto">
                <svg class="size-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4.5v15m7.5-7.5h-15" /></svg>
                Publicar mi anuncio
            </a>
        </header>

        <!-- Jugadores / equipos -->
        <div role="tablist" aria-label="Qué buscas" class="join grid grid-cols-2 sm:inline-grid sm:self-start">
            <button type="button" role="tab" :aria-selected="filter.kind === 'player'" class="btn join-item gap-2" :class="filter.kind === 'player' ? 'btn-primary' : 'btn-ghost bg-base-200'" @click="setKind('player')">
                <span><span class="sm:hidden">Jugadores</span><span class="hidden sm:inline">Jugadores buscan equipo</span></span> <span class="badge badge-sm tabular-nums" :class="filter.kind === 'player' ? 'bg-white/20 border-0 text-inherit' : ''">{{ counts.player }}</span>
            </button>
            <button type="button" role="tab" :aria-selected="filter.kind === 'team'" class="btn join-item gap-2" :class="filter.kind === 'team' ? 'btn-primary' : 'btn-ghost bg-base-200'" @click="setKind('team')">
                <span><span class="sm:hidden">Equipos</span><span class="hidden sm:inline">Equipos buscan jugadores</span></span> <span class="badge badge-sm tabular-nums" :class="filter.kind === 'team' ? 'bg-white/20 border-0 text-inherit' : ''">{{ counts.team }}</span>
            </button>
        </div>

        <!-- Filtros -->
        <section class="rounded-box bg-base-200 p-4 flex flex-col gap-3" aria-label="Filtros">
            <div class="flex flex-wrap items-center gap-3">
                <label class="input input-sm flex-1 min-w-48">
                    <svg class="size-4 opacity-60" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" /></svg>
                    <input v-model="filter.q" type="search" :placeholder="filter.kind === 'player' ? 'Buscar EA ID, nombre o lo que busca' : 'Buscar club, nombre o requisitos'" aria-label="Buscar" />
                </label>
                <div class="join" role="group" aria-label="Liga">
                    <button v-for="s in ([['all', 'Todas'], ['competitive', 'Competi'], ['casual', 'No competi']] as const)" :key="s[0]" type="button" class="btn btn-sm join-item"
                        :aria-pressed="filter.section === s[0]" :class="filter.section === s[0] ? 'btn-neutral' : 'btn-ghost bg-base-100'" @click="filter.section = s[0]">{{ s[1] }}</button>
                </div>
                <label class="label cursor-pointer gap-2 text-sm">
                    <input v-model="filter.verifiedOnly" type="checkbox" class="toggle toggle-success toggle-sm" />
                    Solo verificados <span class="text-base-content/60 tabular-nums">({{ verifiedCount }})</span>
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
            <button v-if="MARKET_API_URL" type="button" class="btn btn-sm" @click="load">Reintentar</button>
        </div>
        <div v-else-if="!shown.length" class="rounded-box bg-base-200 p-8 text-center flex flex-col items-center gap-3">
            <p class="font-black">{{ hasFilters ? "Nada con esos filtros" : filter.kind === "player" ? "Ahora mismo nadie busca equipo" : "Ahora mismo ningún equipo busca jugadores" }}</p>
            <button v-if="hasFilters" type="button" class="btn btn-sm" @click="clearFilters">Quitar filtros</button>
            <a v-else-if="invite" :href="invite" target="_blank" rel="noopener" class="btn btn-sm btn-primary">Publica el primero en Discord</a>
        </div>
        <TransitionGroup v-else tag="div" name="market" class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">
            <MarketCard v-for="l in shown" :key="l.id" :listing="l" />
        </TransitionGroup>
        <p v-if="data && !loading && !failed" class="text-xs text-base-content/60 text-center">
            {{ shown.length }} de {{ filter.kind === "player" ? counts.player : counts.team }} anuncios · se actualiza cada medio minuto
        </p>
    </div>
</template>

<style scoped>
@media (prefers-reduced-motion: no-preference) {
    .market-enter-active { transition: opacity 0.3s ease, translate 0.3s ease; }
    .market-enter-from { opacity: 0; translate: 0 8px; }
    .market-leave-active { display: none; }
}
</style>
