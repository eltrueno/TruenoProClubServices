import { computed } from "vue"
import ClubMatchEntity from "@/model/match/ClubMatchEntity"
import { tpcsApi } from "@/lib/api"
import { createCachedResource, createCachedResourceMap, type CachedResource } from "./cachedResource"

const toEntities = (list: Awaited<ReturnType<typeof tpcsApi.matches.getAll>>) => list.map((m) => new ClubMatchEntity(m))

// Todos los partidos del club (lista de /partidos, últimos partidos del index…)
const all = createCachedResource<ClubMatchEntity[]>([], async () => toEntities(await tpcsApi.matches.getAll()))

// Los últimos partidos (/matches/ordered?limit): pocos KB. Para lo de arriba de la portada (el marcador),
// que así no espera a la lista completa (~1,8 MB con las stats de cada jugador)
const RECENT = 10
const recent = createCachedResource<ClubMatchEntity[]>([], async () => toEntities(await tpcsApi.matches.getLatest(RECENT)))

// Solo si los últimos se quedan cortos: un directo largo con más de 10 partidos (LiveNow)
const LONG = 40
const long = createCachedResource<ClubMatchEntity[]>([], async () => toEntities(await tpcsApi.matches.getLatest(LONG)))

// Un partido ya jugado no cambia con uno nuevo: no se recarga en directo
const byId = createCachedResourceMap<ClubMatchEntity | undefined>(undefined, async (id) => new ClubMatchEntity(await tpcsApi.matches.getById(id)), { live: false })

// Partidos de un jugador (incluye los de 0 segundos; filtrarlos es cosa de la vista)
const byPlayer = createCachedResourceMap<ClubMatchEntity[]>([], async (key) => {
    const [playerId, limit] = key.split("|")
    return toEntities(await tpcsApi.matches.getByPlayer(playerId, limit ? Number(limit) : undefined))
})

/**
 * Partidos con caché compartida entre islas y navegaciones.
 * - `matches` + `load()`: lista completa.
 * - `match(id)`: un partido; si la lista ya está cargada se resuelve de ahí sin ir al api.
 * - `playerMatches(playerId)`: partidos de un jugador.
 * - `recent` + `loadRecent()`: los últimos 10, del más nuevo al más viejo (si la lista completa ya
 *   está, sale de ella). Para lo que solo necesita lo último y quiere salir cuanto antes.
 */
export function useMatches() {
    const match = (id: string | number): CachedResource<ClubMatchEntity | undefined> => {
        const key = String(id)
        const resource = byId(key)
        if (!resource.loaded.value && all.loaded.value) {
            const found = all.data.value.find((m) => String(m.matchId) === key)
            if (found) {
                resource.data.value = found
                resource.status.value = 200
                resource.loaded.value = true
            }
        }
        return resource
    }

    const playerMatches = (playerId: string, limit?: number) => byPlayer(`${playerId}|${limit ?? ""}`)

    const latest = computed(() => [...all.data.value].sort((a, b) => b.timestamp - a.timestamp))

    const recentList = computed(() => (all.loaded.value ? latest.value.slice(0, RECENT) : [...recent.data.value].sort((a, b) => b.timestamp - a.timestamp)))
    const loadRecent = () => (all.loaded.value ? Promise.resolve() : recent.load())

    /** Los últimos que haya cargados: la lista completa, los 40 últimos o los 10 */
    const longest = computed(() => (all.loaded.value ? latest.value : long.loaded.value ? long.data.value : recentList.value))
    const loadLong = () => (all.loaded.value ? Promise.resolve() : long.load())

    return {
        recent: recentList,
        longest,
        loadLong,
        recentLoading: computed(() => !all.loaded.value && recent.loading.value),
        recentHasError: computed(() => !all.loaded.value && recent.hasError.value),
        loadRecent,
        matches: all.data,
        latest,
        loading: all.loading,
        status: all.status,
        error: all.error,
        hasError: all.hasError,
        loaded: all.loaded,
        load: all.load,
        match,
        playerMatches
    }
}
