<script setup lang="ts">
/**
 * Una notificación del historial: dice lo mismo que la campana de las webs (`notificationView`, en shared),
 * con el escudo del club y la hora. Pulsarla lleva a su sitio y la marca como leída; el ✓, sin moverse.
 */
import { computed } from "vue"
import { notificationView, type INotification } from "@trueno-proclub-services/shared"
import { BRAND_CLUBS, MARKET_URL } from "@/config/site"
import { RARITY_TEXT, TONE_ICON } from "@trueno-proclub-services/ui/lib/notificationTone"

const props = defineProps<{ item: INotification }>()
const emit = defineEmits<{ read: [] }>()

const club = computed(() => BRAND_CLUBS.find((c) => c.id === props.item.club) ?? null)
const view = computed(() => notificationView(props.item, { clubName: club.value?.name ?? "", clubWeb: club.value?.webUrl ?? "", accounts: "", market: MARKET_URL, when: false }))
const read = computed(() => !!props.item.readAt)
const time = computed(() => new Date(props.item.createdAt).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }))
const exact = computed(() => new Date(props.item.createdAt).toLocaleString("es-ES", { dateStyle: "long", timeStyle: "short" }))
</script>

<template>
    <div class="relative flex items-center gap-3 rounded-field px-2 sm:px-3 py-2.5 transition-colors hover:bg-base-content/5 focus-within:bg-base-content/5" :class="read ? '' : 'bg-primary/5'">
        <span class="relative grid place-items-center size-10 shrink-0 rounded-lg" :class="[TONE_ICON[view.tone], read ? 'opacity-70' : '']">
            <svg v-if="view.icon.svg" class="size-5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true" v-html="view.icon.svg"></svg>
            <svg v-else class="size-5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" clip-rule="evenodd" :d="view.icon.path!" /></svg>
            <span v-if="view.ended" class="absolute inset-x-2 top-1/2 h-0.5 -rotate-45 rounded-full bg-error/80" aria-hidden="true"></span>
        </span>
        <!-- El enlace cubre la fila; el ✓ va por encima -->
        <a :href="view.href" :target="view.external ? '_blank' : undefined" :rel="view.external ? 'noopener' : undefined"
            class="flex-1 min-w-0 leading-snug after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:rounded-field focus-visible:after:outline-2 focus-visible:after:outline-primary"
            @click="!read && emit('read')">
            <span class="flex items-center gap-1.5 text-[0.6875rem] uppercase tracking-widest font-black text-base-content/65">
                <img v-if="club" :src="club.logo" :alt="club.name" :title="club.name" class="size-3.5 object-contain" width="14" height="14" />
                <span class="truncate">{{ view.tag }}</span>
                <span class="sr-only">{{ read ? "(leída)" : "(sin leer)" }}</span>
            </span>
            <span class="block text-sm" :class="read ? 'font-medium text-base-content/80' : 'font-bold'">{{ view.title }}</span>
            <span class="block text-xs text-base-content/70">
                <template v-if="view.rarity"><span :class="RARITY_TEXT[view.rarity]">{{ view.rarityLabel }}</span> · </template>{{ view.sub }}
            </span>
        </a>
        <span class="flex flex-col items-end gap-1 shrink-0 self-start">
            <time :datetime="item.createdAt" :title="exact" class="text-xs text-base-content/65 tabular-nums">{{ time }}</time>
            <button v-if="!read" type="button" class="relative z-10 btn btn-ghost btn-xs btn-circle text-base-content/70 hover:text-primary" aria-label="Marcar como leída" title="Marcar como leída" @click="emit('read')">
                <svg class="size-4" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="m4.5 12.75 6 6 9-13.5" /></svg>
            </button>
        </span>
    </div>
</template>
