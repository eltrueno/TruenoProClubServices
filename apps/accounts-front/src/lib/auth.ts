import { createAuthClient } from "better-auth/vue"
import { inferAdditionalFields } from "better-auth/client/plugins"
import type { AuthType } from "@trueno-proclub-services/auth"
import type { INotifySettings } from "@trueno-proclub-services/shared"
import { AUTH_URL } from "@/config/site"

export const authClient = createAuthClient({
    baseURL: AUTH_URL,
    plugins: [inferAdditionalFields<AuthType>()],
})

/** Ajustes de privacidad (con los de notificaciones, los únicos campos que el usuario puede escribir; el resto van con `input: false`) */
export interface PrivacySettings {
    showPublicName: boolean
    showPublicImage: boolean
}

/** Notificaciones (accounts › Ajustes): qué te avisa en las webs de los clubes */
export const updateNotifySettings = (settings: Partial<INotifySettings>) =>
    (authClient.updateUser as (values: Partial<INotifySettings>) => ReturnType<typeof authClient.updateUser>)(settings)

/** `updateUser` tipa su payload con la inferencia del servidor, que no ve los campos extra */
export const updatePrivacySettings = (settings: PrivacySettings) =>
    (authClient.updateUser as (values: PrivacySettings) => ReturnType<typeof authClient.updateUser>)(settings)

/** La bienvenida ya se ha visto: no vuelve a salir sola al entrar */
export const markWelcomeSeen = () =>
    (authClient.updateUser as (values: { welcomePending: false }) => ReturnType<typeof authClient.updateUser>)({ welcomePending: false })

export type { User } from "@trueno-proclub-services/auth"
