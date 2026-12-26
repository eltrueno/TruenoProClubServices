<script setup lang="ts">
/**
 * Tarjeta de una pareja (pestaña Química): las caras de los dos con un corazón (encajan), un corazón
 * roto (les cuesta) o un enlace (ni fu ni fa) en medio, un anillo con el % de victorias juntos que se
 * rellena al aparecer y tres frases que lo explican. Oscura en los dos temas, con el verde, el rojo o
 * el gris de fondo. Toda la tarjeta lleva al Comparador con ese compañero, menos el botón de compartir,
 * que comparte esta pareja con su propia imagen.
 */
import { computed } from "vue"
import { chemistryKind, type Mate } from "@trueno-proclub-services/shared"
import { useMembers } from "@/composables/useMembers"
import { onPlayerImageError } from "@/lib/playerImage"
import { routes } from "@/lib/query"
import ShareButton from "@/components/ui/ShareButton.vue"

const props = defineProps<{
    mate: Mate
    playerId: string
    playerName: string
    label: string
    shareUrl: string
    /** menos partidos juntos que el mínimo: se avisa de que es poco fiable */
    few?: boolean
}>()

const { imageFor } = useMembers()

const kind = computed(() => chemistryKind(props.mate))

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`
const fmt = (n: number, d = 0) => n.toLocaleString("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d })
const deltaText = computed(() => {
    const m = props.mate
    if (m.winRateWithout === null) return "Siempre han jugado juntos"
    const v = Math.round(m.winDelta)
    if (v === 0) return "Las mismas victorias que sin él"
    return `${v > 0 ? "+" : "−"}${fmt(Math.abs(v))} % ${v > 0 ? "más" : "menos"} victorias que sin él`
})
const lines = computed(() => {
    const m = props.mate
    return [
        `Juntos han ganado ${m.wins} de ${m.games} (${plural(m.ties, "empate")}, ${plural(m.losses, "derrota")}).`,
        m.winRateWithout === null ? "No hay partidos sin él con los que comparar." : `Sin ${m.playerName}, gana el ${fmt(m.winRateWithout)} % de sus partidos.`,
        m.ratingWithout === null ? `Su nota media juntos: ${fmt(m.rating, 1)}.` : `Su nota: ${fmt(m.rating, 1)} con él y ${fmt(m.ratingWithout, 1)} sin él.`,
    ]
})

// Anillo: circunferencia de r = 42
const C = 2 * Math.PI * 42
const dash = computed(() => `${(Math.max(0, Math.min(100, props.mate.winRate)) / 100) * C} ${C}`)
const href = computed(() => `${routes.player(props.playerId, "compare")}&vs=${encodeURIComponent(props.mate.playerId)}`)
</script>

<template>
    <article class="duo group relative isolate overflow-hidden rounded-3xl p-4 sm:p-6 text-white text-left flex flex-col gap-5" :class="kind">
        <div class="flex items-center justify-between gap-3">
            <span class="rounded-full px-3 py-1 text-[0.6875rem] font-black uppercase tracking-[0.18em] bg-black/30 backdrop-blur-sm ring-1 ring-white/15">{{ label }}</span>
            <span v-if="few" class="text-[0.6875rem] font-bold text-white/70" title="Con tan pocos partidos el dato cambia mucho de un partido a otro">Pocos partidos: tómalo con pinzas</span>
        </div>

        <!-- Las dos caras con el corazón en medio (en móvil, los nombres debajo) -->
        <div class="flex flex-col sm:flex-row items-center gap-3 sm:gap-4">
            <div class="flex items-center shrink-0">
                <span class="face size-16 sm:size-20 rounded-full overflow-hidden ring-4 bg-black/30">
                    <img :src="imageFor(playerId)" alt="" class="w-full h-full object-contain object-top scale-[1.6] origin-top" @error="onPlayerImageError" />
                </span>
                <span class="heart -mx-3 z-10 size-9 rounded-full grid place-items-center ring-4" aria-hidden="true">
                    <!-- Se anima este span y no el svg: así el movimiento lo hace la gráfica, sin repintar -->
                    <span class="beat">
                    <!-- Corazón -->
                    <svg v-if="kind === 'good'" class="size-5" viewBox="0 0 24 24" fill="currentColor"><path d="m11.645 20.91-.007-.003-.022-.012a15.247 15.247 0 0 1-.383-.218 25.18 25.18 0 0 1-4.244-3.17C4.688 15.36 2.25 12.174 2.25 8.25 2.25 5.322 4.714 3 7.688 3A5.5 5.5 0 0 1 12 5.052 5.5 5.5 0 0 1 16.313 3c2.973 0 5.437 2.322 5.437 5.25 0 3.925-2.438 7.111-4.739 9.256a25.175 25.175 0 0 1-4.244 3.17 15.247 15.247 0 0 1-.383.219l-.022.012-.007.004-.003.001a.752.752 0 0 1-.704 0l-.003-.001Z" /></svg>
                    <!-- Corazón roto: el mismo corazón con una grieta del color del fondo -->
                    <svg v-else-if="kind === 'bad'" class="size-5" viewBox="0 0 24 24">
                        <path fill="currentColor" d="m11.645 20.91-.007-.003-.022-.012a15.247 15.247 0 0 1-.383-.218 25.18 25.18 0 0 1-4.244-3.17C4.688 15.36 2.25 12.174 2.25 8.25 2.25 5.322 4.714 3 7.688 3A5.5 5.5 0 0 1 12 5.052 5.5 5.5 0 0 1 16.313 3c2.973 0 5.437 2.322 5.437 5.25 0 3.925-2.438 7.111-4.739 9.256a25.175 25.175 0 0 1-4.244 3.17 15.247 15.247 0 0 1-.383.219l-.022.012-.007.004-.003.001a.752.752 0 0 1-.704 0l-.003-.001Z" />
                        <path fill="none" stroke="var(--crack)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M12 5.2 10.4 9.4l3 2.4-2.2 3.6 1 2.6" />
                    </svg>
                    <!-- Ni fu ni fa: un enlace -->
                    <svg v-else class="size-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M13.19 8.688a4.5 4.5 0 0 1 1.242 7.244l-4.5 4.5a4.5 4.5 0 0 1-6.364-6.364l1.757-1.757m13.35-.622 1.757-1.757a4.5 4.5 0 0 0-6.364-6.364l-4.5 4.5a4.5 4.5 0 0 0 1.242 7.244" /></svg>
                    </span>
                </span>
                <span class="face size-16 sm:size-20 rounded-full overflow-hidden ring-4 bg-black/30">
                    <img :src="imageFor(mate.playerId)" alt="" class="w-full h-full object-contain object-top scale-[1.6] origin-top" @error="onPlayerImageError" />
                </span>
            </div>
            <div class="min-w-0 max-w-full text-center sm:text-left">
                <p class="text-xs text-white/70 truncate">{{ playerName }} +</p>
                <p class="text-xl sm:text-2xl font-black leading-tight truncate group-hover:underline underline-offset-4">{{ mate.playerName }}</p>
                <p class="text-xs text-white/70">{{ mate.games }} {{ mate.games === 1 ? "partido" : "partidos" }} juntos</p>
            </div>
        </div>

        <!-- Anillo con el % de victorias juntos y lo que significa -->
        <div class="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-5">
            <div class="relative size-28 shrink-0 self-center sm:self-auto" role="img" :aria-label="`${fmt(mate.winRate)} % de victorias juntos`">
                <svg class="size-full -rotate-90" viewBox="0 0 100 100" aria-hidden="true">
                    <circle cx="50" cy="50" r="42" fill="none" stroke="rgb(255 255 255 / 0.12)" stroke-width="9" />
                    <circle class="ring-fill" cx="50" cy="50" r="42" fill="none" stroke="var(--tone)" stroke-width="9" stroke-linecap="round"
                        :stroke-dasharray="dash" :style="{ '--c': C }" />
                </svg>
                <span class="absolute inset-0 grid place-content-center text-center leading-none">
                    <span class="text-2xl sm:text-3xl font-black tabular-nums">{{ fmt(mate.winRate) }}%</span>
                    <span class="mt-1 text-[0.6875rem] font-black uppercase tracking-widest text-white/75">victorias</span>
                </span>
            </div>
            <div class="min-w-0">
                <p class="text-lg sm:text-xl font-black leading-tight" :class="kind === 'good' ? 'text-success' : kind === 'bad' ? 'text-error' : ''">{{ deltaText }}</p>
                <ul class="mt-2 flex flex-col gap-1 text-sm text-white/85">
                    <li v-for="l in lines" :key="l">{{ l }}</li>
                </ul>
            </div>
        </div>

        <div class="mt-auto flex items-center justify-between gap-3">
            <!-- El enlace se estira a toda la tarjeta (after); el botón queda por encima -->
            <a :href="href" :title="`Compararle con ${mate.playerName}`"
                class="compare inline-flex items-center gap-1 text-[0.7rem] font-black uppercase tracking-widest text-white/75 group-hover:text-white transition-colors after:absolute after:inset-0">
            Compararlos<span class="sr-only"> ({{ mate.playerName }})</span>
            <svg class="size-3.5 transition-transform group-hover:translate-x-0.5" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M5 12h14m-5-5 5 5-5 5" /></svg>
            </a>
            <span class="relative z-1"><ShareButton variant="glass" :url="shareUrl" :title="`Química: ${playerName} + ${mate.playerName}`" /></span>
        </div>
    </article>
</template>

<style scoped>
.duo {
    --tone: var(--color-success);
    --crack: #0b0c10;
    background:
        radial-gradient(80% 100% at 0% 0%, color-mix(in oklab, var(--tone) 55%, transparent), transparent 70%),
        linear-gradient(160deg, color-mix(in oklab, var(--tone) 30%, #0b0c10), #0b0c10);
    box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.1), 0 20px 40px -24px color-mix(in oklab, var(--tone) 70%, black);
    transition: translate 0.3s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.3s;
}
.duo.bad { --tone: var(--color-error); }
.duo.even { --tone: #8b93a5; }
.duo:hover { translate: 0 -3px; box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.25), 0 26px 50px -24px color-mix(in oklab, var(--tone) 80%, black); }
/* El foco del enlace se ve en la tarjeta entera, que es lo que se pulsa */
.compare:focus-visible { outline: none; }
.duo:has(.compare:focus-visible) { outline: 3px solid var(--tone); outline-offset: 3px; }
.face { --tw-ring-color: #0b0c10; }
/* Recortado: así el navegador sabe que lo que late no sale de aquí y no sube de capa lo de alrededor */
.heart { overflow: hidden; }
.heart { background: var(--tone); color: #fff; --tw-ring-color: #0b0c10; --crack: color-mix(in oklab, var(--tone) 100%, black 0%); }
.heart svg path[stroke] { stroke: var(--tone); }
.text-success { color: color-mix(in oklab, var(--color-success) 80%, white); }
.text-error { color: color-mix(in oklab, var(--color-error) 70%, white); }

/* El anillo se rellena al aparecer; el corazón late (el roto tiembla) */
@keyframes fill { from { stroke-dasharray: 0 var(--c); } }
@keyframes beat { 50% { scale: 1.18; } }
@keyframes shake { 0%, 100% { rotate: 0deg; } 25% { rotate: -10deg; } 75% { rotate: 10deg; } }
@media (prefers-reduced-motion: no-preference) {
    .ring-fill { animation: fill 1.1s cubic-bezier(0.22, 1, 0.36, 1) 0.2s backwards; }
    .duo.good .beat { animation: beat 1.6s ease-in-out infinite; }
    .duo.bad .beat { animation: shake 2.4s ease-in-out infinite; }
}
/* Sin efectos completos, el anillo ya relleno: se repinta en cada fotograma, y hay uno por tarjeta */
:root:not([data-fx="full"]) .ring-fill { animation: none; }
@media (prefers-reduced-motion: reduce) {
    .duo { transition: none; }
}
</style>
