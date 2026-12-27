import type { IMonthAward } from "@trueno-proclub-services/shared"
import { tpcsApi } from "@/lib/api"
import { createCachedResource } from "./cachedResource"

const resource = createCachedResource<IMonthAward | null>(null, () => tpcsApi.monthAward(), { live: false })

/** Jugador del mes, de todos los clubes: la votación abierta, el vigente y los de antes. null sin cargar (o si falla) */
export const useMonthAward = () => resource
