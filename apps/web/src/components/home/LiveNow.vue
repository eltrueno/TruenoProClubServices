<script setup lang="ts">
/**
 * Portada mientras hay directo en Twitch (useStream): qué se está viendo y cómo va el club en este directo
 * (partidos, balance y quién ha jugado). Sin directo no pinta nada.
 * EA publica cada partido al acabar: aquí no se sabe quién está jugando ahora mismo, solo quién ha jugado.
 * El reproductor de Twitch pesa mucho: no se carga hasta que se pulsa la miniatura.
 */
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue"
import type { IStreamInfo } from "@trueno-proclub-services/shared"
import { CLUB } from "@/config/club"
import { useStream } from "@/composables/useStream"
import { useMatches } from "@/composables/useMatches"
import { useMembers } from "@/composables/useMembers"
import { accountsUrl } from "@/lib/accounts"
import { routes } from "@/lib/query"
import { streamSession, streamTime } from "@/lib/streamSession"
import PlayerFace from "@/components/player/PlayerFace.vue"
import BellIcon from "@/icons/bell.svg?component"
import TwitchIcon from "@trueno-proclub-services/ui/icons/twitch.svg?component"

const MAX_MATCHES = 6
const MAX_PLAYERS = 12

const { stream } = useStream()
const playing = ref(false)
/** Si acaba mientras se ve aquí, la tarjeta no desaparece de golpe con el reproductor puesto */
const last = shallowRef<IStreamInfo | null>(null)
watch(stream, (s) => { if (s) last.value = s }, { immediate: true })
const shown = computed(() => stream.value ?? (playing.value ? last.value : null))

const now = ref(Date.now())
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => { timer = setInterval(() => { now.value = Date.now() }, 30_000) })
onBeforeUnmount(() => clearInterval(timer))

// ── El club en este directo ──
const { longest, recentLoading, recentHasError, loadRecent, loadLong } = useMatches()
const { memberFor } = useMembers()
const session = computed(() => (shown.value ? streamSession(longest.value, shown.value.startedAt) : null))
watch(() => shown.value?.id, (id) => { if (id) void loadRecent() }, { immediate: true })
// Todos los que hay cargados son de este directo: puede haber más
watch(() => !!session.value?.matches.length && session.value.matches.length === longest.value.length, (short) => { if (short) void loadLong() })
const players = computed(() => session.value?.players.slice(0, MAX_PLAYERS) ?? [])
const morePlayers = computed(() => (session.value?.players.length ?? 0) - players.value.length)
const moreMatches = computed(() => Math.max(0, (session.value?.matches.length ?? 0) - MAX_MATCHES))

const RESULT = {
    win: { letter: "V", label: "Victoria", tile: "bg-success text-success-content" },
    loose: { letter: "D", label: "Derrota", tile: "bg-error text-error-content" },
    tie: { letter: "E", label: "Empate", tile: "bg-base-content/70 text-base-100" },
} as const
const VOID = { letter: "N", label: "Nulo", tile: "bg-base-content/20 text-base-content" }
const resultOf = (m: { voided?: boolean; result: keyof typeof RESULT }) => (m.voided ? VOID : RESULT[m.result] ?? RESULT.tie)

// ── Lo que se ve ──
const thumbError = ref(false)
/** Twitch la cambia cada pocos minutos con la misma URL: se pide otra cada 5 */
const thumb = computed(() => {
    const t = shown.value?.thumbnail
    return t && !thumbError.value ? `${t.replace("{width}", "640").replace("{height}", "360")}?t=${Math.floor(now.value / 300_000)}` : null
})
const player = computed(() => {
    if (!shown.value) return ""
    const q = new URLSearchParams({ channel: shown.value.login, parent: location.hostname, autoplay: "true" })
    return `https://player.twitch.tv/?${q}`
})
const viewers = computed(() => (shown.value?.viewers ?? 0).toLocaleString("es-ES"))
</script>

<template>
    <section v-if="shown" id="directo" class="live-now glass-card w-full max-w-3xl mx-auto mb-4 sm:mb-6 rounded-3xl overflow-hidden text-left scroll-mt-24" :aria-label="`${shown.name} está en directo en Twitch`">
        <iframe v-if="playing" :src="player" class="block w-full aspect-video bg-black" title="Directo de Twitch" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe>

        <div class="p-4 sm:p-6 grid gap-4 sm:gap-6" :class="{ 'sm:grid-cols-[17rem_1fr] sm:items-center': !playing }">
            <button v-if="!playing" type="button" class="thumb group relative block w-full aspect-video rounded-2xl overflow-hidden bg-black cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" @click="playing = true">
                <img v-if="thumb" :src="thumb" alt="" width="640" height="360" decoding="async" class="size-full object-cover" @error="thumbError = true" />
                <span class="absolute inset-0 grid place-items-center bg-black/25 transition-colors group-hover:bg-black/10">
                    <span class="grid place-items-center size-14 rounded-full bg-red-600 text-white shadow-lg transition-transform group-hover:scale-110">
                        <svg class="size-6 translate-x-0.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15a1 1 0 0 0 1.52.85l12-7.5a1 1 0 0 0 0-1.7l-12-7.5A1 1 0 0 0 7 4.5Z" /></svg>
                    </span>
                </span>
                <span class="sr-only">Ver el directo aquí</span>
            </button>

            <div class="min-w-0">
                <p class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-base-content/75">
                    <span class="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-2.5 py-1 text-xs font-black uppercase tracking-widest text-white">
                        <span class="live-dot size-2 rounded-full bg-white" aria-hidden="true"></span>{{ stream ? "En directo" : "Ha acabado" }}
                    </span>
                    <template v-if="stream">
                        <span><b class="text-base-content tabular-nums">{{ viewers }}</b> viéndolo</span>
                        <span class="tabular-nums">{{ streamTime(shown.startedAt, now) }}</span>
                    </template>
                </p>
                <h2 class="mt-2.5 text-lg sm:text-xl font-black leading-tight line-clamp-2 break-words">{{ shown.title || `${shown.name} está en directo` }}</h2>
                <p class="mt-1 text-sm text-base-content/75 truncate">{{ shown.name }}<template v-if="shown.game"> · {{ shown.game }}</template></p>
                <div class="mt-4 flex flex-wrap gap-2">
                    <a :href="shown.url" target="_blank" rel="noopener" class="btn btn-sm border-none bg-[#9146ff] text-white hover:bg-[#7d2df0] rounded-xl font-bold"><TwitchIcon class="size-4" aria-hidden="true" />Ver en Twitch</a>
                    <a :href="accountsUrl('notificaciones')" class="btn btn-sm btn-ghost rounded-xl font-bold"><BellIcon class="size-4" aria-hidden="true" />Avísame del próximo</a>
                </div>
                <p v-if="!playing" class="mt-3 text-xs text-base-content/75">Si lo ves aquí, se carga el reproductor de Twitch, que puede usar sus cookies.</p>
            </div>
        </div>

        <!-- El club en este directo. No está hasta tener los partidos: nada que enseñar todavía -->
        <div v-if="session && !recentHasError" class="border-t border-base-content/10 px-4 sm:px-6 py-4 sm:py-5">
            <div v-if="recentLoading && !longest.length" class="skeleton h-6 w-56" aria-busy="true"></div>
            <p v-else-if="!session.matches.length" class="text-sm text-base-content/75">Todavía no ha acabado ningún partido del {{ CLUB.name }} en este directo.</p>
            <template v-else>
                <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <h3 class="font-black">{{ CLUB.name }} en este directo</h3>
                    <p class="text-sm tabular-nums text-base-content/75">
                        <b class="text-base-content">{{ session.wins }}</b> V · <b class="text-base-content">{{ session.ties }}</b> E · <b class="text-base-content">{{ session.losses }}</b> D
                        <span class="ml-2">Goles <b class="text-base-content">{{ session.goalsFor }}–{{ session.goalsAgainst }}</b></span>
                    </p>
                </div>

                <ul class="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-2">
                    <li v-for="m in session.matches.slice(0, MAX_MATCHES)" :key="m.matchId" class="min-w-0">
                        <a :href="routes.match(m.matchId)" class="flex items-center gap-2 min-h-11 rounded-xl bg-base-content/5 px-2 hover:bg-base-content/10 transition-colors">
                            <span class="size-7 shrink-0 rounded-md grid place-items-center text-xs font-black" :class="resultOf(m).tile" :aria-label="resultOf(m).label">{{ resultOf(m).letter }}</span>
                            <span class="font-black tabular-nums shrink-0">{{ m.ourClub.matchStats.goals }}–{{ m.opponentClub.matchStats.goals }}</span>
                            <span class="truncate text-sm text-base-content/75">{{ m.opponentClub.name }}</span>
                        </a>
                    </li>
                </ul>
                <a v-if="moreMatches" href="/partidos" class="mt-2 inline-block link text-sm">{{ moreMatches === 1 ? "Y 1 partido más" : `Y ${moreMatches} partidos más` }}</a>

                <template v-if="players.length">
                    <h3 class="mt-5 text-sm font-bold text-base-content/75">Han jugado</h3>
                    <!-- En móvil, una fila que se desliza: en varias, el marcador quedaba muy abajo -->
                    <ul class="mt-2 flex gap-x-2 gap-y-3 sm:flex-wrap max-sm:overflow-x-auto max-sm:-mx-4 max-sm:px-4 max-sm:pb-1">
                        <li v-for="p in players" :key="p.playerId" class="shrink-0">
                            <a :href="routes.player(p.playerId)" class="group block w-16 text-center" :title="`${p.name}: ${p.matches} ${p.matches === 1 ? 'partido' : 'partidos'}, ${p.goals} G, ${p.assists} A`">
                                <PlayerFace :player-id="p.playerId" class="size-12 mx-auto" />
                                <span class="mt-1 block truncate text-xs font-semibold group-hover:text-primary transition-colors">{{ memberFor(p.playerId)?.playerName ?? p.name }}</span>
                            </a>
                        </li>
                        <li v-if="morePlayers > 0" class="w-16 shrink-0 grid place-items-center text-sm font-bold text-base-content/75">+{{ morePlayers }}</li>
                    </ul>
                </template>
            </template>
        </div>
    </section>
</template>

<style scoped>
@media (prefers-reduced-motion: no-preference) {
    .live-now { animation: live-in 0.5s cubic-bezier(0.22, 1, 0.36, 1) backwards; }
    /* Solo opacidad de un punto, y solo con efectos completos: una animación sin fin es una capa más */
    :root[data-fx="full"] .live-dot { animation: live-dot 1.6s ease-in-out infinite; }
}
@keyframes live-in { from { opacity: 0; translate: 0 -0.75rem; } }
@keyframes live-dot { 50% { opacity: 0.35; } }
</style>
