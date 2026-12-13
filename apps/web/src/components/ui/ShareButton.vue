<script setup lang="ts">
/**
 * «Compartir» de la ficha y del partido. Comparte el enlace del api (/share/…), no el de la web:
 * la web es estática y los bots de las vistas previas no ejecutan JS, así que solo ese enlace
 * trae la imagen y el texto propios (ver apps/api/src/routes/share.ts); al abrirlo lleva aquí.
 * En el móvil abre el menú de compartir del sistema; si no lo hay, copia el enlace.
 */
import { ref } from "vue"

const props = defineProps<{ url: string; title: string; text?: string }>()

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
    <button type="button" class="btn btn-ghost btn-xs rounded-lg gap-1.5 font-semibold text-base-content/70 hover:text-primary shrink-0"
        :title="`Compartir: ${title}`" @click="share">
        <svg v-if="!copied" class="size-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="M7.22 10.9a2.25 2.25 0 1 0 0 2.2m0-2.2c.18.32.28.7.28 1.1s-.1.78-.28 1.1m0-2.2 9.56-5.31m-9.56 7.51 9.56 5.31m0 0a2.25 2.25 0 1 0 3.93 2.19 2.25 2.25 0 0 0-3.93-2.19Zm0-12.82a2.25 2.25 0 1 0 3.93-2.19 2.25 2.25 0 0 0-3.93 2.19Z" />
        </svg>
        <svg v-else class="size-4 text-success" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="m4.5 12.75 6 6 9-13.5" />
        </svg>
        <span aria-live="polite">{{ copied ? "Enlace copiado" : "Compartir" }}</span>
    </button>
</template>
