import type { IMonthAward, IMonthDetails, IMyMonthVote } from "@trueno-proclub-services/shared"
import { CLUBS, type ClubLink } from "@/config/site"
import { ApiError, clubApi } from "./api"

/**
 * Jugador del mes. La votación es una sola y está en la base compartida: vale el api de cualquier club, así que si uno
 * está caído se pregunta al siguiente. Lo que conteste (que no se puede votar, por ejemplo) sí es la respuesta.
 */
export async function anyClub<T>(call: (api: ReturnType<typeof clubApi>) => Promise<T>, clubs: ClubLink[] = CLUBS): Promise<T> {
    const [club, ...rest] = clubs
    try {
        return await call(clubApi(club!))
    } catch (e) {
        if (!rest.length || (e instanceof ApiError && e.httpStatus > 0 && e.httpStatus < 500)) throw e
        return anyClub(call, rest)
    }
}

export const getMonthAward = (): Promise<IMonthAward> => anyClub((api) => api.monthAward())
export const getMonthDetails = (): Promise<IMonthDetails> => anyClub((api) => api.monthDetails())
export const getMyVote = (): Promise<IMyMonthVote> => anyClub((api) => api.myVote())
export const sendVote = (playerId: string): Promise<IMyMonthVote> => anyClub((api) => api.vote(playerId))
