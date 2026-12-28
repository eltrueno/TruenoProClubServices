<script setup lang="ts">
/** Bienvenida, paso 1: buscar tu jugador. Si alguno se llama como tú en Twitch o Discord, sale arriba */
import { computed, ref } from "vue"
import type { RosterPlayer } from "@/composables/usePlayerLink"
import { guessPlayers, searchPlayers } from "@/lib/welcome"
import PlayerPhoto from "../admin/PlayerPhoto.vue"

const props = defineProps<{ players: RosterPlayer[] | null; error: boolean; names: (string | null | undefined)[] }>()
const emit = defineEmits<{ pick: [player: RosterPlayer]; retry: [] }>()

/** Sin buscar, solo los últimos que han jugado: con 200 en la lista no se encuentra nadie */
const RECENT = 8
const FOUND = 20
const search = ref("")
const free = computed(() => (props.players ?? []).filter((p) => !p.member.userId))
const guesses = computed(() => (search.value.trim() ? [] : guessPlayers(free.value, props.names)))
const found = computed(() => searchPlayers(props.players ?? [], search.value))
const shown = computed(() => (search.value.trim() ? found.value.slice(0, FOUND) : free.value.filter((p) => !guesses.value.includes(p)).slice(0, RECENT)))
const groups = computed(() => [
    { title: "¿Eres tú?", list: guesses.value },
    { title: search.value.trim() ? "" : "Los últimos que han jugado", list: shown.value },
].filter((g) => g.list.length))
const clubsOf = (p: RosterPlayer) => p.clubs.map((c) => c.name).join(" · ")
</script>

<template>
    <div>
        <label class="input w-full h-12 text-base">
            <svg class="size-5 shrink-0 opacity-60" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="m21 21-5.2-5.2m0 0A7.5 7.5 0 1 0 5.2 5.2a7.5 7.5 0 0 0 10.6 10.6Z" /></svg>
            <span class="sr-only">Tu nombre en EA</span>
            <input v-model="search" type="search" placeholder="Tu nombre en EA" autocomplete="off" autocapitalize="off" spellcheck="false" :disabled="!players" />
        </label>

        <div v-if="error" role="alert" class="alert alert-warning alert-soft text-sm mt-4">
            No podemos consultar las plantillas ahora mismo.
            <button type="button" class="btn btn-sm" @click="emit('retry')">Reintentar</button>
        </div>
        <div v-else-if="!players" class="mt-4 space-y-2" aria-busy="true"><div v-for="i in 5" :key="i" class="skeleton h-16 rounded-box"></div></div>
        <template v-else>
            <section v-for="g in groups" :key="g.title" class="mt-4" :aria-label="g.title || 'Resultados'">
                <h2 v-if="g.title" class="mb-2 text-sm font-bold text-base-content/75">{{ g.title }}</h2>
                <ul class="space-y-2">
                    <li v-for="p in g.list" :key="p.member.playerId">
                        <button type="button" :disabled="!!p.member.userId"
                            class="w-full flex items-center gap-3 rounded-box bg-base-200 p-2 pr-4 text-left ring-1 ring-base-content/10 transition-colors enabled:cursor-pointer enabled:hover:bg-base-300 disabled:opacity-60"
                            @click="emit('pick', p)">
                            <PlayerPhoto :src="p.member.imageUrl" zoom="lg" />
                            <span class="min-w-0 flex-1">
                                <span class="block truncate font-bold">{{ p.member.playerName }}</span>
                                <span class="block truncate text-xs text-base-content/75">{{ p.member.userId ? "Ya tiene una cuenta vinculada" : clubsOf(p) }}</span>
                            </span>
                            <svg v-if="!p.member.userId" class="size-4 shrink-0 opacity-60" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="m9 5 7 7-7 7" /></svg>
                        </button>
                    </li>
                </ul>
            </section>
            <p v-if="search.trim() && !found.length" class="mt-4 rounded-box bg-base-200 p-4 text-sm" role="status">
                No hay nadie con ese nombre. Sales aquí después de tu primer partido con el club.
            </p>
            <p v-else-if="found.length > shown.length && search.trim()" class="mt-3 text-sm text-base-content/75">Hay más: sigue escribiendo.</p>
        </template>
    </div>
</template>
