/**
 * Foto del jugador que "vuela" a su ficha (View Transitions del ClientRouter), desde la plantilla o
 * desde las cartas de la portada. Cómo aterriza en una página que se pinta en cliente: vtHandoff.ts.
 *
 * La foto llega al hueco del esqueleto (`data-vt-photo`) y queda en `window.__tpcsPlayerPhoto` para
 * que el esqueleto del island la recoja (`playerPhotoFor`) y no desaparezca mientras cargan los
 * datos; al final la ficha real pinta la suya en ese mismo hueco.
 */
import { markForFlight, registerHandoff } from "./vtHandoff"

declare global {
    interface Window {
        __tpcsPlayerPhoto?: { id: string; src: string }
    }
}

export const playerPhotoName = (playerId: string) => `player-photo-${playerId}`

/** Foto pasada desde la página anterior para este jugador, si la hay */
export function playerPhotoFor(playerId: string | null): string | null {
    if (typeof window === "undefined" || !playerId) return null
    const handoff = window.__tpcsPlayerPhoto
    return handoff?.id === playerId ? handoff.src : null
}

/**
 * Para tarjetas donde el mismo jugador puede salir varias veces (la portada): se le pone el nombre a
 * su foto (`data-fly-photo`) al pulsar la tarjeta, justo antes de navegar.
 */
export function flyPhotoOnClick(event: MouseEvent, playerId: string) {
    markForFlight(event, [["[data-fly-photo]", playerPhotoName(playerId)]])
}

let enabled = false
export function enablePlayerPhotoTransition() {
    if (enabled) return
    enabled = true
    registerHandoff({
        path: "/jugador",
        name: (to) => {
            const id = to.searchParams.get("id")
            return id ? playerPhotoName(id) : null
        },
        slot: "[data-vt-photo]",
        className: "player-photo",
        fill: (slot, source, to) => {
            const fromImg = source instanceof HTMLImageElement ? source : source.querySelector("img")
            const src = fromImg?.currentSrc || fromImg?.src
            const img = slot.querySelector("img")
            if (!src || !img) return false
            slot.classList.remove("skeleton", "skeletondark")
            img.src = src
            img.hidden = false
            window.__tpcsPlayerPhoto = { id: to.searchParams.get("id")!, src }
            return true
        },
    })
}
