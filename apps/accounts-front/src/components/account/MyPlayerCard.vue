<script setup lang="ts">
/**
 * Mi jugador, de todos los clubes a la vez. El vínculo (`link`, usePlayerLink) lo carga AccountPage: sin jugador ni
 * solicitud, arriba del todo salen los primeros pasos (FirstStepsCard) y esta solo si se han cerrado.
 * Se pide en la bienvenida (/bienvenida); las solicitudes las aprueba un admin desde /admin.
 */
import { computed, onMounted, ref, watch } from "vue"
import ClubCrest from "../admin/ClubCrest.vue"
import { lookOf, type IPlayerProfile } from "@trueno-proclub-services/shared"
import type { ClubLink } from "@/config/site"
import { clubApi } from "@/lib/api"
import { totalsOf, welcomePath } from "@/lib/welcome"
import { useRanking } from "@/composables/useRanking"
import type { usePlayerLink } from "@/composables/usePlayerLink"
import LevelAvatar from "@trueno-proclub-services/ui/levels/LevelAvatar.vue"
import PlayerPhoto from "../admin/PlayerPhoto.vue"

const props = defineProps<{ link: ReturnType<typeof usePlayerLink> }>()
const { state, mine, linked, request, visibility, busy, errorText, cancelRequest } = props.link

const monthYear = new Intl.DateTimeFormat("es-ES", { month: "long", year: "numeric" })
const gamesText = (n: number) => `${n} ${n === 1 ? "partido" : "partidos"}`

/** Su marco, su fondo y su título */
const { players, load: loadRanking } = useRanking()
onMounted(() => loadRanking())
const look = computed(() => {
    const row = players.value.find((p) => p.playerId === linked.value?.playerId)
    return row ? lookOf(row.total, row.style) : null
})

/** Su ficha en cada club (partidos y posición); si una no se ha podido cargar, ese club sale sin números */
const profiles = ref<Record<string, IPlayerProfile>>({})
const isHidden = computed(() => !!visibility.value?.hidden)
watch([mine, isHidden], async ([list]) => {
    const results = await Promise.allSettled(list.map(({ club, member }) => clubApi(club).profile(member.playerId)))
    profiles.value = Object.fromEntries(results.flatMap((r, i) => (r.status === "fulfilled" ? [[list[i]!.club.id, r.value]] : [])))
}, { immediate: true })
const memberships = computed(() => mine.value.map((m) => {
    const profile = profiles.value[m.club.id]
    return { ...m, games: profile ? totalsOf([profile]).games : null }
}))
/** Sumando todos sus clubes */
const totals = computed(() => totalsOf(Object.values(profiles.value)))
/** Desde cuándo existe el jugador (el primer club en que apareció) */
const since = computed(() => {
    const dates = mine.value.map((m) => new Date(m.member.createdAt ?? "").getTime()).filter(Number.isFinite)
    return dates.length ? monthYear.format(new Date(Math.min(...dates))) : null
})
const summary = computed(() => [
    totals.value.position,
    totals.value.games > 0 ? gamesText(totals.value.games) : null,
    since.value ? `desde ${since.value}` : null,
].filter(Boolean).join(" · "))

const playerUrl = (club: ClubLink, playerId: string) => `${club.webUrl}/jugador?id=${encodeURIComponent(playerId)}`
</script>

<template>
    <section id="mi-jugador" tabindex="-1" class="focus:outline-none rounded-box bg-base-200 shadow-md p-4 sm:p-6 scroll-mt-20 sm:scroll-mt-6" aria-labelledby="mi-jugador-title">
        <h2 id="mi-jugador-title" class="text-xs font-black text-base-content/75 mb-5 uppercase tracking-widest">Mi jugador</h2>

        <div v-if="state === 'loading'" class="flex items-center gap-3">
            <div class="skeleton w-12 h-14 rounded-lg shrink-0"></div>
            <div class="flex-1 space-y-2">
                <div class="skeleton h-4 w-32"></div>
                <div class="skeleton h-3 w-48"></div>
            </div>
        </div>

        <div v-else-if="state === 'error'" role="alert" class="alert alert-warning alert-soft text-sm">
            No podemos consultar las plantillas de los clubes ahora mismo. Inténtalo en un rato.
        </div>

        <!-- Vinculado: quién es, y una fila por club con su ficha -->
        <div v-else-if="linked">
            <div class="flex items-center gap-3">
                <LevelAvatar :src="linked.imageUrl" :look="look" class="size-18" />
                <div class="min-w-0 flex-1">
                    <p class="font-bold flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span class="truncate">{{ linked.playerName }}</span>
                        <span class="badge badge-xs badge-success badge-soft">Vinculado</span>
                        <span v-if="isHidden" class="badge badge-xs badge-warning badge-soft">Oculto en las webs</span>
                    </p>
                    <p v-if="look?.title" class="text-sm font-bold">{{ look.title.name }}</p>
                    <p v-if="summary" class="text-xs text-base-content/75 mt-0.5">{{ summary }}</p>
                </div>
                <a href="/perfil" class="btn btn-sm btn-primary font-bold max-sm:hidden">Editar perfil</a>
            </div>
            <a href="/perfil" class="btn btn-primary btn-block font-bold mt-4 sm:hidden">Editar perfil</a>

            <!-- Oculto no tiene ficha a la que ir -->
            <ul v-if="!isHidden" class="mt-4 divide-y divide-base-content/10 rounded-box border border-base-content/10 bg-base-100 overflow-hidden">
                <li v-for="m in memberships" :key="m.club.id">
                    <a :href="playerUrl(m.club, m.member.playerId)" class="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-primary/5">
                        <ClubCrest :club="m.club" class="size-6 shrink-0" />
                        <span class="min-w-0 flex-1">
                            <span class="block font-bold text-sm truncate">{{ m.club.name }}</span>
                            <span v-if="m.games !== null" class="block text-xs text-base-content/75">{{ gamesText(m.games) }}</span>
                        </span>
                        <span class="text-xs font-bold text-base-content/75 group-hover:text-primary flex items-center gap-1">
                            Ver ficha
                            <svg class="size-3.5 transition-transform group-hover:translate-x-0.5" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24" aria-hidden="true">
                                <path stroke-linecap="round" stroke-linejoin="round" d="m9 5 7 7-7 7" />
                            </svg>
                        </span>
                    </a>
                </li>
            </ul>
        </div>

        <!-- Solicitud pendiente -->
        <div v-else-if="request" class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div class="flex items-center gap-3">
                <PlayerPhoto size="md" />
                <div>
                    <p class="font-bold">{{ request.playerName }}</p>
                    <p class="text-xs text-base-content/75 mt-0.5"><span class="badge badge-warning badge-xs mr-1"></span>Solicitud pendiente de que un admin la apruebe</p>
                </div>
            </div>
            <button class="btn btn-sm btn-outline font-bold" :disabled="busy" @click="cancelRequest">
                <span v-if="busy" class="loading loading-spinner loading-xs"></span>
                Cancelar solicitud
            </button>
        </div>

        <!-- Sin vincular (y con la tarjeta de arriba cerrada) -->
        <div v-else class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <p class="text-sm text-base-content/75">Aún no tienes ningún jugador vinculado.</p>
            <a :href="welcomePath()" class="btn btn-sm font-bold">Vincular mi jugador</a>
        </div>

        <p v-if="errorText" class="text-xs text-error mt-2">{{ errorText }}</p>
    </section>
</template>
