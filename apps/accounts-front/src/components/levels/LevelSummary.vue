<script setup lang="ts">
/** El nivel de alguien: escudo, cuánto le falta para el siguiente y su puesto en el ranking. Igual en web y accounts */
import { computed } from "vue"
import { casePoints, levelArtUrl, levelColor, levelProgress, type Standing } from "@trueno-proclub-services/shared"

const props = defineProps<{
    points: number
    standing?: Standing | null
    rankingHref: string
    /** es quien mira: se le habla de tú */
    you?: boolean
}>()
const progress = computed(() => levelProgress(props.points))
const color = computed(() => levelColor(progress.value.level.key).base)
const place = computed(() => {
    const s = props.standing
    if (!s) return ""
    const verb = props.you ? "Vas" : "Va"
    return s.next ? `${verb} ${s.rank}.º, a ${casePoints(s.next.left)} del ${s.next.rank}.º` : `${verb} ${s.rank}.º: nadie tiene más`
})
</script>

<template>
    <div class="flex items-center gap-3 sm:gap-4">
        <img :src="levelArtUrl('badge', progress.level.key)" alt="" width="56" height="56" class="size-14 shrink-0" />
        <div class="min-w-0 flex-1">
            <p class="font-black text-lg leading-tight">Nivel {{ progress.level.name }}</p>
            <template v-if="progress.next">
                <div class="h-2 rounded-full bg-base-content/10 overflow-hidden mt-1.5 max-w-md" aria-hidden="true">
                    <div class="h-full rounded-full" :style="{ width: `${Math.max(progress.ratio * 100, 2)}%`, background: color }"></div>
                </div>
                <p class="text-sm text-base-content/75 mt-1">{{ progress.left === 1 ? "Falta" : "Faltan" }} {{ casePoints(progress.left) }} para {{ progress.next.name }}</p>
            </template>
            <p class="text-sm text-base-content/75 mt-0.5"><template v-if="place">{{ place }}. </template><a :href="rankingHref" class="link font-semibold">Ver el ranking</a></p>
        </div>
    </div>
</template>
