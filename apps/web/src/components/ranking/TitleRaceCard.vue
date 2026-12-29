<script setup lang="ts">
/** Una carrera (Pichichi, Asistente…): el podio y debajo los que van detrás. `full`: la tabla entera, cuando se mira solo esta. `wide`: ocupa la fila entera */
import { computed, ref } from "vue"
import { isClosed, minGamesOf, raceGames, raceNumber, raceUnit, titlePodium, titleRankingPath, titleRace, titleRows, type TitleRaceKey, type TitleStanding } from "@trueno-proclub-services/shared"
import LevelAvatar from "@trueno-proclub-services/ui/levels/LevelAvatar.vue"
import PodiumSteps from "@trueno-proclub-services/ui/levels/PodiumSteps.vue"
import HelpTip from "@/components/ui/HelpTip.vue"
import ShareButton from "@/components/ui/ShareButton.vue"
import { CLUB } from "@/config/club"
import { useMembers } from "@/composables/useMembers"
import { useRanking } from "@/composables/useRanking"
import { routes, shareUrls } from "@/lib/query"
import { RACE_ICONS } from "@/lib/raceIcons"

const props = defineProps<{ race: TitleRaceKey; period: string; standing: TitleStanding; myId?: string | null; full?: boolean; wide?: boolean }>()
const emit = defineEmits<{ open: [race: TitleRaceKey] }>()

/** Los que salen bajo el podio sin pedir más */
const SHOWN = 3
const { memberFor, imageFor } = useMembers()
const { data: ranking, lookOf } = useRanking()
const info = computed(() => titleRace(props.race))
const min = computed(() => minGamesOf(props.period, props.race))
const closed = computed(() => isClosed(props.period))
const nameOf = (r: { playerId: string; playerName: string }) => memberFor(r.playerId)?.playerName ?? r.playerName
/** Sin «de defensa», que ya lo dice la cabecera */
const games = (n: number) => `${n} ${n === 1 ? "partido" : "partidos"}`
const holder = computed(() => props.standing.holder)
const since = computed(() => (holder.value ? new Date(holder.value.since).toLocaleDateString("es-ES", { day: "numeric", month: "short" }) : ""))

const byId = computed(() => new Map(ranking.value.players.map((p) => [p.playerId, p])))
const played = computed(() => new Map(props.standing.table.map((r) => [r.playerId, r.gamesPlayed])))
const podium = computed(() => titlePodium(props.standing, props.period, props.race).map((r) => ({
    playerId: r.playerId, playerName: nameOf(r), imageUrl: imageFor(r.playerId), href: routes.player(r.playerId),
    total: byId.value.get(r.playerId)?.total ?? 0, style: byId.value.get(r.playerId)?.style ?? null, value: r.value, rank: r.rank!,
})))
const rows = computed(() => {
    const top = new Set(podium.value.map((p) => p.playerId))
    return titleRows(props.standing, props.period, props.race).filter((r) => !top.has(r.playerId))
})
const all = ref(false)
const visible = computed(() => {
    if (all.value || props.full) return rows.value
    const first = rows.value.slice(0, SHOWN)
    const mine = rows.value.slice(SHOWN).find((r) => r.playerId === props.myId)
    return mine ? [...first, mine] : first
})
</script>

<template>
    <section class="rounded-box bg-base-200 shadow-md overflow-hidden" :aria-label="info.name">
        <header class="flex items-start gap-3 px-4 sm:px-6 pt-4 sm:pt-5">
            <span class="grid place-items-center size-11 shrink-0 rounded-xl bg-primary text-primary-content" aria-hidden="true"><svg class="size-6" viewBox="0 0 24 24" fill="currentColor" v-html="RACE_ICONS[race]"></svg></span>
            <div class="min-w-0 flex-1">
                <div class="flex items-center gap-2">
                <h3 class="text-xl sm:text-2xl font-black uppercase tracking-tight leading-none">
                    <a v-if="!full" :href="titleRankingPath(period, race)" class="hover:text-primary" :title="`Ver solo ${info.name}`" @click.exact.prevent="emit('open', race)">{{ info.name }}</a>
                    <template v-else>{{ info.name }}</template>
                </h3>
                <HelpTip v-if="info.seasonOnly" :label="`Qué es ${info.name}`">
                    <p class="font-black mb-1.5">Quien más rojas lleva</p>
                    <p>Solo hay el de la temporada: en un mes hay tan pocas rojas que con una casi lo ganarías.</p>
                    <p class="mt-1.5">Quien lo lleva se puede poner su título y el fondo «Se busca». Si le pasan, los pierde.</p>
                </HelpTip>
                </div>
                <p class="mt-1 text-sm text-base-content/75">{{ info.what }}<template v-if="holder"> · {{ closed ? "fue suyo" : "lo lleva" }} desde el {{ since }}</template></p>
            </div>
            <ShareButton :url="shareUrls.ranking(period, race)" :title="`${info.name} · ${CLUB.name}`" />
        </header>

        <div class="mx-auto px-3 sm:px-6 pt-5" :class="(full || wide) && 'max-w-3xl'">
            <PodiumSteps v-if="podium.length" :players="podium">
                <template #detail="{ player }"><span class="text-xs sm:text-sm text-base-content/75">{{ games(played.get(player.playerId) ?? 0) }}</span></template>
                <template #value="{ player }">{{ raceNumber(race, player.value) }}<span class="sr-only"> {{ raceUnit(race, player.value) }}</span></template>
            </PodiumSteps>
            <p v-else class="grid place-items-center min-h-40 text-center text-base-content/75">{{ closed ? "Este mes se quedó sin dueño." : `Aún no es de nadie: hacen falta ${raceGames(race, min)} para optar.` }}</p>
        </div>

        <ol v-if="visible.length" class="border-t border-base-content/15 divide-y divide-base-content/8">
            <li v-for="r in visible" :key="r.playerId">
                <a :href="routes.player(r.playerId)" class="flex items-center gap-3 px-3 sm:px-5 py-1.5 hover:bg-base-content/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary" :class="r.playerId === myId && 'bg-primary/10'">
                    <span class="w-6 shrink-0 text-right font-black tabular-nums text-base-content/70">{{ r.rank ?? "–" }}</span>
                    <LevelAvatar :src="imageFor(r.playerId)" :look="lookOf(r.playerId)" class="size-11" />
                    <span class="min-w-0 flex-1">
                        <span class="block font-bold truncate leading-tight">{{ nameOf(r) }}<span v-if="r.playerId === myId" class="badge badge-xs badge-primary font-bold ml-1.5">Tú</span></span>
                        <span class="block text-xs text-base-content/75">{{ r.missing && !closed ? `Le ${r.missing === 1 ? "falta" : "faltan"} ${games(r.missing)} para optar` : games(r.gamesPlayed) }}</span>
                    </span>
                    <span class="shrink-0 text-lg font-black tabular-nums">{{ raceNumber(race, r.value) }}</span>
                </a>
            </li>
        </ol>
        <button v-if="!full && (rows.length > visible.length || all)" type="button" class="btn btn-ghost btn-sm btn-block rounded-none h-10" :aria-expanded="all" @click="all = !all">{{ all ? "Ver menos" : `Ver ${rows.length - visible.length} más` }}</button>
    </section>
</template>
