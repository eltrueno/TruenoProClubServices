<script setup lang="ts">
/**
 * Carta de «Los mejores en cada cosa» (portada): la misma que la de la plantilla (SquadCard.vue),
 * pero sin el puesto: el premio va encima de la carta (dentro tapaba la cabeza) y, sobre el nombre, en
 * grande, la cifra que lo gana.
 * Lleva a la ficha y su foto vuela hasta allí (flyPhotoOnClick: un jugador puede ganar varios
 * premios, así que el nombre de la transición se pone al pulsar). Parallax suave con Atropos.
 */
import { fullEffects } from "@/lib/fx"
import { computed, onBeforeUnmount, onMounted, ref } from "vue"
import "atropos/css"
import { backgroundUrl, levelArtUrl, type IClubMember, type PlayerPosition } from "@trueno-proclub-services/shared"
import PlayerTitle from "@trueno-proclub-services/ui/levels/PlayerTitle.vue"
import { useRanking } from "@/composables/useRanking"
import { playerImage, onPlayerImageError } from "@trueno-proclub-services/ui/lib/playerImage"
import { flyPhotoOnClick } from "@/lib/playerPhotoTransition"
import { routes } from "@/lib/query"

const props = defineProps<{
    label: string
    playerId: string
    playerName: string
    member?: Partial<IClubMember> | null
    positions: PlayerPosition[]
    /** la cifra del premio, ya formateada ("52", "8,36", "65%") */
    big: string
    unit: string
    /** la línea de abajo: «52 goles · 0,62 por partido» */
    detail: string
}>()

const SHORT: Record<string, string> = { goalkeeper: "POR", defender: "DEF", midfielder: "MC", forward: "DEL" }

/** Su marco, su fondo y su título */
const { lookOf, load: loadRanking } = useRanking()
const look = computed(() => lookOf(props.playerId))
onMounted(() => loadRanking())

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
    <div class="min-w-0">
        <!-- El premio, como título de la carta. Lo dice ya el nombre del enlace -->
        <p class="mb-2 text-center text-xs sm:text-sm font-black uppercase tracking-wide leading-tight truncate" aria-hidden="true">{{ label }}</p>
        <div ref="root" class="atropos award-atropos">
            <div class="atropos-scale">
                <div class="atropos-rotate">
                    <a :href="routes.player(playerId)" @click="flyPhotoOnClick($event, playerId)"
                        class="atropos-inner award-card group relative block aspect-[3/4] rounded-2xl overflow-hidden ring-1 ring-base-content/10 hover:ring-primary/60 text-white
                            focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                        :aria-label="`${label}: ${playerName}, ${detail}`">
                        <!-- Su fondo, detrás de la foto -->
                        <img v-if="look?.background" :src="backgroundUrl(look.background, 'cardTop')" alt="" class="still absolute inset-x-0 top-0 w-full" />

                        <img data-fly-photo data-atropos-offset="1" :src="playerImage(member)" alt="" loading="lazy" decoding="async" @error="onPlayerImageError"
                            class="photo-shadow-lg absolute inset-x-0 bottom-0 z-10 w-full h-[92%] object-cover object-top scale-[1.22] origin-top" />

                        <span data-atropos-offset="0.5" class="award-info absolute inset-x-0 bottom-0 z-20 px-5 pb-7 pt-10">
                            <!-- La cifra del premio, por delante de la foto (detrás no se leía) -->
                            <span class="flex items-baseline gap-1.5 leading-none mb-1.5" aria-hidden="true">
                                <span class="text-4xl sm:text-5xl font-black tracking-tighter tabular-nums">{{ big }}</span>
                                <span class="text-xs font-bold text-white/90 truncate">{{ unit }}</span>
                            </span>
                            <span class="flex items-center gap-1.5 min-w-0">
                                <span v-if="positions[0]" class="badge badge-xs badge-primary font-bold shrink-0">{{ SHORT[positions[0]] }}</span>
                                <span class="font-black truncate text-sm sm:text-base">{{ playerName }}</span>
                            </span>
                            <span v-if="look?.title" class="block truncate mt-0.5"><PlayerTitle :title="look.title" class="text-[0.6875rem]" /></span>
                            <span class="mt-1 block text-xs text-white/75 line-clamp-2">{{ detail }}</span>
                            <span class="award-more grid" aria-hidden="true">
                                <span class="min-h-0 overflow-hidden">
                                    <span class="mt-2 flex items-center justify-center gap-1 text-[0.6875rem] uppercase font-bold tracking-widest text-white/75">
                                        Clic para ver su perfil
                                        <svg class="size-3" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M5 12h14m-5-5 5 5-5 5" /></svg>
                                    </span>
                                </span>
                            </span>
                        </span>

                        <!-- Marco del nivel, por encima de todo -->
                        <img v-if="look" :src="levelArtUrl('frame', look.frame)" alt="" class="still absolute inset-0 z-20 size-full pointer-events-none" />
                    </a>
                </div>
            </div>
        </div>
    </div>
</template>

<style scoped>
/* El fondo de las cartas de la plantilla: el color del club, oscurecido hacia abajo */
.award-card {
    background:
        radial-gradient(120% 80% at 50% 0%, color-mix(in oklab, var(--color-primary) 55%, transparent), transparent 70%),
        linear-gradient(180deg, color-mix(in oklab, var(--color-primary) 35%, #15191e), #0a0b0e 78%);
}
@media (prefers-reduced-motion: no-preference) {
    .award-card img:not(.still) { transition: scale 0.5s cubic-bezier(0.22, 1, 0.36, 1); }
    .award-card:hover img:not(.still) { scale: 1.27; }
}
.award-info {
    background: linear-gradient(to top, #0a0b0e 12%, rgb(10 11 14 / 0.72) 62%, transparent);
    transition: padding 0.3s cubic-bezier(0.22, 1, 0.36, 1);
}
.award-more {
    grid-template-rows: 0fr;
    opacity: 0;
    transition: grid-template-rows 0.35s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.25s;
}
.award-card:is(:hover, :focus-visible) .award-info { padding-top: 3.5rem; }
.award-card:is(:hover, :focus-visible) .award-more { grid-template-rows: 1fr; opacity: 1; }
@media (hover: none) {
    .award-more { display: none; }
}
@media (prefers-reduced-motion: reduce) {
    .award-info, .award-more { transition: none; }
}

/* Atropos: que sus capas no tapen el enlace */
.award-atropos :deep(.atropos-scale),
.award-atropos :deep(.atropos-rotate) {
    pointer-events: none;
}
.award-atropos :deep(.atropos-inner) {
    pointer-events: auto;
}
</style>
