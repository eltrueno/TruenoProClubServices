import { ref } from "vue"
import type { IWebLiveSettings, NoticeTone } from "@trueno-proclub-services/shared"
import { CLUB } from "@/config/club"

/**
 * Lo público de los ajustes del club (`GET /settings/public`, cacheado 1 min en el api): el aviso de
 * la web y el directo (`live`). Una petición por visita, compartida por el aviso (SiteNotice), la
 * conexión en directo (useLiveEvents) y las islas. Si cambian desde el panel, llega en directo
 * (evento `notice`) y se actualiza aquí.
 */

export type PublicNotice = { text: string; tone: NoticeTone } | null
export interface PublicSettings { notice: PublicNotice; live: IWebLiveSettings }

const LIVE_ON: IWebLiveSettings = { enabled: true, viewers: true, matchToasts: true }

/** El directo de la web, reactivo (encendido mientras no se sepa otra cosa) */
export const liveSettings = ref<IWebLiveSettings>({ ...LIVE_ON })

let pending: Promise<PublicSettings> | null = null

/** Los ajustes públicos (una vez por visita). Si el api no contesta: sin aviso y con el directo encendido */
export function loadPublicSettings(): Promise<PublicSettings> {
    pending ??= fetch(`${CLUB.apiUrl}/settings/public`)
        .then((r) => (r.ok ? r.json() : null))
        .then((b) => {
            const res = (b?.response ?? {}) as Partial<PublicSettings>
            const live = { ...LIVE_ON, ...(res.live ?? {}) }
            liveSettings.value = live
            return { notice: res.notice ?? null, live }
        })
        .catch(() => ({ notice: null, live: { ...LIVE_ON } }))
    return pending
}

/** Llegan en directo (evento `notice`): lo que venga sustituye a lo de antes para el resto de la visita */
export function setPublicSettings(next: { notice: PublicNotice; live?: IWebLiveSettings }) {
    const live = next.live ?? liveSettings.value
    liveSettings.value = { ...LIVE_ON, ...live }
    pending = Promise.resolve({ notice: next.notice, live: liveSettings.value })
}
