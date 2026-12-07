<script setup lang="ts">
/**
 * Esqueleto del panel admin con la misma forma que el de verdad. Se usa como fallback
 * estático de la página (antes de que cargue Vue), mientras se comprueba la sesión y, con
 * `bodyOnly`, mientras llegan los datos de un club (la cabecera ya está pintada).
 */
import { CLUBS } from "@/config/site"

withDefaults(defineProps<{ bodyOnly?: boolean }>(), { bodyOnly: false })
</script>

<template>
    <!-- Completo: el lateral (club y secciones) y la cabecera de la sección; `bodyOnly`, solo la lista -->
    <div class="w-full text-left" :class="{ 'lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8': !bodyOnly }" aria-busy="true" aria-label="Cargando panel admin">
        <aside v-if="!bodyOnly" class="flex flex-col gap-4 mb-4 lg:mb-0">
            <div class="skeleton on-page h-8 w-40"></div>
            <div v-if="CLUBS.length > 1" class="flex lg:flex-col gap-1">
                <div v-for="i in CLUBS.length + 1" :key="i" class="skeleton on-page h-9 flex-1 lg:flex-none rounded-field"></div>
            </div>
            <div class="hidden lg:flex flex-col gap-1.5">
                <div class="skeleton on-page h-3 w-20 mb-1"></div>
                <div v-for="i in 5" :key="i" class="skeleton on-page h-8 rounded-field"></div>
                <div class="skeleton on-page h-3 w-24 mt-3 mb-1"></div>
                <div v-for="i in 2" :key="`c${i}`" class="skeleton on-page h-8 rounded-field"></div>
            </div>
            <div class="lg:hidden flex gap-2">
                <div class="skeleton on-page h-10 w-36 rounded-full"></div>
                <div v-for="i in 6" :key="i" class="skeleton on-page size-10 rounded-full"></div>
            </div>
        </aside>

        <div class="min-w-0">
            <div v-if="!bodyOnly" class="space-y-2 mt-4 lg:mt-1 mb-6">
                <div class="skeleton on-page h-9 w-48"></div>
                <div class="skeleton on-page h-4 w-full max-w-md"></div>
            </div>
            <div class="flex flex-col sm:flex-row gap-3 mb-4">
                <div class="skeleton on-page h-8 w-full sm:w-72 rounded-field"></div>
                <div class="skeleton on-page h-8 w-64 rounded-full hidden sm:block"></div>
            </div>
            <!-- Filas de jugadores -->
            <div class="rounded-box bg-base-200 divide-y divide-base-content/10 overflow-hidden">
                <div v-for="i in 7" :key="i" class="flex items-center gap-3 px-4 py-3">
                    <div class="skeleton w-10 h-12 rounded-lg shrink-0"></div>
                    <div class="flex-1 space-y-2">
                        <div class="skeleton h-4 w-32"></div>
                        <div class="skeleton h-3 w-44"></div>
                    </div>
                    <div class="skeleton h-4 w-40 hidden sm:block"></div>
                </div>
            </div>
        </div>
    </div>
</template>

<style>
/* En oscuro la página es base-300, el mismo color que el skeleton: un tono más claro para que se vea */
[data-theme="dark"] .skeleton.on-page {
    background-color: var(--color-base-200);
}
</style>
