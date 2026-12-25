<script setup lang="ts">
/**
 * «Compartir» de la ficha, del partido y de la química: comparte la URL normal de la página (lib/query.ts,
 * shareUrls), que trae su vista previa propia gracias al Worker apps/share-preview.
 * En el móvil abre el menú de compartir del sistema; si no lo hay, copia el enlace.
 */
import { ref } from "vue"

const props = withDefaults(defineProps<{
    url: string
    title: string
    text?: string
    /** "glass": cristal oscuro, sobre la cabecera de la ficha; "soft": suave, sobre una tarjeta */
    variant?: "glass" | "soft"
}>(), { variant: "soft" })

const copied = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined

async function share() {
    if (typeof navigator.share === "function") {
        try {
            await navigator.share({ url: props.url, title: props.title, text: props.text })
            return
        } catch (err) {
            // Cancelado por la persona: nada que hacer. Otro error: se copia el enlace
            if ((err as DOMException)?.name === "AbortError") return
        }
    }
    try {
        await navigator.clipboard.writeText(props.url)
        copied.value = true
        clearTimeout(timer)
        timer = setTimeout(() => (copied.value = false), 2000)
    } catch {
        window.prompt("Copia el enlace:", props.url)
    }
}
</script>

<template>
    <!-- En móvil solo el icono (redondo); desde sm, con el texto -->
    <button type="button" class="share-btn btn btn-sm btn-circle sm:w-auto sm:px-3 sm:rounded-full gap-1.5 font-bold shrink-0 border-0"
        :class="variant === 'glass' ? 'bg-black/35 hover:bg-black/55 text-white' : 'bg-base-content/8 hover:bg-primary/15 text-base-content/80 hover:text-primary'"
        :title="`Compartir: ${title}`" :aria-label="copied ? 'Copiado: enlace' : `Compartir: ${title}`" @click="share">
        <svg v-if="!copied" class="size-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="M7.22 10.9a2.25 2.25 0 1 0 0 2.2m0-2.2c.18.32.28.7.28 1.1s-.1.78-.28 1.1m0-2.2 9.56-5.31m-9.56 7.51 9.56 5.31m0 0a2.25 2.25 0 1 0 3.93 2.19 2.25 2.25 0 0 0-3.93-2.19Zm0-12.82a2.25 2.25 0 1 0 3.93-2.19 2.25 2.25 0 0 0-3.93 2.19Z" />
        </svg>
        <svg v-else class="size-4 text-success" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="m4.5 12.75 6 6 9-13.5" />
        </svg>
        <span class="hidden sm:inline" aria-live="polite">{{ copied ? "Copiado" : "Compartir" }}</span>
    </button>
</template>
