<script setup lang="ts">
/**
 * Escudo de un club en el marcador: el de un club de la comunidad (config/club.ts) o, si es un rival
 * de fuera (no tenemos su escudo), un disco con sus iniciales. Los escudos de un solo color (SVG,
 * `logoMono`) se pintan con el color del texto usando el SVG como máscara, para que se vean en los
 * dos temas. Tamaño con `class` (size-16…). `vtName`: nombre de la View Transition (vuela al partido).
 */
import { computed } from "vue"
import { smallLogo, type ClubData } from "@/config/club"

const props = defineProps<{
    /** el club, si es de la comunidad */
    club?: ClubData | null
    /** su nombre (para las iniciales y el texto alternativo) */
    name: string
    vtName?: string
}>()

/** «Juncazo FC» → «JF» */
const initials = computed(() => props.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join(""))
const style = computed(() => (props.vtName ? { viewTransitionName: props.vtName } : undefined))
</script>

<template>
    <!-- La máscara va en línea (no en el CSS del componente): así la copia que vuela al partido se ve igual -->
    <span v-if="club?.logoMono" class="block shrink-0 bg-base-content" :style="[{ mask: `url(${club.logo}) center / contain no-repeat` }, style]" role="img" :aria-label="`Escudo de ${name}`"></span>
    <img v-else-if="club" :src="smallLogo(club)" :alt="`Escudo de ${name}`" class="block shrink-0 object-contain drop-shadow-lg" :style="style" />
    <span v-else class="shrink-0 rounded-full bg-base-content/10 ring-1 ring-base-content/15 grid place-items-center font-black text-base-content/65 crest-initials" :style="style" aria-hidden="true"><span>{{ initials }}</span></span>
</template>

<style scoped>
/* Las iniciales, a un tercio del disco (cqi: el ancho del disco, que es su contenedor) */
.crest-initials {
    container-type: inline-size;
}
.crest-initials > span {
    font-size: 1.5rem;
    line-height: 1;
}
@supports (font-size: 1cqi) {
    .crest-initials > span { font-size: 33cqi; }
}
</style>
