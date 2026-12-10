/**
 * Elementos que "vuelan" de una página a otra (View Transitions del ClientRouter de Astro) cuando la
 * página de destino se pinta en cliente: la foto del jugador hacia su ficha, el marcador y el escudo
 * del rival hacia el partido (ver playerPhotoTransition.ts y matchTransition.ts).
 *
 * El problema: la ficha se pinta después de cargar los datos, así que en el momento del cambio de
 * página todavía no existe y la transición no tendría con qué emparejar el elemento. Lo que sí existe
 * es el esqueleto estático (fallback del island): justo antes del cambio se rellena su hueco
 * (`slot`, p. ej. `[data-vt-photo]`) con lo del elemento pulsado y el mismo view-transition-name.
 *
 * El island puede montarse en mitad de la transición (con su código ya en caché, desde la segunda
 * visita) y al montarse sustituye el esqueleto estático: si el elemento que vuela estuviera enganchado
 * a ese hueco, se quedaría sin destino y el vuelo se cortaría. Por eso, tras el cambio de HTML y antes
 * de que el navegador capture la página nueva (`astro:after-swap`), el nombre pasa a una copia del
 * hueco colocada encima, fuera del island, que se quita al terminar la transición.
 *
 * Las fichas de destino llevan el mismo nombre fijo (para el vuelo de vuelta): si se montan durante el
 * vuelo de ida habría dos elementos con el nombre y el navegador cancelaría la transición. Por eso lo
 * ponen con `staticVtName`, que no da nombre mientras ese vuelo está en marcha.
 *
 * En las páginas de origen el nombre no va fijo (un mismo jugador o partido puede salir varias veces,
 * y un nombre repetido cancela la transición): se le pone al pulsar con `markForFlight`.
 */

export interface Handoff {
    /** ruta de la página de destino ("/jugador") */
    path: string
    /** el nombre de la transición para esa URL de destino (null: no hay vuelo) */
    name: (to: URL) => string | null
    /** dónde aterriza en el esqueleto estático de la página de destino */
    slot: string
    /** pasa al hueco lo del elemento de origen; false si no se puede (entonces no vuela) */
    fill: (slot: HTMLElement, source: HTMLElement, to: URL) => boolean
    /** view-transition-class, para darle al vuelo su duración en CSS */
    className?: string
}

import { shallowRef } from "vue"

const handoffs: Handoff[] = []
/** Nombres que están volando ahora mismo (reactivo, para staticVtName) */
const flying = shallowRef<ReadonlySet<string>>(new Set())

/** El nombre fijo de un elemento de destino, o ninguno mientras su vuelo de ida está en marcha */
export const staticVtName = (name: string) => (flying.value.has(name) ? undefined : name)
// Vuelos en curso: nombre, hueco y fin de la animación
let pending: { name: string; slot: string; finished: Promise<void> }[] = []
let listening = false

const pathOf = (url: URL) => url.pathname.replace(/\.html$/, "").replace(/\/+$/, "") || "/"

/** El elemento de la página actual con ese view-transition-name */
const findNamed = (name: string) =>
    [...document.querySelectorAll<HTMLElement>("[style*='view-transition-name']")].find((el) => el.style.viewTransitionName === name)

export function registerHandoff(handoff: Handoff) {
    if (typeof document === "undefined") return
    handoffs.push(handoff)
    if (listening) return
    listening = true

    document.addEventListener("astro:before-swap", (event) => {
        pending = []
        const to = event.to
        for (const h of handoffs) {
            if (pathOf(to) !== h.path) continue
            const name = h.name(to)
            if (!name) continue
            const source = findNamed(name)
            const slot = event.newDocument.querySelector<HTMLElement>(h.slot)
            if (!source || !slot || !h.fill(slot, source, to)) continue
            slot.style.viewTransitionName = name
            if (h.className) slot.style.setProperty("view-transition-class", h.className)
            pending.push({ name, slot: h.slot, finished: event.viewTransition.finished })
        }
        if (pending.length) {
            const names = pending.map((p) => p.name)
            flying.value = new Set(names)
            event.viewTransition.finished.finally(() => {
                if (names.every((n) => flying.value.has(n))) flying.value = new Set()
            })
        }
    })

    // Ya con el HTML nuevo puesto (y antes de capturarlo): lo que vuela pasa a una copia del hueco
    // fuera del island, para que montarlo a mitad de transición no lo deje sin destino
    document.addEventListener("astro:after-swap", () => {
        const current = pending
        pending = []
        for (const p of current) {
            const slot = document.querySelector<HTMLElement>(p.slot)
            if (!slot || slot.style.viewTransitionName !== p.name) continue
            const r = slot.getBoundingClientRect()
            const overlay = slot.cloneNode(true) as HTMLElement
            overlay.removeAttribute(p.slot.replace(/^\[|\]$/g, ""))
            Object.assign(overlay.style, {
                position: "absolute",
                top: `${r.top + window.scrollY}px`,
                left: `${r.left + window.scrollX}px`,
                width: `${r.width}px`,
                height: `${r.height}px`,
                margin: "0",
                zIndex: "40",
                pointerEvents: "none",
            })
            slot.style.viewTransitionName = ""
            slot.style.removeProperty("view-transition-class")
            document.body.appendChild(overlay)
            p.finished.finally(() => overlay.remove())
        }
    })
}

/**
 * Al pulsar un enlace: pone los nombres de la transición a lo que tiene que volar (`[selector, nombre]`,
 * buscado dentro del enlace pulsado o de su `[data-fly-root]`) y se los quita a cualquier otro que los tuviera.
 * Con Ctrl/Cmd/Mayús o rueda se abre en otra pestaña: no hay transición y no se toca nada.
 */
export function markForFlight(event: MouseEvent, items: [selector: string, name: string][]) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    // Se busca dentro del bloque marcado con data-fly-root (p. ej. la tarjeta entera, si el enlace es
    // solo un botón suyo) o, si no lo hay, dentro del propio enlace
    const target = event.currentTarget as HTMLElement | null
    const root = target?.closest<HTMLElement>("[data-fly-root]") ?? target
    if (!root) return
    for (const [selector, name] of items) {
        const el = root.matches(selector) ? root : root.querySelector<HTMLElement>(selector)
        if (!el) continue
        for (const other of document.querySelectorAll<HTMLElement>("[style*='view-transition-name']")) {
            if (other !== el && other.style.viewTransitionName === name) other.style.viewTransitionName = ""
        }
        el.style.viewTransitionName = name
    }
}
