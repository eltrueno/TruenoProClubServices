<script setup lang="ts">
/**
 * Carta de un jugador en la plantilla: la foto llena la carta; arriba a la derecha, por delante de la
 * foto (detrás no se leía), el dato por el que se ordena con su etiqueta; abajo, el nombre, la posición y otros cuatro datos, y al pasar
 * el ratón una fila más. Los tres primeros llevan el puesto grande en oro, plata o bronce.
 * Parallax sutil con Atropos (sin él con el dedo o con prefers-reduced-motion).
 */
import { fullEffects } from "@/lib/fx"
import { computed, onBeforeUnmount, onMounted, ref } from "vue"
import "atropos/css"
import type { SquadPlayer, SquadSort } from "@/lib/squad"
import { backgroundUrl, levelArtUrl } from "@trueno-proclub-services/shared"
import PlayerTitle from "@trueno-proclub-services/ui/levels/PlayerTitle.vue"
import { useRanking } from "@/composables/useRanking"
import { formatStat, sortByKey } from "@/lib/squad"
import { playerImage, onPlayerImageError } from "@trueno-proclub-services/ui/lib/playerImage"
import { routes } from "@/lib/query"

const props = defineProps<{
    player: SquadPlayer
    /** puesto en el orden actual (1, 2, 3…) */
    rank: number
    sort: SquadSort
    /** 0, 1 o 2 si va en el podio (oro, plata, bronce); null si no */
    medal: 0 | 1 | 2 | null
    /** es el jugador de la cuenta con sesión */
    mine: boolean
}>()

const SHORT: Record<string, string> = { goalkeeper: "POR", defender: "DEF", midfielder: "MED", forward: "DEL" }
const MEDAL_CLASS = ["rank-gold", "rank-silver", "rank-bronze"]

const s = computed(() => props.player.stats)
const big = computed(() => formatStat(props.sort, props.sort.value(s.value, props.player.points ?? 0)))
/** Su marco, su fondo y su título (la plantilla ya ha pedido el ranking) */
const { lookOf } = useRanking()
const look = computed(() => lookOf(props.player.member.playerId))

// Los cuatro datos de abajo: los de siempre menos el que ya sale en grande
const bottomStats = computed(() =>
    [
        { key: "partidos", label: "PJ" },
        { key: "goles", label: "Goles" },
        { key: "asistencias", label: "Asist." },
        { key: "victorias", label: "Vict." },
        { key: "mvp", label: "MVP" },
    ]
        .filter((x) => x.key !== props.sort.key)
        .slice(0, 4)
        .map((x) => {
            const sort = sortByKey(x.key)
            return { label: x.label, value: formatStat(sort, sort.value(s.value, 0)) }
        }))

const perGame = (n: number) => (s.value.gamesPlayed ? n / s.value.gamesPlayed : 0).toLocaleString("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 })

// ── Atropos ──
const root = ref<HTMLElement | null>(null)
let atropos: { destroy: () => void } | null = null
onMounted(async () => {
    // Solo con ratón: en táctil no gira (rotateTouch: false) y aun así montaría capas 3D en cada carta
    if (!root.value || !fullEffects() || !matchMedia("(hover: hover)").matches) return
    const { default: Atropos } = await import("atropos")
    if (!root.value) return
    atropos = Atropos({ el: root.value, rotateXMax: 6, rotateYMax: 6, activeOffset: 12, shadow: false, highlight: true, rotateTouch: false, duration: 500 })
})
onBeforeUnmount(() => atropos?.destroy())
</script>

<template>
    <div ref="root" class="atropos squad-atropos">
        <div class="atropos-scale">
            <div class="atropos-rotate">
                <a :href="routes.player(player.member.playerId)"
                    class="atropos-inner squad-card group relative block aspect-[3/4] rounded-2xl overflow-hidden hover:ring-primary/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    :class="mine ? 'ring-[3px] ring-primary' : 'ring-1 ring-base-content/10'"
                    :aria-label="`${player.member.playerName}: ${big} ${sort.unit}`">
                    <!-- Su fondo, detrás de la foto y hasta donde empiezan los datos -->
                    <img v-if="look?.background" :src="backgroundUrl(look.background, 'cardTop')" alt="" class="still absolute inset-x-0 top-0 w-full" />

                    <!-- El dato del orden, con su etiqueta -->
                    <span data-atropos-offset="3" class="absolute top-4 right-4 sm:top-5 sm:right-5 z-20 flex flex-col items-end leading-none select-none" aria-hidden="true">
                        <!-- :key → al cambiar el orden, el número y su etiqueta vuelven a entrar -->
                        <span :key="`n-${sort.key}`" class="big-in font-black tracking-tighter text-white tabular-nums text-3xl sm:text-4xl [text-shadow:0_2px_8px_rgb(0_0_0/0.6)]">{{ big }}</span>
                        <span :key="`u-${sort.key}`" class="big-in big-in-late text-[0.6875rem] uppercase font-bold tracking-wide text-white/90 [text-shadow:0_1px_4px_rgb(0_0_0/0.8)]">{{ sort.unit }}</span>
                    </span>

                    <!-- Puesto: grande y metálico en el podio -->
                    <span v-if="medal !== null" data-atropos-offset="3"
                        class="rank-medal absolute top-4 left-4 sm:top-5 sm:left-5 z-20 text-3xl sm:text-4xl font-black tracking-tighter leading-none" :class="MEDAL_CLASS[medal]"
                        aria-hidden="true">#{{ rank }}</span>
                    <span v-else data-atropos-offset="2" class="absolute top-4.5 left-4 sm:top-5.5 sm:left-5 z-20 text-[0.6875rem] uppercase font-black tracking-widest text-white/85 [text-shadow:0_1px_3px_rgb(0_0_0/0.85)]" aria-hidden="true">#{{ rank }}</span>

                    <span v-if="mine" data-atropos-offset="3" class="absolute top-8 left-1/2 -translate-x-1/2 z-30 badge badge-sm font-black tracking-widest bg-primary/35 border-white/25 text-white backdrop-blur-sm">TÚ</span>

                    <!-- Salen sentados: con este acercamiento, las piernas quedan fuera o bajo lo negro del todo -->
                    <img data-atropos-offset="1" :src="playerImage(player.member)" alt="" loading="lazy" decoding="async"
                        :style="`view-transition-name: player-photo-${player.member.playerId}`"
                        class="photo-shadow-lg absolute inset-x-0 bottom-0 z-10 w-full h-[92%] object-cover object-top scale-[1.22] origin-top" @error="onPlayerImageError" />

                    <!-- Abajo: nombre, posición y datos; casi quieto con Atropos (si no, parece despegarse) -->
                    <span data-atropos-offset="0.5" class="squad-info absolute inset-x-0 bottom-0 z-20 px-4 pb-4 sm:px-5 sm:pb-5 pt-7 sm:pt-10 text-white">
                        <span class="flex items-center gap-1.5 min-w-0">
                            <span v-if="player.positions[0]" class="relative shrink-0 flex">
                                <span class="badge badge-xs badge-primary font-bold">{{ SHORT[player.positions[0]] }}</span>
                                <!-- Al pasar el ratón: las demás posiciones que juega, apiladas hacia arriba desde la principal -->
                                <span v-if="player.positions.length > 1" class="squad-pos absolute bottom-full left-0 mb-1 flex flex-col-reverse items-start gap-1">
                                    <span v-for="(pos, i) in player.positions.slice(1)" :key="pos" :style="{ '--k': i }"
                                        class="badge badge-xs font-bold bg-black/55 border-white/30 text-white backdrop-blur-sm">{{ SHORT[pos] }}</span>
                                </span>
                            </span>
                            <span class="font-black truncate text-sm sm:text-base">{{ player.member.playerName }}</span>
                        </span>
                        <span v-if="look?.title" class="block truncate mt-0.5"><PlayerTitle :title="look.title" class="text-[0.6875rem]" /></span>
                        <span class="mt-1.5 flex justify-between gap-1 text-center sm:grid sm:grid-cols-4">
                            <span v-for="st in bottomStats" :key="st.label">
                                <span class="block text-sm font-black tabular-nums">{{ st.value }}</span>
                                <span class="block text-[0.6875rem] uppercase text-white/75">{{ st.label }}</span>
                            </span>
                        </span>
                        <span class="squad-more grid" aria-hidden="true">
                            <span class="min-h-0 overflow-hidden">
                                <span class="mt-2 pt-2 grid grid-cols-2 gap-1 text-center border-t border-white/15">
                                    <span><span class="block text-sm font-black tabular-nums">{{ perGame(s.goalsPlusAssists) }}</span><span class="block text-[0.6875rem] uppercase text-white/75">G+A / p</span></span>
                                    <span><span class="block text-sm font-black tabular-nums">{{ perGame(s.goals) }}</span><span class="block text-[0.6875rem] uppercase text-white/75">Goles / p</span></span>
                                </span>
                                <!-- Pista: la carta entera es un enlace a la ficha -->
                                <span class="mt-2 flex items-center justify-center gap-1 text-[0.6875rem] uppercase font-bold tracking-widest text-white/75">
                                    Clic para ver su perfil
                                    <svg class="size-3" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M5 12h14m-5-5 5 5-5 5" /></svg>
                                </span>
                            </span>
                        </span>
                    </span>

                    <!-- Marco del nivel: una sola imagen quieta por encima de todo -->
                    <img v-if="look" :src="levelArtUrl('frame', look.frame)" alt="" class="still absolute inset-0 z-20 size-full pointer-events-none" />
                </a>
            </div>
        </div>
    </div>
</template>

<style scoped>
/* Fondo: el color del club, oscurecido hacia abajo (las fotos son recortes sin fondo) */
.squad-card {
    background:
        radial-gradient(120% 80% at 50% 0%, color-mix(in oklab, var(--color-primary) 55%, transparent), transparent 70%),
        linear-gradient(180deg, color-mix(in oklab, var(--color-primary) 35%, #15191e), #0a0b0e 78%); /* oscura en los dos temas: lleva letra blanca */
}

/* #1 #2 #3: grandes y con relleno metálico */
.rank-medal {
    background-clip: text;
    -webkit-background-clip: text;
    color: transparent;
    filter: drop-shadow(0 2px 6px rgb(0 0 0 / 0.55));
}
/* Brillo que cruza el metal de vez en cuando */
.rank-medal { background-size: 250% 100%; background-position: 100% 0; }
@media (prefers-reduced-motion: no-preference) {
    .rank-medal { animation: medal-shine 4.5s ease-in-out 0.8s infinite; }
    /* En móvil, una sola vez: repinta en cada frame */
    :root:not([data-fx="full"]) .rank-medal { animation-iteration-count: 1; }
    .big-in { animation: big-in 0.45s cubic-bezier(0.22, 1, 0.36, 1) backwards; }
    .big-in-late { animation-delay: 80ms; }
    :root:not([data-fx="full"]) .big-in { animation: none; }
    /* La foto se acerca un poco con el ratón */
    .squad-card img:not(.still) { transition: scale 0.5s cubic-bezier(0.22, 1, 0.36, 1); }
    .squad-card:hover img:not(.still) { scale: 1.27; }
}
@keyframes medal-shine {
    0%, 60% { background-position: 100% 0; }
    85%, 100% { background-position: 0% 0; }
}
@keyframes big-in {
    from { opacity: 0; translate: 0.75rem 0; filter: blur(4px); }
}
.rank-gold { background-image: linear-gradient(160deg, #fff7cc 0%, #fcd34d 35%, #d97706 70%, #fde68a 100%); }
.rank-silver { background-image: linear-gradient(160deg, #ffffff 0%, #e2e8f0 35%, #94a3b8 70%, #f1f5f9 100%); }
.rank-bronze { background-image: linear-gradient(160deg, #ffedd5 0%, #fdba74 35%, #b45309 70%, #fed7aa 100%); }

/* Datos de abajo: degradado oscuro que sube al pasar el ratón; la fila extra se despliega */
.squad-info {
    background: linear-gradient(to top, #0a0b0e 12%, rgb(10 11 14 / 0.72) 62%, transparent);
    transition: padding 0.3s cubic-bezier(0.22, 1, 0.36, 1);
}
.squad-more {
    grid-template-rows: 0fr;
    opacity: 0;
    transition: grid-template-rows 0.35s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.25s;
}
.squad-card:is(:hover, :focus-visible) .squad-info { padding-top: 3.5rem; }
.squad-card:is(:hover, :focus-visible) .squad-more { grid-template-rows: 1fr; opacity: 1; }
/* Posiciones secundarias: suben una a una desde la principal */
.squad-pos > * {
    opacity: 0;
    translate: 0 0.75rem;
    transition: opacity 0.2s, translate 0.35s cubic-bezier(0.34, 1.56, 0.64, 1);
    transition-delay: calc(var(--k, 0) * 45ms);
}
.squad-card:is(:hover, :focus-visible) .squad-pos > * { opacity: 1; translate: 0 0; }
/* Sin ratón (móvil) no hay fila extra: en una carta de media pantalla taparía la foto */
@media (hover: none) {
    .squad-more, .squad-pos { display: none; }
}
@media (prefers-reduced-motion: reduce) {
    .squad-info, .squad-more, .squad-pos > * { transition: none; }
}

/* Atropos: que sus capas no tapen el enlace */
.squad-atropos :deep(.atropos-scale),
.squad-atropos :deep(.atropos-rotate) {
    pointer-events: none;
}
.squad-atropos :deep(.atropos-inner) {
    pointer-events: auto;
}
</style>
