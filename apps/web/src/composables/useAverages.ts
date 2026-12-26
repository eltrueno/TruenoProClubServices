import { computed } from "vue"
import AverageStatsEntity from "@/model/AverageStatsEntity"
import { tpcsApi } from "@/lib/api"
import { createCachedResource } from "./cachedResource"

const resource = createCachedResource<AverageStatsEntity[]>([], async () => (await tpcsApi.averages.getAll()).map((a) => new AverageStatsEntity(a)))

/** Medias por posición (y la `general`, la del club): se piden una vez y las comparten la ficha y el partido */
export function useAverages() {
    return {
        averages: resource.data,
        /** Aún no han llegado (si falla la carga, deja de esperar) */
        loading: computed(() => !resource.loaded.value && !resource.hasError.value),
        load: resource.load,
    }
}
