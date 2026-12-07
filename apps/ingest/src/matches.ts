import { getClubMatchHistory, type TPlatformType } from "@trueno-proclub-services/eafcapi"
import type { IMatch, MatchType } from "@trueno-proclub-services/shared"
import { MatchModel } from "@trueno-proclub-services/shared/models"
import MatchDTO from "./dtos/match.dto.js"

/**
 * Los partidos nuevos de EA, a la base del club. Solo guarda: el worker los procesa (stats, logros,
 * aviso) cuando le llega `match.ingested`, por orden de fecha.
 *
 * Se puede repetir sin miedo (varias réplicas, reintentos): el `_id` es el `matchId`, así que un
 * partido que ya está da clave duplicada y se salta.
 */

const TYPES: { ea: "leagueMatch" | "playoffMatch" | "friendlyMatch"; type: MatchType }[] = [
    { ea: "leagueMatch", type: "league" },
    { ea: "playoffMatch", type: "playoff" },
    { ea: "friendlyMatch", type: "friendly" },
]

const isDuplicate = (err: unknown) => (err as { code?: number })?.code === 11000

/** Guarda uno, sin procesar. false si ya estaba */
async function save(raw: any): Promise<boolean> {
    const match: IMatch = new MatchDTO(raw)
    try {
        await MatchModel.create({ ...match, _id: match.matchId, processedAt: null })
        return true
    } catch (err) {
        if (isDuplicate(err)) return false
        throw err
    }
}

/**
 * Pide a EA los últimos de cada tipo y guarda los que no están. Devuelve los ids guardados, en orden
 * de fecha. Si no hay ninguno en la base (club nuevo), guarda todo lo que da EA.
 */
export async function ingestRecentMatches(clubId: number, platform: string): Promise<number[]> {
    // (el tipo de eafcapi no incluye los amistosos, aunque EA los da igual)
    const lists: any[][] = await Promise.all(TYPES.map((t) => getClubMatchHistory(<TPlatformType>platform, clubId, t.ea as any)))
    const latest = await MatchModel.findOne().sort({ timestamp: -1 }).select({ matchId: 1, timestamp: 1 }).lean<{ matchId: number; timestamp: number }>()

    const candidates: any[] = []
    TYPES.forEach((t, i) => {
        for (const m of lists[i] || []) {
            // Los de antes del último guardado ya los tenemos (EA no inventa partidos viejos)
            if (latest && (Number(m.timestamp) < latest.timestamp || Number(m.matchId) === latest.matchId)) continue
            m.matchType = t.type
            candidates.push(m)
        }
    })
    // Liga, playoff y amistosos llegan en listas separadas: por fecha (el worker también los coge así)
    candidates.sort((a, b) => Number(a.timestamp) - Number(b.timestamp))

    const saved: number[] = []
    for (const m of candidates) {
        if (await save(m)) saved.push(Number(m.matchId))
    }
    if (!latest) console.info(`[Matches] Base vacía: guardados ${saved.length} partidos de EA`)
    return saved
}
