<template>
    <div class="w-full min-h-screen pb-2 animate-in">
        <!-- Migas de pan: mismo alto que en la ficha, para que la foto quede en el mismo sitio -->
        <nav class="breadcrumbs text-sm text-base-content/65" aria-label="Migas de pan">
            <ul>
                <li><a href="/" class="hover:text-primary">Inicio</a></li>
                <li><a href="/plantilla" class="hover:text-primary">Plantilla</a></li>
                <li><span aria-current="page" class="text-base-content font-semibold"><span class="skeleton dark:bg-base-100 skeletondark inline-block w-20 h-3"></span></span></li>
            </ul>
        </nav>
        <!-- Cabecera: misma banda y medidas que en la ficha (PlayerDetail.vue) -->
        <section class="glass-card relative rounded-3xl overflow-hidden">
            <div class="player-banner relative isolate overflow-hidden">
                <!-- Hueco de la foto, igual que en la ficha. Si se llega desde la plantilla trae ya la foto
                     del jugador (ver lib/playerPhotoTransition.ts): en el esqueleto estático la pone el
                     cambio de página y en el del island se recoge aquí -->
                <div data-vt-photo class="banner-photo absolute bottom-0 left-0 -z-10" :class="{ 'skeleton bg-white/10 rounded-tr-3xl': !photo }">
                    <img :src="photo ?? undefined" :hidden="!photo" alt="" class="w-full h-full object-cover object-top" />
                </div>

                <!-- Info: misma estructura y márgenes que la ficha (nombre, posiciones, fechas) -->
                <div class="banner-body relative flex flex-col justify-end">
                    <div class="banner-info min-w-0 text-left px-4 sm:px-6 lg:px-10 pt-16 pb-4 lg:pb-8">
                        <div class="mb-2 lg:mb-4">
                            <div class="skeleton bg-white/15 w-44 lg:w-80 h-6 lg:h-12"></div>
                        </div>
                        <div class="flex flex-wrap gap-2 mb-2 lg:mb-3">
                            <div class="skeleton bg-white/15 w-20 lg:w-28 h-6 lg:h-8 rounded-full"></div>
                            <div class="skeleton bg-white/10 w-16 lg:w-24 h-6 lg:h-8 rounded-full"></div>
                        </div>
                        <div class="h-5 lg:h-6 flex items-center">
                            <div class="skeleton bg-white/10 w-40 lg:w-72 h-3.5 lg:h-4"></div>
                        </div>
                    </div>
                </div>
            </div>

            <div class="mx-auto px-4 pb-4 sm:pb-6 lg:pb-10">
                <!-- Global Filter Skeleton -->
                <div class="mt-4 sm:mt-6 flex justify-center">
                    <div class="skeleton dark:bg-base-100 skeletondark w-64 lg:w-72 h-12 rounded-full"></div>
                </div>

                <!-- KPIs planos, como en la ficha: tres grandes y una fila de cuatro pequeños. Con los mismos
                     textos y tamaños que los de verdad (transparentes, bajo el gris): así miden lo mismo en cada
                     ancho y nada salta al cargar -->
                <div class="grid grid-cols-3 divide-x divide-base-content/10 mt-4 sm:mt-6 lg:mt-10 text-transparent select-none" aria-hidden="true">
                    <div v-for="n in 3" :key="n" class="flex flex-col items-center text-center px-2 py-1">
                        <span class="hidden sm:block skeleton rounded-full size-9 mb-1.5"></span>
                        <span class="skeleton text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight leading-none">0,0</span>
                        <span class="mt-1.5 skeleton opacity-70 uppercase text-[0.6875rem] sm:text-xs font-black tracking-widest">Partidos</span>
                        <div v-if="n === 3" class="w-full max-w-36 h-1.5 mt-1.5"></div>
                        <span class="skeleton opacity-50 text-[0.6875rem] sm:text-xs font-medium mt-1">000 min</span>
                    </div>
                </div>
                <div class="grid grid-cols-4 sm:flex sm:justify-evenly mt-4 pt-3 sm:mt-6 sm:pt-5 border-t border-base-content/10 text-transparent select-none" aria-hidden="true">
                    <div v-for="n in 4" :key="n" class="flex justify-center px-1 sm:px-2 min-w-0">
                        <div class="flex flex-col sm:flex-row items-center gap-1 sm:gap-2.5 min-w-0">
                            <span class="skeleton rounded-full size-5 sm:size-6 shrink-0"></span>
                            <span class="min-w-0 leading-tight flex flex-col-reverse sm:flex-col">
                                <span class="block skeleton opacity-70 uppercase text-[0.6875rem] font-black tracking-widest">Goles</span>
                                <span class="block skeleton text-lg sm:text-xl font-black">00</span>
                                <span v-if="n <= 2" class="hidden sm:block text-[0.6875rem] font-medium">0,0 / p</span>
                            </span>
                        </div>
                    </div>
                </div>
            </div>
        </section>

        <!-- Pestañas: el mismo control segmentado (apagado) dentro de la barra, con el mismo alto -->
        <section class="mx-auto sm:px-1 pt-4 sm:pt-8">
            <div class="p-2 rounded-t-3xl bg-base-content/6">
                <SegmentedTabs class="opacity-50 pointer-events-none" :tabs="SKELETON_TABS" model-value="stats" inert />
            </div>
            <div class="rounded-b-2xl bg-base-200/50 min-h-[60vh] grid place-items-center">
                <span class="loading loading-spinner loading-lg text-primary opacity-40"></span>
            </div>
        </section>
    </div>
</template>

<script setup lang="ts">
import { playerPhotoFor } from "@/lib/playerPhotoTransition"
import SegmentedTabs from "@/components/ui/SegmentedTabs.vue"

const SKELETON_TABS = [["Estadísticas", "Stats"], ["Forma", "Forma"], ["Química", "Química"], ["Logros", "Logros"], ["Comparador", "Comparar"]].map(([label, short], i) => ({ key: i ? label! : "stats", label: label!, short, icon: "" }))

// Solo en cliente: en el HTML estático no hay foto (la pone el cambio de página si procede)
const photo = typeof window === "undefined" ? null : playerPhotoFor(new URLSearchParams(location.search).get("id"))
</script>

<style scoped>
.skeletondark {
    background-image: linear-gradient( 105deg, transparent 0%, transparent 35%, rgba(108, 108, 108, 0.2) 50%, transparent 65%, transparent 100% );
}
.animate-in {
    animation: fadeIn 0.5s ease-out forwards;
}
@keyframes fadeIn {
    from { opacity: 0; }
    to { opacity: 1; }
}
</style>
