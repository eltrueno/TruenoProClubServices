import type { ITotm, ITotmOverview } from "@trueno-proclub-services/shared"
import { tpcsApi } from "@/lib/api"
import { createCachedResource, createCachedResourceMap } from "./cachedResource"

const resource = createCachedResource<ITotmOverview | null>(null, () => tpcsApi.totm.get())

/** El TOTM del derbi, de todos los clubes: el último publicado, cómo va el mes y los de antes. null sin cargar (o si falla) */
export const useTotm = () => resource

/** El de un mes ya publicado (YYYY-MM) */
export const useTotmOf = createCachedResourceMap<ITotm | null>(null, (period) => tpcsApi.totm.getPeriod(period), { live: false })
