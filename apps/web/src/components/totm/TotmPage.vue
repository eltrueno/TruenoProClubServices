<script setup lang="ts">
/**
 * /totm: el once del mes de los derbis, el marcador entre los dos clubes y la cara B. `?mes=2027-01` abre uno; sin nada, el
 * último publicado o, si aún no hay, el de ahora, del que solo se ve un adelanto. Es el mismo en la web de todos los clubes (shared/totm.ts).
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue"
import { TOTM, isTotmPeriod, monthWord, periodName, totmName } from "@trueno-proclub-services/shared"
import EmptyState from "@/components/ui/EmptyState.vue"
import LiveViewers from "@/components/ui/LiveViewers.vue"
import ShareButton from "@/components/ui/ShareButton.vue"
import { spreadLoad } from "@/composables/cachedResource"
import { useAuth } from "@/composables/useAuth"
import { onLiveEvent } from "@/composables/useLiveEvents"
import { useTotm, useTotmOf } from "@/composables/useTotm"
import { CLUB } from "@/config/club"
import { getQueryParam, setQueryParams, shareUrls } from "@/lib/query"
import TotmHelp from "./TotmHelp.vue"
import TotmJokes from "./TotmJokes.vue"
import TotmPitch from "./TotmPitch.vue"
import TotmPlayer from "./TotmPlayer.vue"
import TotmScoreboard from "./TotmScoreboard.vue"
import TotmTease from "./TotmTease.vue"

const { data, loaded, hasError, load } = useTotm()
const { isLoggedIn, myPlayerId, loadMyMember } = useAuth()
watch(isLoggedIn, (logged) => { if (logged) void loadMyMember() }, { immediate: true })
let off: (() => void) | null = null
let wait: ReturnType<typeof setTimeout> | undefined
/** El api guarda la respuesta 30 s: antes podría dar la de antes de publicarse */
const API_CACHE = 31_000
onMounted(() => {
    void load()
    off = onLiveEvent((e) => {
        if (e.type !== "totm.new" || e.club !== CLUB.id) return
        clearTimeout(wait)
        wait = setTimeout(() => spreadLoad(() => load(true, true)), API_CACHE)
    })
})
onBeforeUnmount(() => { off?.(); clearTimeout(wait) })

const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
const asked = getQueryParam("mes")
/** El mes que se ha elegido; null: el que toque */
const chosen = ref(isTotmPeriod(asked) ? asked : null)
const months = computed(() => (data.value ? [data.value.now.period, ...data.value.months.map((m) => m.period)] : []))
const fallback = computed(() => data.value?.latest?.period ?? data.value?.now.period ?? null)
const period = computed(() => (chosen.value && months.value.includes(chosen.value) ? chosen.value : fallback.value))
function open(p: string) {
    chosen.value = p
    setQueryParams({ mes: p === fallback.value ? null : p })
}

/** Ni el último ni el de ahora: se pide aparte */
const old = computed(() => (data.value && period.value && period.value !== data.value.latest?.period && period.value !== data.value.now.period ? useTotmOf(period.value) : null))
watch(old, (r) => { void r?.load() }, { immediate: true })
const totm = computed(() => (old.value ? old.value.data.value : period.value === data.value?.latest?.period ? data.value!.latest : data.value?.now.totm ?? null))
const failed = computed(() => hasError.value || !!old.value?.hasError.value)
const retry = () => { void load(true); void old.value?.load(true) }

const provisional = computed(() => !!totm.value && !totm.value.closedAt)
const zone = { timeZone: "Europe/Madrid" } as const
const dayOf = (iso: string) => new Date(iso).toLocaleDateString("es-ES", { day: "numeric", month: "long", ...zone })
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("es-ES", { hour: "numeric", minute: "2-digit", ...zone })
const status = computed(() => {
    if (!data.value || !totm.value) return ""
    if (totm.value.closedAt) return `Publicado el ${dayOf(totm.value.closedAt)}.`
    return `El once sale el ${dayOf(data.value.now.closesAt)} a las ${timeOf(data.value.now.closesAt)}. Hasta entonces puede cambiar con cada derbi.`
})
const missing = computed(() => Math.max(0, TOTM.minMatches - (totm.value?.matches.length ?? 0)))

/** El jugador elegido: por defecto, tú si estás en el once; si no, la estrella. En el adelanto, nadie hasta que se toque */
const picked = ref<string | null>(null)
watch(period, () => { picked.value = null })
const selected = computed(() => {
    const eleven = totm.value?.eleven ?? []
    return [picked.value, myPlayerId.value, totm.value?.star].map((id) => eleven.find((p) => p.playerId === id)).find(Boolean) ?? (provisional.value ? null : eleven[0]) ?? null
})
const card = ref<HTMLElement | null>(null)
async function select(playerId: string) {
    picked.value = playerId
    await nextTick()
    // En el móvil la tarjeta queda debajo del campo: que se vea lo que ha cambiado
    card.value?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })
}
</script>

<template>
    <EmptyState v-if="failed" icon="trophy" title="No se ha podido cargar el TOTM" text="Inténtalo en un rato.">
        <button type="button" class="btn btn-primary rounded-xl" @click="retry">Reintentar</button>
    </EmptyState>
    <div v-else class="flex flex-col gap-10 lg:gap-14">
        <div class="flex flex-col gap-5">
            <div v-if="months.length > 1" role="group" aria-label="Qué mes ver" class="months flex gap-1.5 overflow-x-auto max-sm:-mx-2 max-sm:px-2 py-1">
                <button v-for="m in months" :key="m" type="button" class="btn btn-sm h-11 sm:h-9 rounded-xl shrink-0 font-bold border-0" :class="period === m ? 'btn-primary' : 'bg-base-200 hover:bg-base-300'" :aria-pressed="period === m" @click="open(m)">{{ m === data!.now.period ? `${capital(monthWord(m))}, en juego` : capital(periodName(m)) }}</button>
            </div>
            <div class="min-h-14 flex items-start justify-between gap-3">
                <div class="min-w-0">
                    <h2 class="text-2xl lg:text-3xl font-black tracking-tight">{{ period ? (provisional ? `Así va ${monthWord(period)}` : capital(periodName(period))) : " " }}</h2>
                    <p v-if="totm" class="text-sm text-base-content/75 mt-1">{{ status }}<LiveViewers topic="totm" label="TOTM del derbi" sep /></p>
                    <p v-if="data?.counting" class="text-sm font-semibold mt-1">El de {{ monthWord(data.counting) }} se está calculando: sale en unos minutos.</p>
                </div>
                <ShareButton v-if="totm && (provisional || totm.eleven.length)" :url="shareUrls.totm(totm.period)" :title="totmName(totm.period)" />
            </div>

            <div class="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:grid-rows-[auto_1fr] gap-4 lg:gap-6 items-start">
                <template v-if="!loaded || !totm">
                    <div class="skeleton h-52 rounded-box lg:col-start-2"></div>
                    <div class="skeleton aspect-[68/80] rounded-3xl lg:row-span-2 lg:row-start-1"></div>
                </template>
                <template v-else>
                    <TotmScoreboard class="lg:col-start-2" :totm="totm" />
                    <TotmPitch class="lg:row-span-2 lg:row-start-1" :eleven="totm.eleven" :star="totm.star" :selected="selected?.playerId ?? null" :my-id="myPlayerId" :secret="totm.secret" @select="select">
                        <template v-if="!totm.eleven.length && !totm.secret" #default>
                            <p class="text-lg font-black leading-tight">{{ provisional && !missing ? "Aún no hay once" : provisional ? `${missing === 1 ? "Falta 1 derbi" : `Faltan ${missing} derbis`} para que haya once` : "Este mes no hubo once" }}</p>
                            <p class="mt-1 text-sm text-base-content/75">{{ provisional && !missing ? `Nadie ha jugado todavía ${totm.minGames} derbis en el mismo puesto.` : `Hacen falta ${TOTM.minMatches} en el mes, para que no salga con dos buenas tardes.` }}</p>
                        </template>
                    </TotmPitch>
                    <div v-if="selected || totm.secret" ref="card" class="lg:col-start-2 scroll-my-4 flex flex-col gap-4 lg:gap-6">
                        <TotmTease v-if="totm.secret" class="max-lg:order-last" :closes-at="data!.now.closesAt" :shown="totm.eleven.length" />
                        <TotmPlayer v-if="selected" :pick="selected" :star="selected.playerId === totm.star" :you="selected.playerId === myPlayerId" />
                    </div>
                </template>
            </div>
        </div>

        <TotmJokes v-if="totm?.jokes.length" :jokes="totm.jokes" />
        <TotmHelp v-if="totm" :min-games="totm.minGames" :matches="totm.matches.length" />
    </div>
</template>

<style scoped>
.months { scrollbar-width: none; overscroll-behavior-x: contain; }
</style>
