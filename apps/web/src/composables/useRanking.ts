import { computed } from "vue"
import { lookOf as lookFrom, type IRanking } from "@trueno-proclub-services/shared"
import { tpcsApi } from "@/lib/api"
import { createCachedResource } from "./cachedResource"

const resource = createCachedResource<IRanking>({ month: "", players: [] }, () => tpcsApi.ranking())
const byId = computed(() => new Map(resource.data.value.players.map((p) => [p.playerId, p])))

/**
 * CasePuntos de los jugadores del club, para el nivel, el marco y el puesto. Se pide una vez y lo comparten
 * todas las islas. Sin cargar (o si falla), `pointsOf` da null y no se pinta ningún nivel.
 */
export function useRanking() {
    const rowOf = (playerId: string | null | undefined) => (playerId ? byId.value.get(playerId) ?? null : null)
    const pointsOf = (playerId: string | null | undefined) => rowOf(playerId)?.total ?? null
    /** Marco, fondo y título de un jugador; null si no ha cargado o no es del club */
    const lookOf = (playerId: string | null | undefined) => {
        const row = rowOf(playerId)
        return row && lookFrom(row.total, row.style)
    }
    return { ...resource, rowOf, pointsOf, lookOf }
}
