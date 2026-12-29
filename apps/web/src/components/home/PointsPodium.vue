<script setup lang="ts">
/** Portada: los tres del club con más CasePuntos y el enlace al ranking entero (accounts) */
import { computed, onMounted, ref } from "vue"
import { rankPlayers } from "@trueno-proclub-services/shared"
import { useRanking } from "@/composables/useRanking"
import { rankingUrl } from "@/lib/accounts"
import { routes } from "@/lib/query"
import PodiumSteps from "@trueno-proclub-services/ui/levels/PodiumSteps.vue"

const { data, loaded, hasError, load } = useRanking()
// Las cartas de arriba pueden haberlo cargado ya: se espera a montar para que coincida con el HTML del servidor
const mounted = ref(false)
onMounted(() => { mounted.value = true; void load() })
const top = computed(() => rankPlayers(data.value.players, "total").slice(0, 3).map((p) => ({ ...p, value: p.total, href: routes.player(p.playerId) })))
</script>

<template>
    <div v-if="!mounted || (!loaded && !hasError)" class="skeleton h-80 max-w-3xl mx-auto rounded-2xl" aria-hidden="true"></div>
    <div v-else class="max-w-3xl mx-auto">
        <PodiumSteps v-if="top.length === 3" :players="top" />
        <p class="border-t border-base-content/15 pt-4 text-center">
            <a :href="rankingUrl()" class="btn btn-primary">Ver el ranking completo</a>
        </p>
    </div>
</template>
