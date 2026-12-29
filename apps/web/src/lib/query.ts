import { HIDDEN_PLAYER_NAME, achievementPath, monthAwardPath, sameClub, titleRankingPath, type IMonthWinner, type TitleRaceKey } from "@trueno-proclub-services/shared"
import { CLUB, OTHER_CLUBS } from "@/config/club"

/**
 * Lectura de query string en cliente. La web es 100% estática (GitHub Pages),
 * así que las páginas "dinámicas" (jugador, partido, semana...) reciben sus
 * parámetros por `?id=…` y los componentes los leen aquí. En build (SSR de
 * las islas client:load) no hay `window` y devuelve el valor por defecto.
 */
export function getQueryParam(name: string, fallback = ""): string {
    if (typeof window === "undefined") return fallback
    return new URLSearchParams(window.location.search).get(name) ?? fallback
}

export function hasQueryParam(name: string): boolean {
    if (typeof window === "undefined") return false
    return new URLSearchParams(window.location.search).has(name)
}

/** Actualiza la URL sin recargar (para filtros / pestañas) */
export function setQueryParams(params: Record<string, string | null | undefined>, replace = true) {
    if (typeof window === "undefined") return
    const url = new URL(window.location.href)
    for (const [k, v] of Object.entries(params)) {
        if (v === null || v === undefined || v === "") url.searchParams.delete(k)
        else url.searchParams.set(k, v)
    }
    const next = url.pathname + (url.search ? url.search : "") + url.hash
    if (replace) window.history.replaceState(window.history.state, "", next)
    else window.history.pushState(window.history.state, "", next)
}

/**
 * Enlaces para compartir: la URL normal de la página, limpia (sin pestaña ni filtros). Trae la vista
 * previa propia de la ficha o del partido gracias al Worker apps/share-preview, que a los bots de las
 * vistas previas les da la página de compartir del api. Solo en el navegador (usa el origen actual).
 */
export const shareUrls = {
    player: (playerId: string) => `${window.location.origin}${routes.player(playerId)}`,
    match: (matchId: number | string) => `${window.location.origin}${routes.match(matchId)}`,
    /** La química de un jugador con otro (con el filtro de oficiales / amistosos, que cambia los números) */
    chemistry: (playerId: string, mateId: string, scope = "all") =>
        `${window.location.origin}${routes.player(playerId, "chemistry")}&con=${encodeURIComponent(mateId)}${scope === "all" ? "" : `&tipo=${scope}`}`,
    /** Un jugador contra otro en el comparador (con el filtro de oficiales / amistosos) */
    compare: (playerId: string, otherId: string, scope = "all") =>
        `${window.location.origin}${routes.player(playerId, "compare")}&vs=${encodeURIComponent(otherId)}${scope === "all" ? "" : `&tipo=${scope}`}`,
    /** El ranking de títulos de un periodo, entero o uno solo (con el mes puesto: el enlace no cambia cuando acabe) */
    ranking: (period: string, race?: TitleRaceKey | null) => `${window.location.origin}${titleRankingPath(period, race, { fixed: true })}`,
    /** El jugador de un mes */
    monthAward: (period: string) => `${window.location.origin}${monthAwardPath(period)}`,
    /** Un logro en la ficha de un jugador: abre la pestaña de logros, baja hasta él y lo resalta */
    achievement: (playerId: string, achievementId: string) => `${window.location.origin}${achievementPath(playerId, achievementId)}`,
}

/** Rutas de la web: un único sitio donde construir enlaces a entidades */
export const routes = {
    player: (playerId: string, tab?: string) => `/jugador?id=${encodeURIComponent(playerId)}${tab ? `&tab=${tab}` : ""}`,
    match: (matchId: number | string, playerId?: string) => `/partido?id=${matchId}${playerId ? `&player=${encodeURIComponent(playerId)}` : ""}`,
    squad: (playerId?: string) => (playerId ? `/plantilla?id=${encodeURIComponent(playerId)}` : "/plantilla"),
    totw: (week?: string, type?: string) => {
        const q = new URLSearchParams()
        if (week) q.set("semana", week)
        if (type) q.set("tipo", type)
        const s = q.toString()
        return `/totw${s ? `?${s}` : ""}`
    },
}

/** Si tiene ficha a la que enlazar: quien ha pedido no salir llega como «Jugador oculto» y no la tiene */
export const hasProfile = (playerId: string | null | undefined, name: string) => !!playerId && name !== HIDDEN_PLAYER_NAME

/** La ficha del jugador del mes: aquí si juega en este club; si no, en la web del suyo */
export function monthWinnerUrl({ playerId, clubs }: Pick<IMonthWinner, "playerId" | "clubs">): string {
    const other = clubs.some((c) => sameClub(c.name, CLUB.name)) ? undefined : OTHER_CLUBS.find((o) => clubs.some((c) => sameClub(c.name, o.name)))
    return `${other?.webUrl ?? ""}${routes.player(playerId)}`
}
