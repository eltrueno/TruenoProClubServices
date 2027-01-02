<script setup lang="ts">
/** El último TOTM del derbi en la portada: las once caras, la estrella y cómo quedó el mes. Hasta que no haya uno publicado, no sale */
import { computed, onMounted } from "vue"
import { decimal, sameClub, totmName, totmPath } from "@trueno-proclub-services/shared"
import LevelAvatar from "@trueno-proclub-services/ui/levels/LevelAvatar.vue"
import { useTotm } from "@/composables/useTotm"
import { CLUB } from "@/config/club"

const { data, load } = useTotm()
onMounted(() => { void load() })
const totm = computed(() => (data.value?.latest?.eleven.length ? data.value.latest : null))
const star = computed(() => totm.value?.eleven.find((p) => p.playerId === totm.value!.star))
/** «City 5, United 11», con el de esta web delante */
const score = computed(() => [...(totm.value?.score ?? [])].sort((a, b) => Number(sameClub(b.name, CLUB.name)) - Number(sameClub(a.name, CLUB.name))).map((s) => s.wins).join("-"))
</script>

<template>
    <!-- El bloque va siempre: sin nada dentro, Astro no llegaría a activar la isla -->
    <div>
    <a v-if="totm" :href="totmPath()" class="teaser mt-8 rounded-box bg-base-200 shadow-md p-4 sm:p-6 grid lg:grid-cols-[auto_1fr_auto] items-center gap-4 lg:gap-8 hover:bg-base-300 transition-colors focus-visible:outline-2 focus-visible:outline-primary">
        <span class="min-w-0">
            <span class="block text-xl sm:text-2xl font-black tracking-tight leading-tight">{{ totmName(totm.period) }}</span>
            <span v-if="star" class="block mt-1 text-sm sm:text-base text-base-content/80">Estrella: <strong class="text-base-content">{{ star.playerName }}</strong>, {{ decimal(star.stats.rating) }} de media. Derbis: {{ score }}</span>
        </span>
        <span class="flex justify-start lg:justify-center" aria-hidden="true">
            <LevelAvatar v-for="p in totm.eleven" :key="p.playerId" :src="p.imageUrl" :look="p.look" class="size-10 sm:size-14 not-first:-ml-2.5 sm:not-first:-ml-3" />
        </span>
        <span class="btn btn-primary max-lg:btn-block" aria-hidden="true">Ver el once</span>
    </a>
    </div>
</template>
