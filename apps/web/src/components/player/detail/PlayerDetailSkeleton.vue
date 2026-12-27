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
            <div class="player-banner relative isolate overflow-hidden rounded-b-3xl">
                <!-- Hueco de la foto, igual que en la ficha. Si se llega desde la plantilla trae ya la foto
                     del jugador (ver lib/playerPhotoTransition.ts): en el esqueleto estático la pone el
                     cambio de página y en el del island se recoge aquí -->
                <div data-vt-photo class="banner-photo absolute -z-10" :class="{ 'skeleton bg-white/10 rounded-t-3xl': !photo }">
                    <img :src="photo ?? undefined" :hidden="!photo" alt="" class="w-full h-full object-cover object-top" />
                </div>
                <div class="banner-rating absolute flex flex-col leading-none text-transparent select-none" aria-hidden="true">
                    <span class="banner-big skeleton bg-white/10 text-transparent! font-black tracking-tighter">0,0</span>
                </div>

                <!-- Info: misma estructura y márgenes que la ficha (nombre, posiciones, fechas y números) -->
                <div class="banner-body relative flex flex-col justify-end">
                    <div class="banner-info min-w-0 text-left px-5 sm:px-8 lg:px-12">
                        <div class="mb-3 lg:mb-4">
                            <div class="skeleton bg-white/15 w-44 lg:w-80 h-7.5 lg:h-12"></div>
                        </div>
                        <div class="flex flex-wrap gap-2 mb-2 lg:mb-3">
                            <div class="skeleton bg-white/15 w-20 lg:w-28 h-6 lg:h-7 rounded-full"></div>
                            <div class="skeleton bg-white/10 w-16 lg:w-24 h-6 lg:h-7 rounded-full"></div>
                        </div>
                        <div class="h-5 lg:h-6 flex items-center">
                            <div class="skeleton bg-white/10 w-40 lg:w-72 h-3.5 lg:h-4"></div>
                        </div>
                    </div>
                    <!-- Con los mismos textos y tamaños que los de verdad (transparentes, bajo el gris): así miden lo mismo -->
                    <div class="banner-kpis grid grid-cols-3 sm:grid-cols-6 gap-y-4 mx-4 sm:mx-8 lg:mx-12 mt-4 lg:mt-6 pt-3 lg:pt-5 pb-5 sm:pb-6 lg:pb-9 border-t border-white/20 text-transparent select-none" aria-hidden="true">
                        <div v-for="n in 6" :key="n" class="flex flex-col items-center sm:items-start min-w-0">
                            <span class="skeleton bg-white/15 text-3xl lg:text-4xl font-black tracking-tight leading-none">00</span>
                            <span class="mt-1.5 skeleton bg-white/10 uppercase text-[0.6875rem] sm:text-xs font-black tracking-wide">Goles</span>
                            <span class="hidden md:block mt-1 text-xs font-medium" :class="{ 'skeleton bg-white/10': n < 6 }">0,0 / p</span>
                        </div>
                    </div>
                </div>
            </div>
            <div class="px-4 py-3 sm:py-4 flex flex-wrap justify-center gap-x-6 gap-y-2">
                <div class="skeleton dark:bg-base-100 skeletondark w-56 h-9 rounded-full"></div>
                <div class="skeleton dark:bg-base-100 skeletondark w-48 h-9 rounded-full"></div>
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
    animation: fadeIn 0.5s ease-out;
}
@keyframes fadeIn {
    from { opacity: 0; }
    to { opacity: 1; }
}
</style>
