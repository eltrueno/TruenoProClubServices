import { SEASON, emptyTitlePeriod, type IClubTitles, type ITitlePeriod } from "@trueno-proclub-services/shared"
import { tpcsApi } from "@/lib/api"
import { createCachedResource, createCachedResourceMap } from "./cachedResource"

const resource = createCachedResource<IClubTitles>({ month: emptyTitlePeriod(""), season: emptyTitlePeriod(SEASON.key), winners: [] }, () => tpcsApi.titles.get())
/** Los meses ya acabados no cambian: no se vuelven a pedir con cada partido */
const past = createCachedResourceMap<ITitlePeriod | null>(null, (period) => tpcsApi.titles.getPeriod(period), { live: false })

/** Títulos en juego del club: cómo van el mes y la temporada y quién ganó cada mes. `past(mes)`: la tabla entera de uno acabado */
export const useTitles = () => ({ ...resource, past })
