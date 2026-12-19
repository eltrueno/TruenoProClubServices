<script setup lang="ts">
/**
 * Mientras carga el partido: la misma forma que la página (MatchDetail.vue). La cabecera mide igual
 * al píxel hasta el marcador: ahí aterrizan el marcador y el escudo del rival que vuelan desde la
 * lista o la portada (lib/matchTransition.ts). En el HTML estático los rellena el cambio de página;
 * en el del island se recoge el marcador que se pasó (matchScoreFor).
 */
import { matchScoreFor } from "@/lib/matchTransition"
import ScoreDigits from "@/components/ui/ScoreDigits.vue"
import SegmentedTabs from "@/components/ui/SegmentedTabs.vue"

const score = typeof window === "undefined" ? null : matchScoreFor(new URLSearchParams(location.search).get("id"))
const result = score && ["win", "loose", "tie"].includes(score.result) ? (score.result as "win" | "loose" | "tie") : null
const SKELETON_TABS = ["Resumen", "Equipo", "Jugadores"].map((label) => ({ key: label, label, icon: "" }))
</script>

<template>
    <div class="w-full pb-2" aria-busy="true" aria-label="Cargando el partido">
        <!-- Migas de pan: mismo alto que en la ficha -->
        <nav class="breadcrumbs text-sm text-base-content/60" aria-hidden="true">
            <ul>
                <li><span>Inicio</span></li>
                <li><span>Partidos</span></li>
                <li><span class="skeleton inline-block w-40 h-3"></span></li>
            </ul>
        </nav>

        <section class="glass-card relative rounded-3xl">
            <div class="px-4 sm:px-8 py-6 lg:py-10 flex flex-col gap-6">
                <div class="flex items-center justify-center min-h-8"><div class="skeleton h-4 w-56 sm:w-72"></div></div>

                <!-- Las mismas tres filas que el marcador de verdad -->
                <div class="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-x-3 sm:gap-x-8 gap-y-3">
                    <span class="col-start-2 justify-self-center skeleton h-6 w-20 rounded-full"></span>

                    <!-- A los lados, donde irán los nombres (o los escudos en el derbi). El del rival lleva el hueco
                         donde aterriza su escudo si vuela desde la portada (centrado, como el de verdad) -->
                    <div class="col-start-1 min-h-16 sm:min-h-24 flex items-center justify-end"><div class="skeleton h-5 sm:h-8 w-20 sm:w-44"></div></div>
                    <ScoreDigits data-vt-score variant="plain" :class="!score && 'invisible'" :us="score?.us ?? 0" :them="score?.them ?? 0" :result="result" />
                    <div class="relative min-h-16 sm:min-h-24 flex items-center justify-start">
                        <div class="skeleton h-5 sm:h-8 w-20 sm:w-44"></div>
                        <span data-vt-rival class="invisible absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 size-16 sm:size-24 grid"></span>
                    </div>
                </div>

                <div class="grid grid-cols-3 gap-2 sm:gap-4 mt-4">
                    <div v-for="n in 3" :key="n" class="flex flex-col items-center gap-2">
                        <div class="skeleton size-7 sm:size-9 rounded-full"></div>
                        <div class="skeleton h-8 sm:h-10 lg:h-12 w-16 sm:w-24"></div>
                        <div class="skeleton h-3 w-20 opacity-70"></div>
                    </div>
                </div>
                <div class="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-5 border-t border-base-content/10">
                    <div v-for="n in 4" :key="n" class="flex items-center justify-center gap-2.5">
                        <div class="skeleton size-6 rounded-full"></div>
                        <div class="flex flex-col gap-1"><div class="skeleton h-2.5 w-12 opacity-70"></div><div class="skeleton h-5 w-10"></div></div>
                    </div>
                </div>
            </div>
        </section>

        <section class="w-full sm:px-1 pt-8">
            <div class="p-2 rounded-t-3xl bg-base-content/6">
                <SegmentedTabs class="opacity-50 pointer-events-none" :tabs="SKELETON_TABS" model-value="Resumen" inert />
            </div>
            <div class="rounded-b-2xl bg-base-200/50 py-3 sm:p-3 flex flex-col gap-4">
                <div class="skeleton h-40 w-full rounded-2xl"></div>
                <div class="skeleton h-64 w-full rounded-2xl"></div>
            </div>
        </section>
    </div>
</template>
