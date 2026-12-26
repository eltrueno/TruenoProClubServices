<script setup lang="ts">
/**
 * Un anuncio entero, en un diálogo: al pulsar una tarjeta o con su enlace directo (`/mercado?anuncio=<id>`,
 * que se copia desde aquí). Si es tuyo, también editarlo y renovarlo.
 */
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue"
import { SECTION_LABEL, listingTitle, type MarketListing } from "@/lib/market"
import MarketAvatar from "./MarketAvatar.vue"
import MarketDates from "./MarketDates.vue"
import MarketTags from "./MarketTags.vue"
import MarketTrust from "./MarketTrust.vue"

const props = defineProps<{ listing: MarketListing | null; mine?: boolean; busy?: boolean }>()
const emit = defineEmits<{ close: []; edit: [l: MarketListing]; renew: [l: MarketListing] }>()

const dialog = ref<HTMLDialogElement | null>(null)
watch(() => props.listing?.id, async (id) => {
    await nextTick()
    if (id && !dialog.value?.open) dialog.value?.showModal()
    if (!id && dialog.value?.open) dialog.value.close()
}, { immediate: true })

const blocks = computed(() => {
    const l = props.listing
    if (!l) return []
    return l.kind === "player"
        ? [{ label: "Experiencia", text: l.experience }, { label: "Qué busca, horario y contacto", text: l.lookingFor }]
        : [{ label: "Requisitos, liga, horario y contacto", text: l.requirements }]
})

// Se dice en el propio botón: los avisos flotantes quedan debajo del diálogo
const copied = ref(false)
let copiedTimer: ReturnType<typeof setTimeout> | undefined
onBeforeUnmount(() => clearTimeout(copiedTimer))
async function copyLink() {
    if (!props.listing) return
    const url = `${location.origin}/mercado?anuncio=${encodeURIComponent(props.listing.id)}`
    try {
        await navigator.clipboard.writeText(url)
        copied.value = true
        clearTimeout(copiedTimer)
        copiedTimer = setTimeout(() => (copied.value = false), 2000)
    } catch {
        window.prompt("Copia el enlace:", url)
    }
}
</script>

<template>
    <dialog ref="dialog" class="modal max-sm:modal-bottom" closedby="any" aria-labelledby="listing-title" @close="emit('close')">
        <div v-if="listing" class="modal-box max-w-lg p-4 sm:p-6 flex flex-col gap-4">
            <header class="flex items-start gap-3">
                <MarketAvatar :key="listing.id" :listing="listing" />
                <div class="flex-1 min-w-0">
                    <p class="text-[0.6875rem] uppercase tracking-widest font-black text-base-content/65">{{ listing.kind === "player" ? "Busca equipo" : "Busca jugadores" }} · {{ SECTION_LABEL[listing.section] }}</p>
                    <h3 id="listing-title" class="text-xl font-black leading-tight break-words">{{ listingTitle(listing) }}</h3>
                    <p class="text-xs text-base-content/70 truncate">Lo publica <span class="font-semibold">{{ listing.displayName }}</span></p>
                    <MarketTrust :listing="listing" class="mt-1" />
                </div>
                <form method="dialog"><button class="btn btn-sm btn-circle btn-ghost -mt-1 -mr-1" aria-label="Cerrar">✕</button></form>
            </header>
            <MarketTags :listing="listing" />
            <p v-for="b in blocks" :key="b.label" class="text-sm whitespace-pre-line leading-relaxed break-words">
                <span class="block text-[0.6875rem] uppercase tracking-widest font-black text-base-content/65 mb-0.5">{{ b.label }}</span>
                <span :class="b.text ? '' : 'text-base-content/65'">{{ b.text || "Sin decir" }}</span>
            </p>
            <MarketDates :listing="listing" />
            <div class="flex flex-wrap items-center gap-2 pt-3 border-t border-base-content/10">
                <button type="button" class="btn btn-sm btn-ghost gap-1.5" @click="copyLink">
                    <svg class="size-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M13.19 8.688a4.5 4.5 0 0 1 1.242 7.244l-4.5 4.5a4.5 4.5 0 0 1-6.364-6.364l1.757-1.757m13.35-.622 1.757-1.757a4.5 4.5 0 0 0-6.364-6.364l-4.5 4.5a4.5 4.5 0 0 0 1.242 7.244" /></svg>
                    <span aria-live="polite">{{ copied ? "Copiado" : "Copiar enlace" }}</span>
                </button>
                <template v-if="mine">
                    <button type="button" class="btn btn-sm" :disabled="busy" @click="emit('edit', listing)">Editar</button>
                    <button type="button" class="btn btn-sm" :disabled="busy" title="Reinicia la caducidad, como en Discord" @click="emit('renew', listing)">
                        <span v-if="busy" class="loading loading-spinner loading-xs"></span>Sigo buscando
                    </button>
                </template>
                <a v-if="listing.discordUrl" :href="listing.discordUrl" target="_blank" rel="noopener" class="btn btn-sm ml-auto bg-[#5865F2] hover:bg-[#4752c4] text-white border-0">Ver en Discord</a>
            </div>
        </div>
        <form method="dialog" class="modal-backdrop"><button tabindex="-1">Cerrar</button></form>
    </dialog>
</template>
