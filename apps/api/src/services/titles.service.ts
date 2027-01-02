import { SEASON, TITLE_RACES, addMonthAwards, addTotms, emptyTitlePeriod, heldTitles, isClosed, isMonth, monthOf, type HeldTitle, type IClubTitles, type ITitlePeriod } from "@trueno-proclub-services/shared"
import { ClubTitlesModel, MonthAwardModel, TotmModel } from "@trueno-proclub-services/shared/models"

/** Títulos en juego (Pichichi, Mariscal, Zamora…): los calcula el worker de cada club y están en la base compartida */

/** Con todas las carreras: una nueva no está en lo guardado hasta que el worker lo rehace */
const publicPeriod = ({ period, games, races }: ITitlePeriod): ITitlePeriod => ({ period, games, races: { ...emptyTitlePeriod(period).races, ...races } })

/** Cómo van en un club y quién ha ganado cada mes */
export async function getClubTitles(clubId: number, now = new Date()): Promise<IClubTitles> {
    const periods = await ClubTitlesModel.find({ clubId }, { players: 0, notices: 0 }).lean()
    const of = (period: string) => { const found = periods.find((p) => p.period === period); return found ? publicPeriod(found) : emptyTitlePeriod(period) }
    return {
        month: of(monthOf(now)),
        season: of(SEASON.key),
        winners: periods.filter((p) => isClosed(p.period, now)).sort((a, b) => b.period.localeCompare(a.period)).map((p) => ({
            period: p.period,
            holders: Object.fromEntries(TITLE_RACES.map((r) => [r.key, p.races[r.key]?.holder ?? null])) as IClubTitles["winners"][number]["holders"],
        })),
    }
}

/** Un periodo entero (YYYY-MM o la temporada); null si no existe o no se jugó */
export async function getClubPeriod(clubId: number, period: string): Promise<ITitlePeriod | null> {
    if (!isMonth(period) && period !== SEASON.key) return null
    const found = await ClubTitlesModel.findOne({ clubId, period }, { players: 0, notices: 0 }).lean()
    return found && publicPeriod(found)
}

/** Los que tiene cada jugador, de todos los clubes, con los de jugador del mes y los del TOTM del derbi */
export async function getHeldTitles(): Promise<Map<string, HeldTitle[]>> {
    const holders = Object.fromEntries(TITLE_RACES.map((r) => [`races.${r.key}.holder`, 1]))
    const [periods, awards, totms] = await Promise.all([
        ClubTitlesModel.find({}, { _id: 0, clubId: 1, clubName: 1, period: 1, ...holders }).lean(),
        MonthAwardModel.find({ closedAt: { $ne: null } }, { _id: 0, period: 1, winner: 1, closedAt: 1 }).lean(),
        TotmModel.find({ closedAt: { $ne: null } }, { _id: 0, period: 1, star: 1, closedAt: 1, "eleven.playerId": 1, "eleven.stats.rating": 1, "jokes.key": 1, "jokes.playerId": 1, "jokes.stats.rating": 1 }).lean(),
    ])
    return addTotms(addMonthAwards(heldTitles(periods), awards), totms)
}
