<script setup lang="ts">
/**
 * Un anuncio del mercado (/mercado): quién, el sello de verificado (con su club y sus números, enlazando
 * a su ficha), posiciones, días, lo que cuenta, la reputación y el botón para hablar con él en Discord
 * (allí está el chat privado del bot). El texto largo se pliega.
 */
import { computed, ref } from "vue"
import { ANY, DAY_SHORT, DAYS, ago, listingTitle, verifiedSummary, type MarketListing } from "@/lib/market"

const props = defineProps<{ listing: MarketListing }>()
const l = computed(() => props.listing)

const title = computed(() => listingTitle(l.value))
const verified = computed(() => (l.value.verified ? verifiedSummary(l.value.verified) : null))
const anyPosition = computed(() => l.value.positions.includes(ANY) || !l.value.positions.length)
const dayOn = (d: string) => l.value.days.includes(ANY) || l.value.days.includes(d)
/** Lo que cuenta: el jugador, su experiencia y qué busca; el equipo, sus requisitos */
const blocks = computed(() =>
    l.value.kind === "player"
        ? [{ label: "Experiencia", text: l.value.experience }, { label: "Qué busca, horario y contacto", text: l.value.lookingFor }]
        : [{ label: "Requisitos, liga, horario y contacto", text: l.value.requirements }],
)
const open = ref(false)
const longText = computed(() => blocks.value.reduce((n, b) => n + (b.text?.length ?? 0), 0) > 220)
const avatarFailed = ref(false)
</script>

<template>
    <article class="market-card rounded-box bg-base-200 shadow-md ring-1 ring-base-content/5 p-5 flex flex-col gap-4"
        :class="l.verified ? 'ring-success/30' : ''">
        <header class="flex items-start gap-3">
            <img v-if="l.avatarUrl && !avatarFailed" :src="l.avatarUrl" :alt="''" class="size-12 rounded-full object-cover shrink-0 bg-base-300" loading="lazy" @error="avatarFailed = true" />
            <span v-else class="size-12 rounded-full bg-base-300 grid place-items-center font-black text-base-content/60 shrink-0" aria-hidden="true">{{ title.slice(0, 1).toUpperCase() }}</span>
            <div class="flex-1 min-w-0">
                <h3 class="text-lg font-black leading-tight truncate" :title="title">{{ title }}</h3>
                <p class="text-xs text-base-content/70 truncate">
                    <template v-if="l.kind === 'team'">Lo publica </template>{{ l.displayName }} · {{ ago(l.renewedAt) }}
                </p>
                <div class="flex flex-wrap items-center gap-1.5 mt-1.5">
                    <span class="badge badge-sm font-bold" :class="l.section === 'competitive' ? 'badge-primary' : 'bg-base-300 border-0 text-base-content/80'">{{ l.section === "competitive" ? "Competi" : "No competi" }}</span>
                    <span v-if="l.reputation.up || l.reputation.down" class="text-xs text-base-content/70 tabular-nums" :title="`${l.reputation.up} a favor y ${l.reputation.down} en contra en el Discord`">
                        👍 {{ l.reputation.up }} · 👎 {{ l.reputation.down }}
                    </span>
                </div>
            </div>
        </header>

        <!-- Verificado: cuenta de la comunidad con jugador de EA -->
        <component :is="verified?.href ? 'a' : 'div'" v-if="verified" :href="verified.href ?? undefined" target="_blank" rel="noopener"
            class="verified flex items-center gap-2 rounded-field bg-success/10 text-success px-3 py-2 text-sm font-semibold"
            :class="verified.href ? 'hover:bg-success/15' : ''">
            <svg class="size-4.5 shrink-0" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" clip-rule="evenodd" d="M8.603 3.799A4.49 4.49 0 0 1 12 2.25c1.357 0 2.573.6 3.397 1.549a4.49 4.49 0 0 1 3.498 1.307 4.491 4.491 0 0 1 1.307 3.497A4.49 4.49 0 0 1 21.75 12a4.49 4.49 0 0 1-1.549 3.397 4.491 4.491 0 0 1-1.307 3.497 4.491 4.491 0 0 1-3.497 1.307A4.49 4.49 0 0 1 12 21.75a4.49 4.49 0 0 1-3.397-1.549 4.49 4.49 0 0 1-3.498-1.306 4.491 4.491 0 0 1-1.307-3.498A4.49 4.49 0 0 1 2.25 12c0-1.357.6-2.573 1.549-3.397a4.49 4.49 0 0 1 1.307-3.497 4.49 4.49 0 0 1 3.497-1.307Zm7.007 6.387a.75.75 0 1 0-1.22-.872l-3.236 4.53L9.53 12.22a.75.75 0 0 0-1.06 1.06l2.25 2.25a.75.75 0 0 0 1.14-.094l3.75-5.25Z" /></svg>
            <span class="flex-1 min-w-0 leading-tight">
                <span class="block">{{ l.kind === "player" ? "Jugador verificado" : "Lo publica un jugador verificado" }}</span>
                <span class="block text-xs font-medium opacity-90 truncate">{{ verified.text }}</span>
            </span>
            <span v-if="verified.href" class="shrink-0 inline-flex items-center gap-1 text-xs font-bold">
                Ficha
                <svg class="size-3.5" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M13.5 6H5.25A2.25 2.25 0 0 0 3 8.25v10.5A2.25 2.25 0 0 0 5.25 21h10.5A2.25 2.25 0 0 0 18 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" /></svg>
            </span>
        </component>

        <!-- Posiciones y días -->
        <div class="flex flex-col gap-2">
            <div class="flex flex-wrap gap-1">
                <span class="text-[0.65rem] uppercase tracking-widest font-black text-base-content/50 w-full">{{ l.kind === "player" ? "Posiciones" : "Necesitan" }}</span>
                <span v-if="anyPosition" class="badge badge-sm badge-outline">Cualquiera</span>
                <span v-for="p in l.positions" v-else :key="p" class="badge badge-sm bg-base-300 border-0 font-bold">{{ p }}</span>
            </div>
            <div class="flex items-center gap-1" :aria-label="`Días: ${l.days.join(', ')}`">
                <span class="text-[0.65rem] uppercase tracking-widest font-black text-base-content/50 mr-1">Días</span>
                <span v-for="d in DAYS" :key="d" class="size-6 grid place-items-center rounded text-[0.7rem] font-black"
                    :class="dayOn(d) ? 'bg-primary text-primary-content' : 'bg-base-300 text-base-content/40'" :title="d" aria-hidden="true">{{ DAY_SHORT[d] }}</span>
            </div>
        </div>

        <!-- Lo que cuenta -->
        <div class="flex flex-col gap-2 text-sm" :class="!open && longText ? 'folded' : ''">
            <p v-for="b in blocks" :key="b.label" class="whitespace-pre-line">
                <span class="block text-[0.65rem] uppercase tracking-widest font-black text-base-content/50">{{ b.label }}</span>{{ b.text || "—" }}
            </p>
        </div>
        <button v-if="longText" type="button" class="btn btn-ghost btn-xs self-start -mt-2" @click="open = !open">{{ open ? "Ver menos" : "Ver más" }}</button>

        <footer class="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
            <span class="text-xs text-base-content/60">{{ l.interested ? `${l.interested} ${l.interested === 1 ? "interesado" : "interesados"}` : "" }}</span>
            <a v-if="l.discordUrl" :href="l.discordUrl" target="_blank" rel="noopener" class="btn btn-sm gap-2 bg-[#5865F2] hover:bg-[#4752c4] text-white border-0">
                <svg class="size-4" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.211.375-.445.865-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.74 19.74 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.1 13.1 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.291a.074.074 0 0 1 .078-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.3 12.3 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.029ZM8.02 15.331c-1.183 0-2.157-1.086-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.095 2.157 2.42 0 1.332-.956 2.418-2.157 2.418Zm7.975 0c-1.183 0-2.157-1.086-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.095 2.157 2.42 0 1.332-.946 2.418-2.157 2.418Z" /></svg>
                Hablar en Discord
            </a>
        </footer>
    </article>
</template>

<style scoped>
/* Texto largo plegado: alto máximo y un degradado al final («Ver más» lo abre) */
.folded {
    max-height: 9.5rem;
    overflow: hidden;
    mask-image: linear-gradient(to bottom, #000 70%, transparent);
}
@media (prefers-reduced-motion: no-preference) {
    .market-card { transition: translate 0.2s ease, box-shadow 0.2s ease; }
    .market-card:hover { translate: 0 -2px; box-shadow: 0 12px 28px -12px rgb(0 0 0 / 0.35); }
}
</style>
