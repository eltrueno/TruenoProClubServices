import type { UserRole } from "../constants.js"

/** Usuario de Better Auth tal y como lo devuelve `get-session` (campos que usa el resto del sistema) */
export interface IAuthUser {
    id: string
    name: string
    email: string
    image?: string | null
    role?: UserRole | string | null
    twitchId?: string | null
    discordId?: string | null
    /** nombre de usuario de Discord (se guarda al vincular) */
    discordName?: string | null
    twitchFollowing?: boolean | null
    twitchSub?: boolean | null
    /** "1000" | "2000" | "3000" si es sub (nivel 1/2/3), null si no */
    twitchSubTier?: string | null
    /** última sincronización correcta con Twitch (follow/sub/rol) */
    twitchSyncedAt?: Date | string | null
    /** último intento de sincronizar, haya salido bien o no (para no reintentar enseguida) */
    twitchSyncAttemptAt?: Date | string | null
    /** el token de Twitch ya no sirve (caducado, revocado o sin permisos): hay que volver a iniciar sesión */
    twitchNeedsReauth?: boolean | null
    /** privacidad: mostrar nombre / avatar cuando la cuenta aparece vinculada a un jugador (por defecto sí) */
    showPublicName?: boolean | null
    showPublicImage?: boolean | null
    /**
     * cuenta recién creada que aún no ha pasado por la bienvenida (accounts › /bienvenida). Las de antes no
     * lo tienen: a esas no se les abre sola
     */
    welcomePending?: boolean | null
    /**
     * antiguos: qué salía en la campana. Ahora va en `INotifyPrefs` (auth, `notify_prefs`); solo se leen
     * como punto de partida de quien aún no ha cambiado nada
     */
    notifyAchievements?: boolean | null
    notifyStreaks?: boolean | null
    notifyTeamStreaks?: boolean | null
    /** tarjetas emergentes en las webs (ver NOTIFY_DEFAULTS; null: el valor por defecto) */
    notifyToasts?: boolean | null
}

/**
 * Lo de las webs que va en la propia cuenta (sale en la sesión, sin pedir nada más):
 * - `notifyToasts`: los avisos emergentes de partido nuevo, TOTM y tus logros (los avisos del club
 *   que manda un admin salen igual).
 * Qué notificaciones llegan (campana y push) va aparte: `INotifyPrefs`.
 */
export interface INotifySettings {
    notifyToasts: boolean
}
export const NOTIFY_DEFAULTS: INotifySettings = { notifyToasts: true }

/** Los de una cuenta, con los valores por defecto donde no haya nada guardado */
export const notifySettingsOf = (u: Partial<Record<keyof INotifySettings, boolean | null | undefined>> | null | undefined): INotifySettings => ({
    notifyToasts: u?.notifyToasts ?? NOTIFY_DEFAULTS.notifyToasts,
})

/** Datos públicos de un usuario (lo que expone `GET /api/public/users`) */
export interface IPublicUser {
    id: string
    /** null si el usuario ha ocultado su nombre */
    name: string | null
    /** null si el usuario ha ocultado su avatar (o no tiene) */
    image: string | null
}
