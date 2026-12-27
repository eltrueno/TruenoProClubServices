import { computed, ref, shallowRef } from "vue"
import { mergeRankings, rankPlayers, type IRanking } from "@trueno-proclub-services/shared"
import { CLUBS, type ClubLink } from "@/config/site"
import { clubApi } from "@/lib/api"

// Caché de módulo: se pide una vez por página
const answers = shallowRef<{ club: ClubLink; ranking: IRanking }[]>([])
const loading = ref(true)
let pending: Promise<void> | null = null

/** Ranking de CasePuntos de todos los clubes juntos. Si el api de uno no responde, salen los del otro */
export function useRanking() {
    const load = () => (pending ??= Promise.allSettled(CLUBS.map(async (club) => ({ club, ranking: await clubApi(club).ranking() })))
        .then((results) => {
            answers.value = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []))
            for (const r of results) if (r.status === "rejected") console.warn("[ranking] Un api no responde", r.reason)
            loading.value = false
        }))

    const players = computed(() => mergeRankings(answers.value.map((a) => a.ranking))
        .map((p) => ({ ...p, clubs: p.clubs.map((i) => answers.value[i]!.club) })))
    const byTotal = computed(() => rankPlayers(players.value, "total"))
    const byMonth = computed(() => rankPlayers(players.value, "month"))
    /** YYYY-MM */
    const month = computed(() => answers.value.reduce((last, a) => (a.ranking.month > last ? a.ranking.month : last), ""))
    /** clubes cuyo api no ha respondido */
    const missing = computed(() => (loading.value ? [] : CLUBS.filter((c) => !answers.value.some((a) => a.club.id === c.id))))
    return { load, loading, players, byTotal, byMonth, month, missing }
}
