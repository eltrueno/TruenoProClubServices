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
    /** notificaciones en las webs de los clubes (ver NOTIFY_DEFAULTS; null: el valor por defecto) */
    notifyAchievements?: boolean | null
    notifyStreaks?: boolean | null
    notifyTeamStreaks?: boolean | null
    notifyToasts?: boolean | null
}

/**
 * Ajustes de notificaciones de una cuenta (accounts › Ajustes › Notificaciones). Valen para las webs
 * de todos los clubes:
 * - `notifyAchievements`: tus logros en la campana;
 * - `notifyStreaks`: tus rachas (en marcha y cortadas) en la campana;
 * - `notifyTeamStreaks`: las rachas del equipo en la campana;
 * - `notifyToasts`: los avisos emergentes de partido nuevo, TOTW y tus logros (los avisos del club
 *   que manda un admin salen igual).
 */
export interface INotifySettings {
    notifyAchievements: boolean
    notifyStreaks: boolean
    notifyTeamStreaks: boolean
    notifyToasts: boolean
}
export const NOTIFY_DEFAULTS: INotifySettings = { notifyAchievements: true, notifyStreaks: true, notifyTeamStreaks: true, notifyToasts: true }

/** Los de una cuenta, con los valores por defecto donde no haya nada guardado */
export const notifySettingsOf = (u: Partial<Record<keyof INotifySettings, boolean | null | undefined>> | null | undefined): INotifySettings => ({
    notifyAchievements: u?.notifyAchievements ?? NOTIFY_DEFAULTS.notifyAchievements,
    notifyStreaks: u?.notifyStreaks ?? NOTIFY_DEFAULTS.notifyStreaks,
    notifyTeamStreaks: u?.notifyTeamStreaks ?? NOTIFY_DEFAULTS.notifyTeamStreaks,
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
