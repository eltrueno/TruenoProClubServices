/**
 * Notificaciones push (Web Push): las suscripciones las guarda el auth y se activan en
 * accounts.casemuro.stream (un solo origen para toda la comunidad). Ver docs/AUTH.md.
 */

/** De qué es un push: cada tipo se puede apagar por separado (salvo `test`, que se pide a mano) */
export type PushKind = "achievement" | "account" | "test"

/** Lo que el usuario puede apagar (sin nada guardado, PUSH_DEFAULTS) */
export interface IPushPrefs {
    /** tus logros e hitos */
    achievement: boolean
    /** tu cuenta: vínculo con el jugador, foto… */
    account: boolean
}
export const PUSH_DEFAULTS: IPushPrefs = { achievement: true, account: true }
export const PUSH_PREF_KINDS = Object.keys(PUSH_DEFAULTS) as (keyof IPushPrefs)[]

/** Un dispositivo (navegador) con el push activado */
export interface IPushDevice {
    id: string
    /** «Chrome · Android», sacado del navegador al activarlo */
    label: string
    createdAt: string
    lastSentAt: string | null
}

/** `GET /api/push` (sesión): si el auth tiene push y lo de esta cuenta */
export interface IPushState {
    enabled: boolean
    /** clave pública VAPID para `pushManager.subscribe` (null si no hay push) */
    publicKey: string | null
    devices: IPushDevice[]
    prefs: IPushPrefs
}

/** Lo que llega al service worker (y `POST /api/v1/push/send` sin `userIds`/`kind`) */
export interface IPushMessage {
    title: string
    body: string
    /** a dónde lleva al tocarla */
    url?: string
    /** misma etiqueta: la nueva sustituye a la anterior en vez de apilarse */
    tag?: string
    /** icono propio (por defecto, el de la web) */
    icon?: string
}

/** `POST /api/v1/push/send` (token de API del notifier) */
export interface IPushSendRequest extends IPushMessage {
    userIds: string[]
    kind: Exclude<PushKind, "test">
}
export interface IPushSendResult {
    /** usuarios con algún dispositivo y ese tipo encendido */
    users: number
    sent: number
    failed: number
    /** suscripciones caducadas (el navegador ya no la tiene) que se han borrado */
    removed: number
}
