<script setup lang="ts">
/**
 * Un anuncio del mercado (/mercado): quién (con el check en el avatar si está verificado), su sello de
 * verificado con club y números enlazando a su ficha, posiciones coloreadas por línea, días, lo que
 * cuenta (plegado si es largo) y, abajo, reputación, interesados y el botón para hablarle en Discord
 * (allí está el chat privado del bot).
 */
import { computed, onBeforeUnmount, ref, useId } from "vue"
import { ANY, DAY_SHORT, DAYS, SECTION_LABEL, ago, listingTitle, positionLine, verifiedSummary, type MarketListing } from "@/lib/market"

const props = defineProps<{
    listing: MarketListing
    /** es tuyo (y puedes gestionarlo desde aquí) */
    mine?: boolean
    /** eres admin: moverlo de canal y borrarlo */
    admin?: boolean
    busy?: boolean
}>()
const emit = defineEmits<{ edit: []; remove: []; move: [to: MarketListing["section"]] }>()
const other = computed(() => (l.value.section === "competitive" ? "casual" : "competitive") as MarketListing["section"])

// Menú Gestionar / Moderar: popover (capa superior, así no lo recorta la tarjeta, que lleva overflow-hidden),
// colocado junto al botón al abrirse. Se cierra al pulsar fuera, con Esc, al hacer scroll o al elegir algo.
const menuId = `market-menu-${useId()}`
const menuBtn = ref<HTMLButtonElement | null>(null)
const menu = ref<HTMLElement | null>(null)
const closeMenu = () => menu.value?.hidePopover()
function onMenuToggle(e: Event) {
    const open = (e as ToggleEvent).newState === "open"
    if (open) placeMenu()
    for (const ev of ["scroll", "resize"] as const) (open ? addEventListener : removeEventListener)(ev, closeMenu, { capture: true, passive: true } as AddEventListenerOptions)
}
function placeMenu() {
    const btn = menuBtn.value?.getBoundingClientRect(), m = menu.value
    if (!btn || !m) return
    const gap = 6, { offsetWidth: w, offsetHeight: h } = m
    // Encima del botón si cabe; si no, debajo. Alineado a su derecha, sin salirse de la pantalla
    const top = btn.top - h - gap >= 8 ? btn.top - h - gap : Math.min(btn.bottom + gap, innerHeight - h - 8)
    const left = Math.max(8, Math.min(btn.right - w, innerWidth - w - 8))
    m.style.top = `${top}px`
    m.style.left = `${left}px`
}
function pick(run: () => void) {
    closeMenu()
    run()
}
onBeforeUnmount(() => { for (const ev of ["scroll", "resize"] as const) removeEventListener(ev, closeMenu, { capture: true } as EventListenerOptions) })
const l = computed(() => props.listing)

const title = computed(() => listingTitle(l.value))
const verified = computed(() => (l.value.verified ? verifiedSummary(l.value.verified) : null))
const anyPosition = computed(() => l.value.positions.includes(ANY) || !l.value.positions.length)
const dayOn = (d: string) => l.value.days.includes(ANY) || l.value.days.includes(d)
const LINE_CLASS = {
    gk: "bg-amber-400/20 text-amber-700 dark:text-amber-300",
    def: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
    mid: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    att: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
} as const
const chipClass = (p: string) => { const line = positionLine(p); return line ? LINE_CLASS[line] : "bg-base-300" }
/** Lo que cuenta: el jugador, su experiencia y qué busca; el equipo, sus requisitos */
const blocks = computed(() =>
    l.value.kind === "player"
        ? [{ label: "Experiencia", text: l.value.experience }, { label: "Qué busca, horario y contacto", text: l.value.lookingFor }]
        : [{ label: "Requisitos, liga, horario y contacto", text: l.value.requirements }],
)
// Texto largo: la tarjeta enseña un trozo (todas igual de altas) y «Ver más» abre el anuncio entero
const longText = computed(() => blocks.value.reduce((n, b) => n + (b.text?.length ?? 0), 0) > 220)
const dialog = ref<HTMLDialogElement | null>(null)
const openFull = () => dialog.value?.showModal()
const avatarFailed = ref(false)
const THUMB = "M7.493 18.5c-.425 0-.82-.236-.975-.632A7.48 7.48 0 0 1 6 15.125c0-1.75.599-3.358 1.602-4.634.151-.192.373-.309.6-.397.473-.183.89-.514 1.212-.924a9.042 9.042 0 0 1 2.861-2.4c.723-.384 1.35-.956 1.653-1.715a4.498 4.498 0 0 0 .322-1.672V2.75A.75.75 0 0 1 15 2a2.25 2.25 0 0 1 2.25 2.25c0 1.152-.26 2.243-.723 3.218-.266.558.107 1.282.725 1.282h3.126c1.026 0 1.945.694 2.054 1.715.045.422.068.85.068 1.285a11.95 11.95 0 0 1-2.649 7.521c-.388.482-.987.729-1.605.729H14.23c-.483 0-.964-.078-1.423-.23l-3.114-1.04a4.501 4.501 0 0 0-1.423-.23h-.777ZM2.331 10.727a11.969 11.969 0 0 0-.831 4.398 12 12 0 0 0 .52 3.507C2.28 19.482 3.105 20 3.994 20H4.9c.445 0 .72-.498.523-.898a8.963 8.963 0 0 1-.924-3.977c0-1.708.476-3.305 1.302-4.666.245-.403-.028-.959-.5-.959H4.25c-.832 0-1.612.453-1.918 1.227Z"
</script>

<template>
    <article class="market-card relative h-full overflow-hidden rounded-box bg-base-200 shadow-md ring-1 flex flex-col"
        :class="l.verified ? 'ring-success/35' : 'ring-base-content/5'">
        <!-- Franja de arriba: jugador (marca) o equipo; verde si está verificado -->
        <span class="absolute inset-x-0 top-0 h-1" aria-hidden="true"
            :class="l.verified ? 'bg-success' : l.kind === 'player' ? 'bg-brand' : 'bg-sky-500'"></span>

        <div class="p-4 sm:p-5 flex flex-col gap-4 flex-1">
            <header class="flex items-start gap-3">
                <span class="relative shrink-0">
                    <img v-if="l.avatarUrl && !avatarFailed" :src="l.avatarUrl" alt="" class="size-14 rounded-2xl object-cover bg-base-300 ring-2 ring-base-100" loading="lazy" @error="avatarFailed = true" />
                    <span v-else class="size-14 rounded-2xl bg-base-300 ring-2 ring-base-100 grid place-items-center text-xl font-black text-base-content/60" aria-hidden="true">{{ title.slice(0, 1).toUpperCase() }}</span>
                    <span v-if="!l.verified && l.linked" class="absolute -bottom-1 -right-1 grid place-items-center size-5 rounded-full bg-info text-info-content ring-2 ring-base-200" title="Discord vinculado a una cuenta de la comunidad">
                        <svg class="size-3" fill="none" stroke="currentColor" stroke-width="3" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M13.19 8.688a4.5 4.5 0 0 1 1.242 7.244l-4.5 4.5a4.5 4.5 0 0 1-6.364-6.364l1.757-1.757m13.35-.622 1.757-1.757a4.5 4.5 0 0 0-6.364-6.364l-4.5 4.5a4.5 4.5 0 0 0 1.242 7.244" /></svg>
                    </span>
                    <span v-if="l.verified" class="absolute -bottom-1 -right-1 grid place-items-center size-5 rounded-full bg-success text-success-content ring-2 ring-base-200" title="Jugador verificado">
                        <svg class="size-3" fill="none" stroke="currentColor" stroke-width="3.5" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="m4.5 12.75 6 6 9-13.5" /></svg>
                    </span>
                </span>
                <div class="flex-1 min-w-0">
                    <div class="flex items-start justify-between gap-2">
                        <h3 class="text-lg font-black leading-tight truncate" :title="title">{{ title }}</h3>
                        <span class="badge badge-sm font-bold shrink-0" :class="l.section === 'competitive' ? 'badge-primary' : 'bg-base-300 border-0 text-base-content/80'">{{ SECTION_LABEL[l.section] }}</span>
                    </div>
                    <p class="text-xs text-base-content/70 truncate">
                        <template v-if="l.kind === 'team'">Lo publica </template><span class="font-semibold">{{ l.displayName }}</span> · {{ ago(l.renewedAt) }}
                        <span v-if="mine" class="badge badge-xs badge-primary font-bold ml-1 align-middle">Tuyo</span>
                    </p>
                </div>
            </header>

            <!-- Verificado: cuenta de la comunidad con jugador de EA -->
            <component :is="verified?.href ? 'a' : 'div'" v-if="verified" :href="verified.href ?? undefined" target="_blank" rel="noopener"
                class="flex items-center gap-2.5 rounded-field bg-success/10 text-success px-3 py-2 text-sm font-semibold transition-colors"
                :class="verified.href ? 'hover:bg-success/20' : ''">
                <svg class="size-5 shrink-0" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" clip-rule="evenodd" d="M8.603 3.799A4.49 4.49 0 0 1 12 2.25c1.357 0 2.573.6 3.397 1.549a4.49 4.49 0 0 1 3.498 1.307 4.491 4.491 0 0 1 1.307 3.497A4.49 4.49 0 0 1 21.75 12a4.49 4.49 0 0 1-1.549 3.397 4.491 4.491 0 0 1-1.307 3.497 4.491 4.491 0 0 1-3.497 1.307A4.49 4.49 0 0 1 12 21.75a4.49 4.49 0 0 1-3.397-1.549 4.49 4.49 0 0 1-3.498-1.306 4.491 4.491 0 0 1-1.307-3.498A4.49 4.49 0 0 1 2.25 12c0-1.357.6-2.573 1.549-3.397a4.49 4.49 0 0 1 1.307-3.497 4.49 4.49 0 0 1 3.497-1.307Zm7.007 6.387a.75.75 0 1 0-1.22-.872l-3.236 4.53L9.53 12.22a.75.75 0 0 0-1.06 1.06l2.25 2.25a.75.75 0 0 0 1.14-.094l3.75-5.25Z" /></svg>
                <span class="flex-1 min-w-0 leading-tight">
                    <span class="block">{{ l.kind === "player" ? "Jugador verificado" : "Lo publica un jugador verificado" }}</span>
                    <span class="block text-xs font-medium opacity-90 truncate">{{ verified.text }}</span>
                </span>
                <span v-if="verified.href" class="shrink-0 inline-flex items-center gap-1 text-xs font-bold">
                    Ficha
                    <svg class="size-3.5" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M13.5 6H5.25A2.25 2.25 0 0 0 3 8.25v10.5A2.25 2.25 0 0 0 5.25 21h10.5A2.25 2.25 0 0 0 18 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" /></svg>
                </span>
            </component>

            <!-- Solo Discord vinculado (cuenta de la comunidad, sin jugador de EA todavía) -->
            <div v-else-if="l.linked" class="flex items-center gap-2.5 rounded-field bg-info/10 text-info px-3 py-2 text-sm font-semibold">
                <svg class="size-5 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M13.19 8.688a4.5 4.5 0 0 1 1.242 7.244l-4.5 4.5a4.5 4.5 0 0 1-6.364-6.364l1.757-1.757m13.35-.622 1.757-1.757a4.5 4.5 0 0 0-6.364-6.364l-4.5 4.5a4.5 4.5 0 0 0 1.242 7.244" /></svg>
                <span class="flex-1 min-w-0 leading-tight">
                    <span class="block">Discord vinculado</span>
                    <span class="block text-xs font-medium opacity-90">Tiene cuenta de la comunidad, sin jugador de EA todavía</span>
                </span>
            </div>

            <!-- Posiciones (coloreadas por línea) y días -->
            <div class="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2">
                <span class="text-[0.65rem] uppercase tracking-widest font-black text-base-content/50">{{ l.kind === "player" ? "Juega" : "Busca" }}</span>
                <div class="flex flex-wrap gap-1">
                    <span v-if="anyPosition" class="badge badge-sm border-0 bg-base-300 font-bold">Cualquier posición</span>
                    <span v-for="p in l.positions" v-else :key="p" class="badge badge-sm border-0 font-bold" :class="chipClass(p)">{{ p }}</span>
                </div>
                <span class="text-[0.65rem] uppercase tracking-widest font-black text-base-content/50">Días</span>
                <div class="flex gap-1" :aria-label="`Días: ${l.days.join(', ')}`">
                    <span v-for="d in DAYS" :key="d" class="size-6 grid place-items-center rounded-md text-[0.7rem] font-black"
                        :class="dayOn(d) ? 'bg-primary text-primary-content' : 'bg-base-300 text-base-content/35'" :title="d" aria-hidden="true">{{ DAY_SHORT[d] }}</span>
                </div>
            </div>

            <!-- Lo que cuenta (ocupa el alto que sobre: el pie queda abajo en todas) -->
            <div class="flex flex-col gap-2.5 text-sm" :class="longText ? 'folded' : ''">
                <p v-for="b in blocks" :key="b.label" class="whitespace-pre-line leading-relaxed">
                    <span class="block text-[0.65rem] uppercase tracking-widest font-black text-base-content/50 mb-0.5">{{ b.label }}</span>
                    <span :class="b.text ? '' : 'text-base-content/40'">{{ b.text || "Sin decir" }}</span>
                </p>
            </div>
            <button v-if="longText" type="button" class="btn btn-ghost btn-xs self-start -mt-2 gap-1" @click="openFull">
                Ver más
                <svg class="size-3.5" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M3.75 3.75v4.5m0-4.5h4.5m-4.5 0L9 9M3.75 20.25v-4.5m0 4.5h4.5m-4.5 0L9 15M20.25 3.75h-4.5m4.5 0v4.5m0-4.5L15 9m5.25 11.25h-4.5m4.5 0v-4.5m0 4.5L15 15" /></svg>
            </button>
            <!-- El anuncio entero -->
            <dialog ref="dialog" class="modal" closedby="any" :aria-label="`Anuncio de ${title}`">
                <div class="modal-box max-w-lg">
                    <h3 class="text-xl font-black">{{ title }}</h3>
                    <p class="text-xs text-base-content/70 mb-4">{{ l.displayName }} · {{ SECTION_LABEL[l.section] }} · {{ ago(l.renewedAt) }}</p>
                    <div class="flex flex-col gap-4 text-sm">
                        <p v-for="b in blocks" :key="b.label" class="whitespace-pre-line leading-relaxed">
                            <span class="block text-[0.65rem] uppercase tracking-widest font-black text-base-content/50 mb-0.5">{{ b.label }}</span>
                            <span :class="b.text ? '' : 'text-base-content/40'">{{ b.text || "Sin decir" }}</span>
                        </p>
                    </div>
                    <div class="modal-action">
                        <form method="dialog"><button class="btn btn-ghost">Cerrar</button></form>
                        <a v-if="l.discordUrl" :href="l.discordUrl" target="_blank" rel="noopener" class="btn bg-[#5865F2] hover:bg-[#4752c4] text-white border-0">Ver en Discord</a>
                    </div>
                </div>
                <form method="dialog" class="modal-backdrop"><button tabindex="-1">Cerrar</button></form>
            </dialog>
        </div>

        <!-- Pie: reputación, interesados y Discord -->
        <footer class="flex flex-wrap items-center justify-between gap-2 border-t border-base-content/10 bg-base-300/30 px-4 sm:px-5 py-3">
            <span class="flex items-center gap-3 text-xs text-base-content/70 tabular-nums">
                <span class="inline-flex items-center gap-1" :title="`${l.reputation.up} a favor en el Discord`">
                    <svg class="size-4 text-success" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path :d="THUMB" /></svg>
                    {{ l.reputation.up }}
                </span>
                <span class="inline-flex items-center gap-1" :title="`${l.reputation.down} en contra en el Discord`">
                    <svg class="size-4 text-error rotate-180" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path :d="THUMB" /></svg>
                    {{ l.reputation.down }}
                </span>
                <span v-if="l.interested" class="inline-flex items-center gap-1" :title="`${l.interested} ya le han escrito`">
                    <svg class="size-4" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M8.625 12a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0H8.25m4.125 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0H12m4.125 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0h-.375M21 12c0 4.556-4.03 8.25-9 8.25a9.764 9.764 0 0 1-2.555-.337A5.972 5.972 0 0 1 5.41 20.97a5.969 5.969 0 0 1-.474-.065 4.48 4.48 0 0 0 .978-2.025c.09-.457-.133-.901-.467-1.226C3.93 16.178 3 14.189 3 12c0-4.556 4.03-8.25 9-8.25s9 3.694 9 8.25Z" /></svg>
                    {{ l.interested }}
                </span>
            </span>
            <span class="flex items-center gap-2">
            <template v-if="mine || admin">
                <button ref="menuBtn" type="button" :popovertarget="menuId" class="btn btn-sm btn-ghost gap-1" :disabled="busy" :aria-label="mine ? 'Gestionar tu anuncio' : 'Moderar el anuncio'">
                    <span v-if="busy" class="loading loading-spinner loading-xs"></span>
                    <svg v-else class="size-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M10.343 3.94c.09-.542.56-.94 1.11-.94h1.093c.55 0 1.02.398 1.11.94l.149.894c.07.424.384.764.78.93.398.164.855.142 1.205-.108l.737-.527a1.125 1.125 0 0 1 1.45.12l.773.774c.39.389.44 1.002.12 1.45l-.527.737c-.25.35-.272.806-.107 1.204.165.397.505.71.93.78l.893.15c.543.09.94.559.94 1.109v1.094c0 .55-.397 1.02-.94 1.11l-.894.149c-.424.07-.764.383-.929.78-.165.398-.143.854.107 1.204l.527.738c.32.447.269 1.06-.12 1.45l-.774.773a1.125 1.125 0 0 1-1.449.12l-.738-.527c-.35-.25-.806-.272-1.203-.107-.398.165-.71.505-.781.929l-.149.894c-.09.542-.56.94-1.11.94h-1.094c-.55 0-1.019-.398-1.11-.94l-.148-.894c-.071-.424-.384-.764-.781-.93-.398-.164-.854-.142-1.204.108l-.738.527c-.447.32-1.06.269-1.45-.12l-.773-.774a1.125 1.125 0 0 1-.12-1.45l.527-.737c.25-.35.272-.806.108-1.204-.165-.397-.506-.71-.93-.78l-.894-.15c-.542-.09-.94-.56-.94-1.109v-1.094c0-.55.398-1.02.94-1.11l.894-.149c.424-.07.765-.383.93-.78.165-.398.143-.854-.108-1.204l-.526-.738a1.125 1.125 0 0 1 .12-1.45l.773-.773a1.125 1.125 0 0 1 1.45-.12l.737.527c.35.25.807.272 1.204.107.397-.165.71-.505.78-.929l.15-.894Z" /><path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" /></svg>
                    <span class="hidden sm:inline">{{ mine ? "Gestionar" : "Moderar" }}</span>
                </button>
                <!-- En el body: dentro de la tarjeta (que se mueve con el hover) se colocaba mal -->
                <Teleport to="body">
                    <ul :id="menuId" ref="menu" popover class="market-menu menu w-56 rounded-box bg-base-100 dark:bg-base-300 p-1.5 shadow-xl ring-1 ring-base-content/10" @toggle="onMenuToggle">
                        <li v-if="mine"><button type="button" @click="pick(() => emit('edit'))">Editar</button></li>
                        <li v-if="admin"><button type="button" @click="pick(() => emit('move', other))">Mover a {{ SECTION_LABEL[other] }}</button></li>
                        <li><button type="button" class="text-error" @click="pick(() => emit('remove'))">{{ mine ? "Borrar" : "Borrar (admin)" }}</button></li>
                    </ul>
                </Teleport>
            </template>
            <a v-if="l.discordUrl" :href="l.discordUrl" target="_blank" rel="noopener" class="discord-btn btn btn-sm gap-2 bg-[#5865F2] hover:bg-[#4752c4] text-white border-0">
                <svg class="size-4" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.211.375-.445.865-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.74 19.74 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.1 13.1 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.291a.074.074 0 0 1 .078-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.3 12.3 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.029ZM8.02 15.331c-1.183 0-2.157-1.086-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.095 2.157 2.42 0 1.332-.956 2.418-2.157 2.418Zm7.975 0c-1.183 0-2.157-1.086-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.095 2.157 2.42 0 1.332-.946 2.418-2.157 2.418Z" /></svg>
                Ver en Discord
            </a>
            </span>
        </footer>
    </article>
</template>

<style scoped>
/* Texto largo plegado: alto máximo y un degradado al final («Ver más» lo abre) */
.folded {
    max-height: 9.5rem;
    overflow: hidden;
    mask-image: linear-gradient(to bottom, #000 65%, transparent);
}
/* El popover viene centrado por defecto: se coloca a mano junto al botón (placeMenu) */
.market-menu {
    position: fixed;
    inset: auto;
    margin: 0;
}
/*
 * Cerrado, fuera. El `display: none` del navegador para los popover cerrados lo pisa el `display: flex`
 * de `.menu` (daisyUI): sin esto el menú se quedaba invisible pero pulsable encima de la tarjeta.
 */
.market-menu:not(:popover-open) {
    display: none;
}
@media (prefers-reduced-motion: no-preference) {
    .market-menu {
        transition: opacity 0.15s ease, translate 0.15s ease, display 0.15s allow-discrete, overlay 0.15s allow-discrete;
    }
    .market-menu:not(:popover-open) { opacity: 0; translate: 0 4px; }
    @starting-style {
        .market-menu:popover-open { opacity: 0; translate: 0 4px; }
    }
    .market-card { transition: translate 0.2s ease, box-shadow 0.2s ease; }
    .market-card:hover { translate: 0 -3px; box-shadow: 0 16px 32px -14px rgb(0 0 0 / 0.4); }
    .discord-btn svg { transition: rotate 0.3s cubic-bezier(0.34, 1.56, 0.64, 1); }
    .discord-btn:hover svg { rotate: -12deg; }
}
</style>
