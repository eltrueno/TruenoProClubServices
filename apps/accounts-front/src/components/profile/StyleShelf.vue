<script setup lang="ts">
/**
 * Lo que se puede elegir de una cosa (fondo, marco o título): lo que tienes, en grupos, o lo que te falta, con cómo se
 * consigue. Lo que falta también se pulsa: se ve puesto en la vista previa, pero no se guarda.
 */
import { computed, ref } from "vue"
import { backgroundUrl, levelArtUrl, type BackgroundKey } from "@trueno-proclub-services/shared"
import { PLAYER_PLACEHOLDER, onPlayerImageError } from "@trueno-proclub-services/ui/lib/playerImage"
import type { StyleField, StyleItem, StyleShelf } from "@/lib/profileStyle"

const props = defineProps<{ field: StyleField; shelf: StyleShelf; chosen: string | null; trying: string | null; /** para ver los marcos puestos */ image: string | null; background: BackgroundKey | null }>()
const emit = defineEmits<{ pick: [key: string | null]; try: [key: string | null] }>()

const view = ref<"mine" | "locked">("mine")
const show = (v: "mine" | "locked") => { view.value = v; emit("try", null) }
/** Los fondos son muchos: de grupo en grupo, empezando por el del que lleva */
const byGroup = props.field === "background"
const group = ref(props.shelf.groups.find((g) => g.items.some((i) => i.key === props.chosen))?.title)
const groups = computed(() => {
    const all = props.shelf.groups
    return byGroup ? [all.find((g) => g.title === group.value) ?? all[0]!] : all
})
const mine = computed(() => props.shelf.groups.reduce((n, g) => n + g.items.filter((i) => i.key !== null || i.frame).length, 0))
const missing = computed(() => props.shelf.locked.length + props.shelf.secrets)
const WORDS = { background: ["un fondo secreto", "fondos secretos"], frame: ["un marco secreto", "marcos secretos"], title: ["un título secreto", "títulos secretos"] } as const
const secrets = computed(() => {
    const n = props.shelf.secrets, [one, many] = WORDS[props.field]
    return n ? `${props.shelf.locked.length ? "Y " : "Hay "}${n === 1 ? `${one}, que se consigue` : `${n} ${many}, que se consiguen`} con logros ocultos.` : ""
})
/** El punto medio, al final de la línea y no al principio de la siguiente */
const label = (name: string) => name.replace(" · ", "\u00a0· ")
const art = (i: StyleItem) => (i.background ? backgroundUrl(i.background) : i.frame ? levelArtUrl("frame", i.frame) : null)
</script>

<template>
    <div>
        <div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
            <div v-if="missing" role="group" aria-label="Qué se ve" class="switch">
                <button type="button" :aria-pressed="view === 'mine'" @click="show('mine')">Tuyos <span>{{ mine }}</span></button>
                <button type="button" :aria-pressed="view === 'locked'" @click="show('locked')">Por conseguir <span>{{ missing }}</span></button>
            </div>
            <div v-if="byGroup && (view === 'mine' || !missing)" role="group" aria-label="Tipo de fondo" class="flex flex-wrap gap-x-5">
                <button v-for="g in shelf.groups" :key="g.title" type="button" class="group-option" :aria-pressed="groups[0]!.title === g.title" @click="group = g.title">{{ g.title }}</button>
            </div>
        </div>

        <template v-if="view === 'mine' || !missing">
            <button v-if="field === 'title'" type="button" class="title-option mt-5 w-full sm:w-auto" :aria-pressed="chosen === null" @click="emit('pick', null)">Sin título<svg v-if="chosen === null" class="check" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 12.5 4 4 8-9" /></svg></button>
            <p v-if="field === 'title' && !shelf.groups.length" class="text-sm text-base-content/75 mt-4">Aún no tienes ninguno. Se ganan con logros: en «Por conseguir» ves cómo.</p>
            <section v-for="g in groups" :key="g.title" :class="byGroup ? 'mt-3' : 'mt-6'">
                <h2 class="font-black" :class="{ 'sr-only': byGroup }">{{ g.title }}</h2>
                <p v-if="g.hint" class="text-sm text-base-content/75">{{ g.hint }}</p>
                <div v-if="field === 'title'" class="grid grid-cols-2 sm:grid-cols-3 gap-2.5 mt-3">
                    <button v-for="i in g.items" :key="i.key!" type="button" class="title-option" :aria-pressed="chosen === i.key" @click="emit('pick', i.key)">
                        <span class="title-name" :data-rarity="i.rarity">{{ label(i.name) }}</span>
                        <span v-if="i.note" class="text-xs font-normal text-base-content/75">{{ i.note }}</span>
                        <svg v-if="chosen === i.key" class="check" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 12.5 4 4 8-9" /></svg>
                    </button>
                </div>
                <div v-else class="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-x-3 gap-y-4 mt-3">
                    <button v-for="i in g.items" :key="String(i.key)" type="button" class="option" :aria-pressed="chosen === i.key" @click="emit('pick', i.key)">
                        <span class="swatch plain-backdrop">
                            <!-- El marco, puesto: con su foto y el fondo que lleva -->
                            <template v-if="i.frame">
                                <img v-if="background" :src="backgroundUrl(background)" alt="" class="absolute inset-0 size-full object-cover" />
                                <img :src="image || PLAYER_PLACEHOLDER" alt="" class="photo-shadow-lg absolute inset-x-0 bottom-0 h-[92%] w-full object-cover object-top scale-[1.32] origin-top" @error="onPlayerImageError" />
                            </template>
                            <img v-if="art(i)" :src="art(i)!" alt="" loading="lazy" class="absolute inset-0 size-full object-cover" />
                            <svg v-if="chosen === i.key" class="check" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 12.5 4 4 8-9" /></svg>
                        </span>
                        {{ i.name }}
                        <span v-if="i.note" class="text-xs font-normal text-base-content/75">{{ i.note }}</span>
                    </button>
                </div>
            </section>
        </template>

        <template v-else>
            <p class="text-sm text-base-content/75 mt-4">{{ shelf.locked.length ? "Pulsa uno para ver cómo te quedaría." : secrets }}</p>
            <ul v-if="shelf.locked.length" class="grid sm:grid-cols-2 gap-2 mt-3">
                <li v-for="i in shelf.locked" :key="i.key!">
                    <button type="button" class="locked" :aria-pressed="trying === i.key" @click="emit('try', trying === i.key ? null : i.key)">
                        <span v-if="art(i)" class="plain-backdrop relative w-12 aspect-[3/4] shrink-0 rounded-lg overflow-hidden"><img :src="art(i)!" alt="" loading="lazy" class="absolute inset-0 size-full object-cover" /></span>
                        <span class="min-w-0"><span class="block font-bold text-sm">{{ i.name }}</span><span class="block text-xs text-base-content/75 text-pretty">{{ i.note }}</span></span>
                    </button>
                </li>
            </ul>
            <p v-if="secrets && shelf.locked.length" class="text-sm text-base-content/75 mt-4">{{ secrets }}</p>
        </template>
        <slot />
    </div>
</template>

<style scoped>
.switch { display: inline-flex; border-radius: 9999px; padding: 0.25rem; background: color-mix(in oklab, var(--color-base-content) 8%, transparent); }
.switch button { min-height: 2.5rem; border-radius: 9999px; padding: 0 0.875rem; font-size: 0.875rem; font-weight: 700; white-space: nowrap; cursor: pointer; }
.switch button span { font-weight: 600; opacity: 0.8; font-variant-numeric: tabular-nums; }
.switch button[aria-pressed="true"] { background: var(--color-base-content); color: var(--color-base-100); }

.group-option { min-height: 2.75rem; font-size: 0.875rem; font-weight: 700; cursor: pointer; color: color-mix(in oklab, var(--color-base-content) 75%, transparent); border-block: 2px solid transparent; }
.group-option:hover { color: var(--color-base-content); }
.group-option[aria-pressed="true"] { color: var(--color-base-content); border-bottom-color: var(--color-primary); }

.option { display: flex; flex-direction: column; text-align: center; font-size: 0.875rem; font-weight: 700; line-height: 1.25; cursor: pointer; border-radius: 0.875rem; }
.swatch { position: relative; display: block; aspect-ratio: 3 / 4; border-radius: 0.875rem; overflow: hidden; margin-bottom: 0.5rem; }
@media (hover: hover) { .option:hover .swatch { outline: 3px solid color-mix(in oklab, var(--color-base-content) 30%, transparent); outline-offset: 3px; } }
.option[aria-pressed="true"] .swatch { outline: 3px solid var(--color-primary); outline-offset: 3px; }

/* Con el color de su rareza, como en PlayerTitle; en claro, más oscuros para que se lean */
.title-option { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0.125rem; min-height: 3.25rem; padding: 0.5rem 1.5rem; border-radius: 0.875rem; text-align: center; text-wrap: balance; font-size: 0.875rem; font-weight: 700; line-height: 1.25; cursor: pointer; background: var(--color-base-100); box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--color-base-content) 10%, transparent); }
.title-option:hover { box-shadow: inset 0 0 0 2px color-mix(in oklab, var(--color-base-content) 30%, transparent); }
.title-option[aria-pressed="true"] { outline: 3px solid var(--color-primary); outline-offset: 2px; }
.title-name { font-weight: 900; text-transform: uppercase; letter-spacing: 0.05em; color: #475569; }
.title-name[data-rarity="rare"] { color: #075985; }
.title-name[data-rarity="epic"] { color: #6d28d9; }
.title-name[data-rarity="legendary"] { color: #854d0e; }
[data-theme="dark"] .title-option { background: var(--color-base-300); }
[data-theme="dark"] .title-name { color: #e2e8f0; }
[data-theme="dark"] .title-name[data-rarity="rare"] { color: #7dd3fc; }
[data-theme="dark"] .title-name[data-rarity="epic"] { color: #c4b5fd; }
[data-theme="dark"] .title-name[data-rarity="legendary"] { color: #fcd34d; }

/* Lo elegido, también sin depender del color */
.check { position: absolute; top: 0.375rem; right: 0.375rem; z-index: 1; width: 1.25rem; height: 1.25rem; padding: 0.125rem; border-radius: 999px; background: var(--color-primary); fill: none; stroke: var(--color-primary-content); stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }

.locked { display: flex; align-items: center; gap: 0.75rem; width: 100%; min-height: 3.5rem; padding: 0.5rem; border-radius: 0.875rem; text-align: left; cursor: pointer; }
.locked:hover { background: color-mix(in oklab, var(--color-base-content) 6%, transparent); }
.locked[aria-pressed="true"] { background: color-mix(in oklab, var(--color-base-content) 10%, transparent); box-shadow: inset 0 0 0 2px var(--color-base-content); }

/* Con el teclado, que no quede debajo de lo que va pegado arriba ni de la barra de guardar */
:is(.group-option, .option, .title-option, .locked, .switch button) { scroll-margin-block: var(--covered-top, 5rem) 9rem; }
:is(.group-option, .option, .title-option, .locked, .switch button):focus-visible { outline: 3px solid var(--color-base-content); outline-offset: 2px; }
</style>
