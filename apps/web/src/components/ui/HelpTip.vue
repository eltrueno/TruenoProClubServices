<script setup lang="ts">
/**
 * Un «?» que explica algo: al pasar por encima con el ratón, o al tocarlo / pulsarlo (entonces se queda
 * abierto hasta tocar fuera o Escape). El contenido va en el slot y puede llevar párrafos y listas.
 * Es un popover nativo: va por encima de todo, así que no lo recortan las tarjetas. Se coloca debajo del
 * botón (o encima, si hay más sitio) sin salirse de la pantalla.
 */
import { onBeforeUnmount, onMounted, ref, useId } from "vue"

defineProps<{ label: string }>()
const id = `help-${useId()}`
const button = ref<HTMLButtonElement | null>(null)
const panel = ref<HTMLDivElement | null>(null)
const open = ref(false)
/** Abierto a propósito (clic, toque o teclado): no se cierra al quitar el ratón */
let pinned = false
/** Al pulsar el botón, el navegador cierra el popover antes del clic: se recuerda si estaba fijado */
let wasPinned = false
let timer: ReturnType<typeof setTimeout> | undefined

function place() {
    const b = button.value?.getBoundingClientRect(), p = panel.value
    if (!b || !p) return
    const gap = 8, vw = document.documentElement.clientWidth, vh = window.innerHeight
    p.style.maxHeight = ""
    const roomBelow = vh - b.bottom - gap * 2, roomAbove = b.top - gap * 2
    const below = p.offsetHeight <= roomBelow || roomBelow >= roomAbove
    // Si no cabe entero en ese lado, se encoge y se desplaza por dentro: nunca tapa el botón
    p.style.maxHeight = `${Math.min(below ? roomBelow : roomAbove, vh * 0.7)}px`
    const w = p.offsetWidth, h = p.offsetHeight
    p.style.left = `${Math.max(gap, Math.min(b.left + b.width / 2 - w / 2, vw - w - gap))}px`
    p.style.top = `${below ? b.bottom + gap : b.top - gap - h}px`
}
function show() {
    clearTimeout(timer)
    if (!open.value) panel.value?.showPopover?.()
    place()
}
function hide() {
    clearTimeout(timer)
    if (open.value) panel.value?.hidePopover?.()
}
const enter = (e: PointerEvent) => { if (e.pointerType === "mouse") show() }
// Con un margen, para poder llevar el ratón hasta el texto
const leave = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || pinned) return
    clearTimeout(timer)
    timer = setTimeout(hide, 180)
}
function click(e: MouseEvent) {
    // detail 0: con el teclado (no hay pointerdown)
    const close = e.detail === 0 ? open.value : wasPinned
    wasPinned = false
    if (close) return hide()
    show()
    pinned = true
}
function onToggle(e: Event) {
    open.value = (e as ToggleEvent).newState === "open"
    if (!open.value) pinned = false
}
// Al mover la página se despegaría del botón
onMounted(() => addEventListener("scroll", hide, { passive: true }))
onBeforeUnmount(() => { clearTimeout(timer); removeEventListener("scroll", hide) })
</script>

<template>
    <span class="inline-flex shrink-0">
        <button ref="button" type="button" :aria-label="label" :aria-expanded="open" :aria-controls="id"
            class="relative size-5 rounded-full grid place-items-center text-xs font-black leading-none cursor-help transition-colors hover:bg-primary hover:text-primary-content focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary after:absolute after:-inset-2.5"
            :class="open ? 'bg-primary text-primary-content' : 'bg-base-content/10 text-base-content/70'"
            @pointerenter="enter" @pointerleave="leave" @pointerdown="wasPinned = pinned" @click="click">?</button>
        <div :id="id" ref="panel" popover="auto" role="region" :aria-label="label" @beforetoggle="onToggle" @pointerenter="enter" @pointerleave="leave"
            class="help-panel fixed inset-auto m-0 w-max max-w-[min(26rem,calc(100vw-1rem))] overflow-y-auto overscroll-contain rounded-2xl border border-base-content/15 bg-base-100 text-base-content shadow-xl p-4 text-sm text-left font-normal normal-case">
            <slot />
        </div>
    </span>
</template>

<style scoped>
@media (prefers-reduced-motion: no-preference) {
    .help-panel:popover-open { animation: help-in 0.15s ease-out; }
    @keyframes help-in { from { opacity: 0; translate: 0 -0.25rem; } }
}
</style>
