<script setup lang="ts">
/**
 * Tarjeta de un logro: icono, nombre, cómo se consigue, cuánta gente lo tiene y, si está a medias, la
 * barra con lo que falta.
 * Al pulsarla se abre su ventana (AchievementDetail) con lo demás. La misma en la web de los clubes y
 * en accounts (copia en cada app).
 *
 * - Conseguido: a color, según la rareza, y con la marca de «hecho». Sin conseguir, en gris.
 * - Los hitos que se repiten no llevan la marca (nunca se acaban): dicen cuántas veces van y lo que
 *   falta para el siguiente.
 * - Ocultos sin conseguir: `hiddenCount` los junta en una sola tarjeta con candado, que no se pulsa.
 * - Los especiales lucen más, con un borde que gira (`.halo`, en global.css): legendario conseguido =
 *   dorado y, al pasar el ratón, se amplía un poco con un brillo dorado y un reflejo que la cruza (sin
 *   inclinación 3D: con muchas tarjetas iba a tirones); muy raro (lo tiene menos del 5 % y lo tienes; no
 *   en los hitos que se repiten) = con el degradado de la marca (`halo-brand`, abajo).
 */
import { computed } from "vue"
import {
    ACHIEVEMENT_HIDDEN_ICON, achievementIcon, achievementRatio, achievementRemainingLabel,
    type AchievementRarity, type IAchievementDefinition, type IAchievementProgressValue
} from "@trueno-proclub-services/shared"

export interface AchievementTileItem {
    id: string
    def: Pick<IAchievementDefinition, "name" | "description" | "category" | "icon" | "rarity" | "points" | "metric" | "mode" | "step"> & Partial<Pick<IAchievementDefinition, "hidden">> & { unlockedPercent?: number, outOf?: number }
    unlocked: boolean
    /** oculto y sin desvelar a quien mira */
    secret: boolean
    /** veces conseguido (los hitos que se repiten) */
    times: number
    reached?: number
    unlockedAt?: Date | string
    /** partido en que se consiguió (el último, en los hitos); no lo tienen los de cuenta */
    matchId?: string
    /** cuánto le falta (o al siguiente escalón de un hito) */
    progress?: IAchievementProgressValue
    /** "Lo tiene el 12 % (3 jugadores)" */
    ownership?: string
}

const props = defineProps<{
    item: AchievementTileItem
    /** dato suelto a la derecha del nombre (la fecha, la rareza…), según cómo estén ordenados */
    meta?: string
    /** en segunda persona: «Te faltan…» (tus propios logros) */
    you?: boolean
    /** cuántos ocultos sin conseguir representa esta tarjeta */
    hiddenCount?: number
}>()
defineEmits<{ (e: "open", id: string): void }>()

/** Muy raro: lo tiene menos del 5 % de la gente. Solo con al menos 15: con menos, lo sería cualquiera que tenga uno solo */
const RARE_PERCENT = 5
const RARE_MIN_PEOPLE = 15
const shown = computed(() => props.item.unlocked && !props.item.secret)
/** Un oculto que quien mira sí puede ver (lo tiene, o es admin): se marca con un candado pequeño */
const revealed = computed(() => !!props.item.def.hidden && !props.item.secret)
const repeats = computed(() => props.item.def.mode === "infinite")
// Un oculto sin desvelar enseña su rareza (el color), pero sin halo: el de «muy raro» daría pistas de cuál es
const legendary = computed(() => shown.value && props.item.def.rarity === "legendary")
const veryRare = computed(() => shown.value && !legendary.value && !repeats.value
    && (props.item.def.outOf ?? 0) >= RARE_MIN_PEOPLE && (props.item.def.unlockedPercent ?? 100) < RARE_PERCENT)
const special = computed(() => legendary.value || veryRare.value)

/**
 * `tint`: el fondo de las tarjetas con halo. Tiene que ser opaco (si no, el halo se ve a
 * través) y parecerse al de la misma rareza sin halo.
 */
const RARITY: Record<AchievementRarity, { card: string, border: string, tint: string, icon: string }> = {
    common: { card: "border-base-content/15 bg-base-100", border: "border-base-content/15", tint: "bg-base-100", icon: "bg-base-300 text-base-content" },
    rare: { card: "border-sky-500/40 bg-sky-500/5", border: "border-sky-500/40", tint: "bg-base-200 bg-linear-to-b from-sky-500/10 to-sky-500/5", icon: "bg-sky-500/20 text-sky-700 dark:text-sky-300" },
    epic: { card: "border-violet-500/60 bg-violet-500/10", border: "border-violet-500/60", tint: "bg-base-200 bg-linear-to-b from-violet-500/15 to-violet-500/5", icon: "bg-violet-500/25 text-violet-700 dark:text-violet-200" },
    legendary: { card: "border-amber-500/70 bg-amber-500/10", border: "border-amber-500/70", tint: "bg-base-200 bg-linear-to-b from-amber-500/15 to-amber-500/5", icon: "bg-amber-400/30 text-amber-700 dark:text-amber-200" },
}

/** Relleno o contorno según se tenga; el candado si está oculto */
const icon = computed(() => (props.item.secret ? ACHIEVEMENT_HIDDEN_ICON : achievementIcon(props.item.def)))
const name = computed(() => (props.hiddenCount ? `${props.hiddenCount} ${props.hiddenCount === 1 ? "oculto" : "ocultos"}` : props.item.secret ? "Logro oculto" : props.item.def.name))
const description = computed(() => {
    if (!props.item.secret) return props.item.def.description
    if (props.item.unlocked) return "Consíguelo tú para ver cuál es"
    return props.hiddenCount && props.hiddenCount > 1 ? "Se desvelan al conseguirlos" : "Se desvela al conseguirlo"
})

/** La barra solo si ha empezado: a cero no dice nada */
const ratio = computed(() => (props.item.progress && !props.item.secret ? achievementRatio(props.item.def, props.item.progress) : 0))
const remaining = computed(() => {
    const p = props.item.progress
    if (!p || props.item.secret || p.current <= 0) return ""
    const left = achievementRemainingLabel(props.item.def, p, props.you)
    if (!repeats.value || !props.item.times) return left
    return `Conseguido ${props.item.times === 1 ? "1 vez" : `${props.item.times} veces`} · ${left.charAt(0).toLowerCase()}${left.slice(1)}`
})
</script>

<template>
    <!-- Legendario: al pasar el ratón se amplía con brillo dorado y un reflejo (ver .legend, abajo) -->
    <div class="w-full" :class="legendary ? 'legend' : ''">
        <!-- Borde animado solo en los especiales; el resto, tarjeta normal -->
        <div class="w-full h-full" :class="legendary ? 'halo halo-gold' : veryRare ? 'halo halo-brand' : ''">
            <span v-if="special" class="halo-ring" aria-hidden="true"></span>
            <!-- Dentro del borde animado, fondo opaco (si no, el brillo se ve a través) -->
            <component :is="hiddenCount ? 'div' : 'button'" :type="hiddenCount ? undefined : 'button'" :aria-haspopup="hiddenCount ? undefined : 'dialog'"
                class="tile w-full h-full rounded-xl border p-3 flex gap-3 items-center text-left"
                :class="[
                    special ? `text-base-content ${RARITY[item.def.rarity].border} ${RARITY[item.def.rarity].tint}` : item.unlocked ? RARITY[item.def.rarity].card : 'border-base-content/10',
                    item.secret ? 'border-dashed' : '',
                    hiddenCount ? '' : 'cursor-pointer hover:border-base-content/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
                ]"
                @click="hiddenCount ? undefined : $emit('open', item.id)">
                <span class="tile-icon relative shrink-0 size-11 rounded-xl grid place-items-center"
                    :class="item.unlocked ? RARITY[item.def.rarity].icon : 'bg-base-300 text-base-content/70'">
                    <svg v-if="item.unlocked" class="size-6" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true" v-html="icon.solid"></svg>
                    <svg v-else class="size-6" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24" aria-hidden="true" v-html="icon.outline"></svg>
                    <span v-if="item.unlocked && !repeats" class="absolute -right-1.5 -bottom-1.5 size-5 rounded-full bg-success text-success-content grid place-items-center ring-2 ring-base-100">
                        <svg class="size-3" fill="none" stroke="currentColor" stroke-width="3.5" viewBox="0 0 24 24" aria-hidden="true">
                            <path stroke-linecap="round" stroke-linejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                        </svg>
                        <span class="sr-only">Conseguido</span>
                    </span>
                </span>

                <span class="min-w-0 flex-1 block">
                    <span class="flex items-baseline justify-between gap-2">
                        <span class="font-bold leading-tight" :class="{ 'text-base-content/75': !item.unlocked }">
                            {{ name }}
                            <svg v-if="revealed" class="inline size-3.5 -mt-0.5 text-base-content/65" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" role="img" aria-label="Oculto"><title>Logro oculto</title><path stroke-linecap="round" stroke-linejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z" /></svg>
                        </span>
                        <span v-if="meta" class="shrink-0 text-xs text-base-content/65 tabular-nums">{{ meta }}</span>
                    </span>
                    <span class="block text-xs leading-snug text-base-content/75 mt-0.5">{{ description }}</span>
                    <template v-if="remaining">
                        <span class="block h-1.5 rounded-full bg-base-content/10 overflow-hidden mt-2" aria-hidden="true">
                            <span class="tile-bar block h-full rounded-full origin-left" :class="item.def.rarity === 'legendary' ? 'bg-amber-500' : 'bg-primary'" :style="{ width: `${Math.round(ratio * 100)}%` }"></span>
                        </span>
                        <span class="block text-xs text-base-content/75 tabular-nums mt-1">{{ remaining }}</span>
                    </template>
                    <span v-if="item.ownership && !item.secret" class="block text-xs text-base-content/65 tabular-nums mt-1">{{ item.ownership }}</span>
                </span>
            </component>
        </div>
    </div>
</template>

<style scoped>
.tile { transition: border-color 0.2s, scale 0.2s; }
@media (prefers-reduced-motion: no-preference) {
    /* La barra se llena al aparecer; el icono da un saltito al pasar el ratón y la tarjeta se hunde al pulsar */
    .tile-bar { animation: tile-bar 0.9s cubic-bezier(0.22, 1, 0.36, 1) 0.25s backwards; }
    .tile-icon { transition: scale 0.35s cubic-bezier(0.34, 1.56, 0.64, 1), rotate 0.35s cubic-bezier(0.34, 1.56, 0.64, 1); }
    button.tile:hover .tile-icon,
    button.tile:focus-visible .tile-icon { scale: 1.12; rotate: -6deg; }
    button.tile:active { scale: 0.98; }
}
/* En móvil, sin animar la barra: serían decenas de capas a la vez */
@media (hover: none), (pointer: coarse) {
    .tile-bar { animation: none; }
}
@keyframes tile-bar { from { scale: 0 1; } }

/*
 * Colores de la marca: rojo del City → granate del United (los de accounts). En accounts
 * salen de sus variables; en la web de los clubes, de estos valores.
 */
.halo-brand {
    --brand-a: var(--brand-from, #c80d0d);
    --brand-b: var(--brand-to, #b90a34);
    --halo-glow: var(--brand-a);
    --halo-still: linear-gradient(135deg, var(--brand-a), var(--brand-b));
    --halo-image: conic-gradient(transparent 160deg, var(--brand-a) 290deg, var(--brand-b));
}

/*
 * Legendario al pasar el ratón (o con el foco dentro): un poco más grande, brillo dorado alrededor y
 * un reflejo que la cruza una vez, como el de los esqueletos de carga. Solo transform, opacity y
 * sombra: nada que obligue a recolocar la página.
 */
.legend {
    position: relative;
    border-radius: 0.75rem;
    transition: transform 0.25s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.25s;
}
.legend::after {
    content: "";
    position: absolute;
    inset: 0;
    border-radius: inherit;
    pointer-events: none;
    background: linear-gradient(110deg, transparent 35%, rgb(255 236 179 / 0.35) 50%, transparent 65%) no-repeat;
    background-size: 250% 100%;
    background-position: 120% 0;
    opacity: 0;
}
.legend:hover,
.legend:focus-within {
    z-index: 1;
    transform: scale(1.03);
    box-shadow: 0 0 0 1px rgb(245 158 11 / 0.35), 0 8px 30px -6px rgb(245 158 11 / 0.55);
}
.legend:hover::after,
.legend:focus-within::after {
    animation: legend-shine 0.9s ease-out;
}
@keyframes legend-shine {
    from { opacity: 1; background-position: 120% 0; }
    to { opacity: 1; background-position: -20% 0; }
}
@media (prefers-reduced-motion: reduce) {
    .legend { transition: box-shadow 0.25s; }
    .legend:hover, .legend:focus-within { transform: none; }
    .legend:hover::after, .legend:focus-within::after { animation: none; }
}
</style>
