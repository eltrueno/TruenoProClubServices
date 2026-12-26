<script setup lang="ts">
/**
 * Carta de «Los mejores en cada cosa» (portada): la misma que la de la plantilla (SquadCard.vue),
 * pero en vez del puesto lleva el premio arriba y, sobre el nombre, en grande, la cifra que lo gana.
 * Lleva a la ficha y su foto vuela hasta allí (flyPhotoOnClick: un jugador puede ganar varios
 * premios, así que el nombre de la transición se pone al pulsar). Parallax suave con Atropos.
 */
import { computed, onBeforeUnmount, onMounted, ref } from "vue"
import "atropos/css"
import type { IClubMember, PlayerPosition } from "@trueno-proclub-services/shared"
import { playerImage, onPlayerImageError } from "@/lib/playerImage"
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

const root = ref<HTMLElement | null>(null)
let atropos: { destroy: () => void } | null = null
onMounted(async () => {
    // Solo con ratón: en táctil no gira (rotateTouch: false) y aun así montaría capas 3D en cada carta
    if (!root.value || matchMedia("(prefers-reduced-motion: reduce)").matches || !matchMedia("(hover: hover) and (pointer: fine)").matches) return
    const { default: Atropos } = await import("atropos")
    if (!root.value) return
    atropos = Atropos({ el: root.value, rotateXMax: 6, rotateYMax: 6, activeOffset: 12, shadow: false, highlight: true, rotateTouch: false, duration: 500 })
})
onBeforeUnmount(() => atropos?.destroy())
</script>

<template>
    <div ref="root" class="atropos award-atropos">
        <div class="atropos-scale">
            <div class="atropos-rotate">
                <a :href="routes.player(playerId)" @click="flyPhotoOnClick($event, playerId)"
                    class="atropos-inner award-card group relative block aspect-[3/4] rounded-2xl overflow-hidden ring-1 ring-base-content/10 hover:ring-primary/60 text-white
                        focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    :aria-label="`${label}: ${playerName}, ${detail}`">
                    <!-- El premio -->
                    <span data-atropos-offset="3" class="absolute top-3 left-3 z-20 max-w-[85%] rounded-lg bg-black/45 backdrop-blur-sm px-2 py-1 text-[0.6875rem] uppercase font-black tracking-widest leading-tight text-white" aria-hidden="true">{{ label }}</span>

                    <img data-fly-photo data-atropos-offset="1" :src="playerImage(member)" alt="" loading="lazy" decoding="async" @error="onPlayerImageError"
                        class="absolute inset-x-0 bottom-0 z-10 w-full h-[92%] object-cover object-top scale-110 origin-top" />

                    <span data-atropos-offset="0.5" class="award-info absolute inset-x-0 bottom-0 z-20 p-3 pt-10">
                        <!-- La cifra del premio, por delante de la foto (detrás no se leía) -->
                        <span class="flex items-baseline gap-1.5 leading-none mb-1.5" aria-hidden="true">
                            <span class="text-4xl sm:text-5xl font-black tracking-tighter tabular-nums">{{ big }}</span>
                            <span class="text-xs font-bold text-white/90 truncate">{{ unit }}</span>
                        </span>
                        <span class="flex items-center gap-1.5 min-w-0">
                            <span v-if="positions[0]" class="badge badge-xs badge-primary font-bold shrink-0">{{ SHORT[positions[0]] }}</span>
                            <span class="font-black truncate text-sm sm:text-base">{{ playerName }}</span>
                        </span>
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
                </a>
            </div>
        </div>
    </div>
</template>

<style scoped>
/* El fondo de las cartas de la plantilla: el color del club, oscurecido hacia abajo */
.award-card {
    background:
        radial-gradient(120% 80% at 50% 0%, color-mix(in oklab, var(--color-primary) 55%, transparent), transparent 70%),
        linear-gradient(180deg, color-mix(in oklab, var(--color-primary) 35%, #15191e), #15191e);
}
@media (prefers-reduced-motion: no-preference) {
    .award-card img { transition: scale 0.5s cubic-bezier(0.22, 1, 0.36, 1); }
    .award-card:hover img { scale: 1.15; }
}
.award-info {
    background: linear-gradient(to top, rgb(0 0 0 / 0.92), rgb(0 0 0 / 0.7) 60%, transparent);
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
