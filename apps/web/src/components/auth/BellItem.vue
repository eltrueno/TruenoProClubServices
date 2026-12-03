<script setup lang="ts">
/**
 * Una notificación de la campana (useMyAchievements → BellItem): un logro tuyo, una racha que ha
 * crecido o una que se ha cortado (tuya o del equipo). Pulsarla te lleva a su sitio y la marca como
 * leída; la ✕ la marca sin moverte. Las animaciones (`bell-row`, `bell-ico`…) están en NavbarAccount.
 */
import { computed } from "vue"
import { ACHIEVEMENT_RARITY_LABELS, achievementIcon } from "@trueno-proclub-services/shared"
import { CLUB } from "@/config/club"
import { routes } from "@/lib/query"
import { endedText, streakText, type StreakKind } from "@/lib/myStreaks"
import type { BellItem } from "@/composables/useMyAchievements"

const props = defineProps<{ item: BellItem; playerId: string | null }>()
const emit = defineEmits<{ read: []; navigate: [] }>()

/** Icono (heroicons, sólido) y color de cada racha */
const LOOK: Record<StreakKind, { path: string; cls: string }> = {
    wins: { path: "M12.963 2.286a.75.75 0 0 0-1.071-.136 9.742 9.742 0 0 0-3.539 6.176 7.547 7.547 0 0 1-1.705-1.715.75.75 0 0 0-1.152-.082A9 9 0 1 0 15.68 4.534a7.46 7.46 0 0 1-2.717-2.248ZM15.75 14.25a3.75 3.75 0 1 1-7.313-1.172c.628.465 1.35.81 2.133 1a5.99 5.99 0 0 1 1.925-3.546 3.75 3.75 0 0 1 3.255 3.718Z", cls: "bg-orange-500/20 text-orange-600 dark:text-orange-300" },
    unbeaten: { path: "M12.516 2.17a.75.75 0 0 0-1.032 0 11.209 11.209 0 0 1-7.877 3.08.75.75 0 0 0-.722.515A12.74 12.74 0 0 0 2.25 9.75c0 5.942 4.064 10.933 9.563 12.348a.749.749 0 0 0 .374 0c5.499-1.415 9.563-6.406 9.563-12.348 0-1.39-.223-2.73-.635-3.985a.75.75 0 0 0-.722-.516l-.143.001c-2.996 0-5.717-1.17-7.734-3.08Z", cls: "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300" },
    scoring: { path: "M14.615 1.595a.75.75 0 0 1 .359.852L12.982 9.75h7.268a.75.75 0 0 1 .548 1.262l-10.5 11.25a.75.75 0 0 1-1.272-.71l1.992-7.302H3.75a.75.75 0 0 1-.548-1.262l10.5-11.25a.75.75 0 0 1 .913-.143Z", cls: "bg-primary/15 text-primary" },
    involved: { path: "M14.615 1.595a.75.75 0 0 1 .359.852L12.982 9.75h7.268a.75.75 0 0 1 .548 1.262l-10.5 11.25a.75.75 0 0 1-1.272-.71l1.992-7.302H3.75a.75.75 0 0 1-.548-1.262l10.5-11.25a.75.75 0 0 1 .913-.143Z", cls: "bg-sky-500/20 text-sky-700 dark:text-sky-300" },
    mvp: { path: "M10.788 3.21c.448-1.077 1.976-1.077 2.424 0l2.082 5.006 5.404.434c1.164.093 1.636 1.545.749 2.305l-4.117 3.527 1.257 5.273c.271 1.136-.964 2.033-1.96 1.425L12 18.354 7.373 21.18c-.996.608-2.231-.29-1.96-1.425l1.257-5.273-4.117-3.527c-.887-.76-.415-2.212.749-2.305l5.404-.434 2.082-5.005Z", cls: "bg-amber-400/30 text-amber-700 dark:text-amber-200" },
}
const RARITY_ICON = {
    common: "bg-base-300 text-base-content",
    rare: "bg-sky-500/20 text-sky-700 dark:text-sky-300",
    epic: "bg-violet-500/25 text-violet-700 dark:text-violet-200",
    legendary: "bg-amber-400/30 text-amber-700 dark:text-amber-200",
} as const
const RARITY_TEXT = {
    common: "text-base-content/60",
    rare: "text-sky-700 dark:text-sky-300",
    epic: "text-violet-700 dark:text-violet-300",
    legendary: "text-amber-700 dark:text-amber-300",
} as const

const day = (ms: number) => new Date(ms).toLocaleDateString("es-ES", { day: "numeric", month: "short" })
const ago = (ms: number) => {
    const d = Math.floor((Date.now() - ms) / 86_400_000)
    if (d < 1) return "hoy"
    if (d === 1) return "ayer"
    if (d < 30) return `hace ${d} días`
    return day(ms)
}

/** A dónde lleva: tus logros o tu forma (tu ficha); las del equipo, a los partidos */
const href = computed(() => {
    const i = props.item
    if (i.team || !props.playerId) return "/partidos"
    return routes.player(props.playerId, i.kind === "achievement" ? "achievements" : "form")
})
/** De quién es (arriba, en pequeño) */
const tag = computed(() => (props.item.kind === "achievement" ? "Logro" : props.item.team ? CLUB.name : "Tu racha"))

function go() {
    emit("read")
    emit("navigate")
}
</script>

<template>
    <div class="bell-row group relative flex items-center gap-3 rounded-field px-2 py-1.5 hover:bg-base-300/60 focus-within:bg-base-300/60">
        <!-- El icono -->
        <span v-if="item.kind === 'achievement'" class="bell-ico grid place-items-center size-9 shrink-0 rounded-lg"
            :class="[RARITY_ICON[item.achievement.rarity], item.achievement.rarity === 'legendary' ? 'bell-legend' : '']">
            <svg v-if="item.achievement.def" class="size-5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true" v-html="achievementIcon(item.achievement.def).solid"></svg>
        </span>
        <span v-else-if="item.kind === 'streak'" class="bell-ico grid place-items-center size-9 shrink-0 rounded-lg"
            :class="[LOOK[item.streak.kind].cls, item.streak.kind === 'wins' ? 'bell-flame' : '']">
            <svg class="size-5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" clip-rule="evenodd" :d="LOOK[item.streak.kind].path" /></svg>
        </span>
        <span v-else class="bell-ico relative grid place-items-center size-9 shrink-0 rounded-lg bg-base-300 text-base-content/50">
            <svg class="size-5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" clip-rule="evenodd" :d="LOOK[item.streak.kind].path" /></svg>
            <span class="absolute inset-x-1.5 top-1/2 h-0.5 -rotate-45 rounded-full bg-error/80" aria-hidden="true"></span>
        </span>

        <!-- El texto (todo el bloque es el enlace: te lleva y la marca como leída) -->
        <a :href="href" class="flex-1 min-w-0 leading-tight after:absolute after:inset-0 after:content-['']" @click="go">
            <span class="block text-[0.65rem] uppercase tracking-widest font-black text-base-content/50">{{ tag }}</span>
            <template v-if="item.kind === 'achievement'">
                <span class="block text-sm font-semibold truncate">{{ item.achievement.name }}<span v-if="item.achievement.reached"> · {{ item.achievement.reached }}</span></span>
                <span class="block text-[11px] text-base-content/60">
                    <span :class="RARITY_TEXT[item.achievement.rarity]">{{ ACHIEVEMENT_RARITY_LABELS[item.achievement.rarity] }}</span> · +{{ item.achievement.points }} pts · {{ ago(item.at) }}
                </span>
            </template>
            <template v-else-if="item.kind === 'streak'">
                <span class="block text-sm font-semibold">{{ streakText(item.streak) }}</span>
                <span class="block text-[11px] text-base-content/60">Desde el {{ day(item.streak.since * 1000) }}</span>
            </template>
            <template v-else>
                <span class="block text-sm font-semibold text-base-content/80">{{ endedText(item.streak) }}</span>
                <span class="block text-[11px] text-base-content/60">Se cortó el {{ day(item.at) }}</span>
            </template>
        </a>

        <!-- Sin leer: el punto; al pasar por la fila, la ✕ para marcarla como leída -->
        <span class="bell-dot size-2 shrink-0 rounded-full bg-warning group-hover:hidden group-focus-within:hidden" aria-hidden="true"></span>
        <button type="button" class="relative z-10 btn btn-ghost btn-xs btn-circle hidden group-hover:inline-flex group-focus-within:inline-flex"
            aria-label="Marcar como leída" title="Marcar como leída" @click.stop.prevent="emit('read')">
            <svg class="size-3.5" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="m4.5 12.75 6 6 9-13.5" /></svg>
        </button>
    </div>
</template>
