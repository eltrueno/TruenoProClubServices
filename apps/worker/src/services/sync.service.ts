import { getClubMatchHistory, TPlatformType } from '@trueno-proclub-services/eafcapi';
import { getLatestMatch, insertMatch } from "../controllers/match.controller.js";
import type { IMatch } from "@trueno-proclub-services/shared"
import MatchDTO from "../dtos/match.dto.js";
import { getMatchProducer } from "../events/index.js"
import { computePlayerStatsAverages } from "./averageStats.service.js"
import { MatchModel } from "@trueno-proclub-services/shared/models"
import { buildMatchAnnouncement, isRecent } from "./matchAnnouncement.js"

/**
 * Fetches recent matches from EA and processes any new ones.
 * Devuelve cuántos partidos nuevos ha metido y, si algo ha fallado, el error (para el panel admin).
 */
export const syncRecentMatches = async (clubId: number, platform: string): Promise<{ inserted: number; error?: string }> => {
    let inserted = 0
    try {
        const types: any[] = ["leagueMatch", "playoffMatch", "friendlyMatch"];
        const matchTypeMap: Record<string, string> = {
            "leagueMatch": "league",
            "playoffMatch": "playoff",
            "friendlyMatch": "friendly"
        };

        const results = await Promise.all(
            types.map(type => getClubMatchHistory(<TPlatformType>platform, clubId, type))
        );

        const leagueMatches = results[0] || [];
        const playoffMatches = results[1] || [];
        const friendlyMatches = results[2] || [];

        const resp = await getLatestMatch();
        const latestDbMatch: IMatch | undefined = (resp && resp.length > 0) ? <IMatch>resp[0] : undefined;

        if (latestDbMatch) {
            const matchesToInsert: any[] = [];

            // Helper to filter new matches
            const filterNew = (apiMatches: any[], type: string) => {
                for (const match of apiMatches) {
                    if (match.timestamp >= latestDbMatch.timestamp && Number(match.matchId) !== latestDbMatch.matchId) {
                        match.matchType = matchTypeMap[type];
                        matchesToInsert.push(match);
                    }
                }
            };

            filterNew(leagueMatches, "leagueMatch");
            filterNew(playoffMatches, "playoffMatch");
            filterNew(friendlyMatches, "friendlyMatch");

            // Liga, playoff y amistosos llegan en listas separadas: se ordenan por fecha, porque
            // las rachas y los logros de calendario dependen de procesarlos en orden
            matchesToInsert.sort((a, b) => Number(a.timestamp) - Number(b.timestamp));

            for (const match of matchesToInsert) {
                const inserted = new MatchDTO(match);
                await insertMatch(match);
                // Los nulos no se anuncian, ni los viejos (tras días sin sincronizar). Los amistosos sí:
                // el bot decide con los ajustes del club (todos, solo oficiales o solo derbis)
                if (!inserted.voided && isRecent(inserted as unknown as IMatch)) {
                    try {
                        const saved = await MatchModel.findOne({ matchId: Number(match.matchId) }).lean<IMatch>()
                        if (saved) await getMatchProducer().publish(await buildMatchAnnouncement(saved))
                    } catch (err) {
                        console.error("[Sync Service] No se ha podido anunciar el partido", match.matchId, err)
                    }
                }
            }

            inserted = matchesToInsert.length
            if (matchesToInsert.length > 0) {
                console.info(`[Sync Service] Inserted ${matchesToInsert.length} new matches`);
                console.info(`[Sync Service] Recalculating player averages...`);
                await computePlayerStatsAverages();
                console.info(`[Sync Service] Player averages recalculated`);

            }
        } else {
            console.info("[Sync Service] No matches found in database. Performing initial ingest...");
            // Todo, en orden cronológico (las rachas y los logros de calendario dependen del orden)
            const tag = (apiMatches: any[], type: string) => apiMatches.map((match) => {
                match.matchType = matchTypeMap[type];
                return match;
            });
            const all = [...tag(leagueMatches, "leagueMatch"), ...tag(playoffMatches, "playoffMatch"), ...tag(friendlyMatches, "friendlyMatch")]
                .sort((a, b) => Number(a.timestamp) - Number(b.timestamp));
            for (const match of all) {
                await insertMatch(match);
            }
            inserted = all.length
            console.info(`[Sync Service] Initial ingest complete: ${leagueMatches.length + playoffMatches.length + friendlyMatches.length} matches`);
        }
    } catch (error) {
        console.error("[Sync Service] Error during match sync:", error);
        return { inserted, error: error instanceof Error ? error.message : String(error) }
    }
    return { inserted }
};
