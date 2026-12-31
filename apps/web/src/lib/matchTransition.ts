/**
 * El marcador y el escudo del rival "vuelan" al partido (View Transitions del ClientRouter): desde la
 * lista de partidos, el hero de la portada o cualquier enlace marcado con `flyMatchOnClick`.
 * Cómo aterrizan en una página que se pinta en cliente: vtHandoff.ts.
 *
 * - Marcador: en el origen, el elemento con `data-fly-score` y `data-score="2-3"` (ScoreDigits los
 *   lleva; en la lista, el texto del marcador). Aterriza en `[data-vt-score]` del esqueleto, que lo
 *   pinta con esos números (y queda en `window.__tpcsMatchScore` para el esqueleto del island).
 * - Escudo del rival (solo en el derbi, el único con escudo en la cabecera): en el origen,
 *   `data-fly-rival` (ClubCrest). Aterriza en `[data-vt-rival]` con una copia del escudo.
 */
import { markForFlight, registerHandoff } from "./vtHandoff"

declare global {
    interface Window {
        __tpcsMatchScore?: { id: string; us: number; them: number; result: string }
    }
}

export const matchScoreName = (matchId: string | number) => `match-score-${matchId}`
export const matchRivalName = (matchId: string | number) => `match-rival-${matchId}`

/** Marcador pasado desde la página anterior para este partido, si lo hay */
export function matchScoreFor(matchId: string | number | null): { us: number; them: number; result: string } | null {
    if (typeof window === "undefined" || matchId === null) return null
    const h = window.__tpcsMatchScore
    return h?.id === String(matchId) ? h : null
}

/** Al pulsar un enlace a un partido: el marcador y el escudo del rival que lleve dentro van a volar */
export function flyMatchOnClick(event: MouseEvent, matchId: string | number) {
    markForFlight(event, [
        ["[data-fly-score]", matchScoreName(matchId)],
        ["[data-fly-rival]", matchRivalName(matchId)],
    ])
}

const isMatchPath = (to: URL) => to.pathname.replace(/\.html$/, "").replace(/\/+$/, "") === "/partido"

let enabled = false
export function enableMatchTransition() {
    if (enabled) return
    enabled = true
    const idOf = (to: URL) => to.searchParams.get("id")

    // El partido se pide ya al pulsar, a la vez que la página: las listas no lo traen entero
    document.addEventListener("astro:before-preparation", (event) => {
        const id = isMatchPath(event.to) ? idOf(event.to) : null
        if (id) void import("@/composables/useMatches").then(({ useMatches }) => useMatches().match(id).load())
    })

    registerHandoff({
        path: "/partido",
        name: (to) => (idOf(to) ? matchScoreName(idOf(to)!) : null),
        slot: "[data-vt-score]",
        className: "match-score",
        fill: (slot, source, to) => {
            const [us, them] = (source.dataset.score ?? "").split("-").map(Number)
            if (!Number.isFinite(us) || !Number.isFinite(them)) return false
            const digits = slot.querySelectorAll<HTMLElement>("[data-digit]")
            if (digits.length < 2) return false
            digits[0]!.textContent = String(us)
            digits[1]!.textContent = String(them)
            const result = source.dataset.result ?? ""
            slot.dataset.result = result
            slot.classList.remove("skeleton", "invisible")
            window.__tpcsMatchScore = { id: idOf(to)!, us: us!, them: them!, result }
            return true
        },
    })

    registerHandoff({
        path: "/partido",
        name: (to) => (idOf(to) ? matchRivalName(idOf(to)!) : null),
        slot: "[data-vt-rival]",
        className: "match-score",
        fill: (slot, source) => {
            const copy = source.cloneNode(true) as HTMLElement
            copy.style.viewTransitionName = ""
            copy.style.width = "100%"
            copy.style.height = "100%"
            slot.replaceChildren(copy)
            slot.classList.remove("skeleton", "invisible")
            // En su sitio iba el hueco del nombre: fuera
            for (const el of slot.parentElement?.children ?? []) if (el !== slot) (el as HTMLElement).style.visibility = "hidden"
            return true
        },
    })
}
