<script setup lang="ts">
/**
 * Una notificación de la campana (useNotifications → BellItem): un logro tuyo, tu partido, una racha
 * que ha crecido o que se ha cortado (tuya o del equipo), el TOTM del derbi, algo de tu cuenta o de tus anuncios del
 * mercado de fichajes (de la comunidad: el chat o la tarjeta en Discord, o el mercado de la web). Pulsarla te
 * lleva a su sitio y la marca como leída; el ✓ la marca sin moverte. Las leídas, en gris. Las
 * animaciones (`bell-row`, `bell-ico`…) están en NavbarAccount.
 */
import { computed } from "vue"
import { notificationView, type INotification } from "@trueno-proclub-services/shared"
import { CLUB } from "@/config/club"
import { RARITY_TEXT, TONE_ICON } from "@trueno-proclub-services/ui/lib/notificationTone"

const props = defineProps<{ item: INotification }>()
const emit = defineEmits<{ read: []; navigate: [] }>()

/** Qué dice y a dónde lleva: lo mismo que el historial de la cuenta (accounts › /notificaciones) */
const view = computed(() => notificationView(props.item, { clubName: CLUB.name, clubWeb: "", accounts: CLUB.accountsUrl, market: CLUB.marketUrl }))
/** Los que se mueven un poco (animaciones en NavbarAccount) */
const iconExtra = computed(() => (view.value.tone === "legendary" ? "bell-legend" : view.value.tone === "streak-wins" ? "bell-flame" : ""))
const read = computed(() => !!props.item.readAt)

function go() {
    if (!read.value) emit("read")
    emit("navigate")
}
</script>

<template>
    <div class="bell-row group relative flex items-center gap-3 rounded-field px-2 py-1.5 hover:bg-base-300/60 focus-within:bg-base-300/60"
        :class="read ? 'opacity-60' : ''">
        <!-- El icono -->
        <span class="bell-ico relative grid place-items-center size-9 shrink-0 rounded-lg" :class="[TONE_ICON[view.tone], iconExtra]">
            <svg v-if="view.icon.svg" class="size-5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true" v-html="view.icon.svg"></svg>
            <svg v-else class="size-5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" clip-rule="evenodd" :d="view.icon.path!" /></svg>
            <span v-if="view.ended" class="absolute inset-x-1.5 top-1/2 h-0.5 -rotate-45 rounded-full bg-error/80" aria-hidden="true"></span>
        </span>

        <!-- El texto (todo el bloque es el enlace: te lleva y la marca como leída) -->
        <a :href="view.href" :target="view.external ? '_blank' : undefined" :rel="view.external ? 'noopener' : undefined" class="flex-1 min-w-0 leading-tight after:absolute after:inset-0 after:content-['']" @click="go">
            <span class="block text-[0.6875rem] uppercase tracking-widest font-black text-base-content/65">{{ view.tag }}<span v-if="read" class="sr-only"> (leída)</span></span>
            <span class="block text-sm font-semibold truncate" :class="view.ended ? 'text-base-content/80' : ''">{{ view.title }}</span>
            <span class="block text-[11px] text-base-content/65 truncate">
                <template v-if="view.rarity"><span :class="RARITY_TEXT[view.rarity]">{{ view.rarityLabel }}</span> · </template>{{ view.sub }}
            </span>
        </a>

        <!-- Sin leer: el punto; al pasar por la fila, el ✓ para marcarla como leída -->
        <template v-if="!read">
            <span class="bell-dot size-2 shrink-0 rounded-full bg-warning group-hover:hidden group-focus-within:hidden" aria-hidden="true"></span>
            <button type="button" class="relative z-10 btn btn-ghost btn-xs btn-circle hidden group-hover:inline-flex group-focus-within:inline-flex"
                aria-label="Marcar como leída" title="Marcar como leída" @click.stop.prevent="emit('read')">
                <svg class="size-3.5" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="m4.5 12.75 6 6 9-13.5" /></svg>
            </button>
        </template>
    </div>
</template>
