<script setup lang="ts">
/** Uno del once: con quién jugó, cuánto le saca a la media de su puesto y lo que hizo en los derbis del mes en ese puesto */
import { computed } from "vue"
import { decimal, type ITotmPick } from "@trueno-proclub-services/shared"
import LevelAvatar from "@trueno-proclub-services/ui/levels/LevelAvatar.vue"
import LevelBadge from "@trueno-proclub-services/ui/levels/LevelBadge.vue"
import ClubCrest from "@/components/ui/ClubCrest.vue"
import { clubNamed } from "@/config/club"
import { translatePosition } from "@/i18n/translations"
import { ratingTone } from "@/lib/pitch"
import { communityPlayerUrl, hasProfile } from "@/lib/query"

const props = defineProps<{ pick: ITotmPick; star: boolean; you?: boolean }>()
const LINE: Record<string, string> = { goalkeeper: "los porteros", defender: "los defensas", midfielder: "los centrocampistas", forward: "los delanteros" }
const percent = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : "–")
const edge = computed(() => `${props.pick.edge >= 0 ? "+" : "−"}${decimal(Math.abs(props.pick.edge), 2)}`)
const numbers = computed<[string, string | number][]>(() => {
    const s = props.pick.stats
    const goals: [string, number][] = [["Goles", s.goals], ["Asistencias", s.assists]], passes: [string, string] = ["Pases buenos", percent(s.passesSuccess, s.passesMade)]
    const own: Record<string, [string, string | number][]> = {
        goalkeeper: [["Paradas", s.saves], ["A cero", s.cleanSheets], ["Encajados", s.goalsConceded], passes],
        defender: [["Robos", s.tacklesSuccess], passes, ...goals],
        midfielder: [...goals, passes, ["Robos", s.tacklesSuccess]],
        forward: [...goals, ["Tiros", s.shots], passes],
    }
    return [["Derbis", s.games], ["Ganados", s.wins], ...(own[props.pick.position] ?? goals), ["MVP", s.motm], ["Rojas", s.redCards]].slice(0, 8) as [string, string | number][]
})
</script>

<template>
    <article class="rounded-box bg-base-200 shadow-md p-4 sm:p-5 flex flex-col gap-4">
        <header class="flex items-center gap-3 sm:gap-4">
            <LevelAvatar :src="pick.imageUrl" :look="pick.look" class="size-17 sm:size-24" />
            <div class="min-w-0 flex-1">
                <p class="text-sm font-semibold text-base-content/75">{{ translatePosition(pick.position) }}<template v-if="star">, <span class="font-bold text-amber-800 dark:text-amber-400">estrella del derbi</span></template></p>
                <h3 class="text-lg sm:text-2xl font-black leading-tight wrap-anywhere line-clamp-2">{{ pick.playerName }} <LevelBadge v-if="hasProfile(pick.playerId, pick.playerName)" :points="pick.points" class="align-[-0.2em]" /></h3>
                <ul class="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm font-semibold">
                    <li v-for="c in pick.clubs" :key="c.clubId" class="flex items-center gap-1.5"><ClubCrest :club="clubNamed(c.name)" :name="c.name" class="size-5" />{{ c.games }} {{ c.games === 1 ? "derbi" : "derbis" }}</li>
                </ul>
            </div>
            <span class="shrink-0 rounded-xl px-2 py-1 sm:px-3 sm:py-1.5 text-2xl sm:text-4xl font-black tabular-nums leading-none shadow" :class="ratingTone(pick.stats.rating)" title="Nota media">{{ decimal(pick.stats.rating) }}</span>
        </header>
        <p class="text-sm"><strong class="tabular-nums" :class="pick.edge >= 0 ? 'text-success' : 'text-error'">{{ edge }}</strong> sobre la media de {{ LINE[pick.position] }} en los derbis del mes.<template v-if="pick.otherGames"> También jugó {{ pick.otherGames }} en otro puesto, que aquí no {{ pick.otherGames === 1 ? "cuenta" : "cuentan" }}.</template></p>
        <dl class="grid grid-cols-4 gap-x-2 gap-y-3">
            <div v-for="[label, value] in numbers" :key="label" class="flex flex-col-reverse justify-end min-w-0">
                <dt class="text-xs leading-tight text-base-content/75">{{ label }}</dt>
                <dd class="text-xl sm:text-2xl font-black tabular-nums leading-none whitespace-nowrap">{{ value }}</dd>
            </div>
        </dl>
        <a v-if="hasProfile(pick.playerId, pick.playerName)" :href="communityPlayerUrl(pick)" class="btn btn-sm rounded-xl self-start bg-base-300 border-0">{{ you ? "Ver tu ficha" : "Ver su ficha" }}</a>
    </article>
</template>
