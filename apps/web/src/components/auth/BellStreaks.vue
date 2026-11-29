<script setup lang="ts">
/**
 * Un bloque de rachas en la campana (NavbarAccount): las que siguen en marcha y las que se acaban de
 * cortar, apagadas y con el icono tachado. Se usa para las tuyas y para las del equipo. Las
 * animaciones (`bell-item`, `bell-row`, `bell-ico`…) están en NavbarAccount.
 */
import { endedText, streakText, type EndedStreak, type Streak, type StreakKind } from "@/lib/myStreaks"

defineProps<{
    title: string
    streaks: Streak[]
    ended: EndedStreak[]
    /** a dónde lleva cada fila */
    href: string
    isNew: (s: Streak) => boolean
    isNewEnd: (s: EndedStreak) => boolean
    /** filas que van antes en el menú (para que la cascada al abrir siga de un bloque al siguiente) */
    start?: number
}>()
const emit = defineEmits<{ navigate: [] }>()

/** Icono (heroicons, sólido) y color de cada racha */
const LOOK: Record<StreakKind, { path: string; cls: string }> = {
    wins: { path: "M12.963 2.286a.75.75 0 0 0-1.071-.136 9.742 9.742 0 0 0-3.539 6.176 7.547 7.547 0 0 1-1.705-1.715.75.75 0 0 0-1.152-.082A9 9 0 1 0 15.68 4.534a7.46 7.46 0 0 1-2.717-2.248ZM15.75 14.25a3.75 3.75 0 1 1-7.313-1.172c.628.465 1.35.81 2.133 1a5.99 5.99 0 0 1 1.925-3.546 3.75 3.75 0 0 1 3.255 3.718Z", cls: "bg-orange-500/20 text-orange-600 dark:text-orange-300" },
    unbeaten: { path: "M12.516 2.17a.75.75 0 0 0-1.032 0 11.209 11.209 0 0 1-7.877 3.08.75.75 0 0 0-.722.515A12.74 12.74 0 0 0 2.25 9.75c0 5.942 4.064 10.933 9.563 12.348a.749.749 0 0 0 .374 0c5.499-1.415 9.563-6.406 9.563-12.348 0-1.39-.223-2.73-.635-3.985a.75.75 0 0 0-.722-.516l-.143.001c-2.996 0-5.717-1.17-7.734-3.08Z", cls: "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300" },
    scoring: { path: "M14.615 1.595a.75.75 0 0 1 .359.852L12.982 9.75h7.268a.75.75 0 0 1 .548 1.262l-10.5 11.25a.75.75 0 0 1-1.272-.71l1.992-7.302H3.75a.75.75 0 0 1-.548-1.262l10.5-11.25a.75.75 0 0 1 .913-.143Z", cls: "bg-primary/15 text-primary" },
    involved: { path: "M14.615 1.595a.75.75 0 0 1 .359.852L12.982 9.75h7.268a.75.75 0 0 1 .548 1.262l-10.5 11.25a.75.75 0 0 1-1.272-.71l1.992-7.302H3.75a.75.75 0 0 1-.548-1.262l10.5-11.25a.75.75 0 0 1 .913-.143Z", cls: "bg-sky-500/20 text-sky-700 dark:text-sky-300" },
    mvp: { path: "M10.788 3.21c.448-1.077 1.976-1.077 2.424 0l2.082 5.006 5.404.434c1.164.093 1.636 1.545.749 2.305l-4.117 3.527 1.257 5.273c.271 1.136-.964 2.033-1.96 1.425L12 18.354 7.373 21.18c-.996.608-2.231-.29-1.96-1.425l1.257-5.273-4.117-3.527c-.887-.76-.415-2.212.749-2.305l5.404-.434 2.082-5.005Z", cls: "bg-amber-400/30 text-amber-700 dark:text-amber-200" },
}
const day = (ts: number) => new Date(ts * 1000).toLocaleDateString("es-ES", { day: "numeric", month: "short" })
</script>

<template>
    <div v-if="streaks.length || ended.length" class="mb-2">
        <div class="flex items-center justify-between px-2 pt-1 pb-2">
            <span class="font-bold">{{ title }}</span>
            <span v-if="streaks.some(isNew) || ended.some(isNewEnd)" class="badge badge-warning badge-sm font-bold">Novedades</span>
        </div>
        <ul class="menu w-full p-0 gap-1">
            <li v-for="(r, i) in streaks" :key="r.kind" class="bell-item" :style="{ '--i': (start ?? 0) + i + 1 }">
                <a :href="href" class="bell-row flex items-center gap-3 px-2 py-1.5" :class="isNew(r) ? 'bg-warning/10' : ''" @click="emit('navigate')">
                    <span class="bell-ico grid place-items-center size-8 shrink-0 rounded-lg" :class="[LOOK[r.kind].cls, r.kind === 'wins' ? 'bell-flame' : '']">
                        <svg class="size-4.5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" clip-rule="evenodd" :d="LOOK[r.kind].path" /></svg>
                    </span>
                    <span class="flex-1 min-w-0 leading-tight">
                        <span class="block text-sm font-semibold">{{ streakText(r) }}</span>
                        <span class="block text-[11px] text-base-content/60">Desde el {{ day(r.since) }}</span>
                    </span>
                    <span v-if="isNew(r)" class="bell-dot size-2 shrink-0 rounded-full bg-warning" aria-label="Ha crecido"></span>
                </a>
            </li>
            <li v-for="(r, i) in ended" :key="'ended-' + r.kind" class="bell-item" :style="{ '--i': (start ?? 0) + streaks.length + i + 1 }">
                <a :href="href" class="bell-row flex items-center gap-3 px-2 py-1.5" :class="isNewEnd(r) ? 'bg-warning/10' : ''" @click="emit('navigate')">
                    <span class="bell-ico relative grid place-items-center size-8 shrink-0 rounded-lg bg-base-300 text-base-content/50">
                        <svg class="size-4.5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" clip-rule="evenodd" :d="LOOK[r.kind].path" /></svg>
                        <span class="absolute inset-x-1.5 top-1/2 h-0.5 -rotate-45 rounded-full bg-error/80" aria-hidden="true"></span>
                    </span>
                    <span class="flex-1 min-w-0 leading-tight">
                        <span class="block text-sm font-semibold text-base-content/80">{{ endedText(r) }}</span>
                        <span class="block text-[11px] text-base-content/60">Se cortó el {{ day(r.endedAt) }}</span>
                    </span>
                    <span v-if="isNewEnd(r)" class="bell-dot size-2 shrink-0 rounded-full bg-warning" aria-label="Nueva"></span>
                </a>
            </li>
        </ul>
    </div>
</template>
