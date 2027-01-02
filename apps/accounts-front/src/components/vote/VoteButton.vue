<script setup lang="ts">
/** El botón de votar a un candidato, en su carta y en su detalle: según quién mira, vota, cambia el voto o lleva a lo que le falta */
import { computed } from "vue"
import type { VoteState } from "@/lib/monthVote"

const props = defineProps<{ name: string; state: VoteState; /** lo que falta para poder votar: a dónde ir */ needs: string | null; busy?: boolean; disabled?: boolean; /** con el nombre */ long?: boolean }>()
const emit = defineEmits<{ vote: [] }>()
const label = computed(() => (props.long ? `${props.state === "change" ? "Cambiar mi voto a" : "Votar a"} ${props.name}` : props.state === "change" ? "Cambiar" : "Votar"))
const full = computed(() => `${props.state === "change" ? "Cambiar mi voto a" : "Votar a"} ${props.name}`)
</script>

<template>
    <p v-if="state === 'me'" class="grid place-items-center min-h-10 rounded-field bg-base-content/8 px-2 text-sm font-bold text-base-content/75">Eres tú</p>
    <p v-else-if="state === 'mine'" class="flex items-center justify-center gap-1.5 min-h-10 rounded-field bg-primary/15 ring-2 ring-inset ring-primary px-2 text-sm font-black whitespace-nowrap">
        <svg class="size-4 shrink-0" :class="!long && 'max-sm:hidden'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>Tu voto
    </p>
    <a v-else-if="needs" :href="needs" class="btn btn-primary min-w-0 px-2" :aria-label="full"><span class="truncate">{{ label }}</span></a>
    <button v-else type="button" class="btn min-w-0 px-2" :class="state === 'change' && !long ? 'btn-soft' : 'btn-primary'" :disabled="busy || disabled" :aria-label="full" @click="emit('vote')">
        <span v-if="busy" class="loading loading-spinner loading-xs"></span><span class="truncate">{{ label }}</span>
    </button>
</template>
