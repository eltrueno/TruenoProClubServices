/**
 * La campana de las webs de los clubes: qué tiene leído cada cuenta, guardado en el auth (por
 * club) para que lo leído en un dispositivo desaparezca también en los demás.
 */

/** Claves leídas que se recuerdan por cuenta y club (las más recientes) */
export const BELL_MAX_READ = 300
/** Como mucho, claves por petición */
export const BELL_MAX_KEYS_PER_CALL = 50

export interface IBellState {
    /** Desde cuándo cuentan las novedades (ms; la primera visita a ese club, en cualquier dispositivo) */
    since: number
    /** Claves leídas (`a:…` logro, `s:…`/`e:…` racha; `t` delante, del equipo) */
    read: string[]
}

/** PUT /api/bell/:club: junta lo de este navegador (lo de antes, en localStorage) con lo guardado */
export interface IBellMergeRequest {
    since?: number
    read?: string[]
}
