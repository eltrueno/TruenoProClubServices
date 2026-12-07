import { ClubMemberModel } from "@trueno-proclub-services/shared/models"
import { compactObject } from "@trueno-proclub-services/shared"
import { getClubMembers, type TPlatformType } from "@trueno-proclub-services/eafcapi"
import MemberInfoDTO from "./dtos/member.dto.js"

/**
 * Datos de los socios desde `members/stats` de EA (proName, proOverall…). Ese endpoint no trae id:
 * se casa por `playerName` con los socios que ya existen (los da de alta el worker al procesar los
 * partidos, que son los que traen el `playerId`). Solo se escriben los campos con valor: uno vacío
 * nunca pisa un dato bueno. Se puede repetir sin miedo (varias réplicas, reintentos).
 */
const upsertMemberInfo = async (info: MemberInfoDTO) => {
    const { playerName, ...fields } = info
    const toSet = compactObject({ ...fields })
    if (Object.keys(toSet).length === 0) return null
    return ClubMemberModel.updateOne({ playerName }, { $set: toSet })
}

export async function syncMembersFromEA(clubId: number, platform: string): Promise<void> {
    try {
        const eaMembers = await getClubMembers(<TPlatformType>platform, clubId)
        if (!eaMembers || !Array.isArray(eaMembers) || eaMembers.length === 0) {
            console.warn("[Members] EA no ha devuelto socios: no se actualiza nada")
            return
        }
        let matched = 0
        for (const raw of eaMembers) {
            const dto = new MemberInfoDTO(raw)
            if (!dto.playerName) continue
            const res = await upsertMemberInfo(dto)
            if (res?.matchedCount) matched++
        }
        console.info(`[Members] Datos de EA al día (${matched}/${eaMembers.length} casados por nombre)`)
    } catch (error) {
        console.error("[Members] Error al pedir los socios a EA:", error)
    }
}
