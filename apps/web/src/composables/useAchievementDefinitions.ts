import type { IAchievementDefinitionWithStats } from "@trueno-proclub-services/shared"
import { tpcsApi } from "@/lib/api"
import { createCachedResource } from "./cachedResource"

const resource = createCachedResource<{ club: IAchievementDefinitionWithStats[]; account: IAchievementDefinitionWithStats[] }>({ club: [], account: [] }, async () => {
    const [club, account] = await Promise.all([tpcsApi.achievements.getDefinitions(), tpcsApi.achievements.getAccountDefinitions()])
    return { club, account }
})

/** Todos los logros del club y los de cuenta, con cuánta gente los tiene (se piden una vez) */
export const useAchievementDefinitions = () => resource
