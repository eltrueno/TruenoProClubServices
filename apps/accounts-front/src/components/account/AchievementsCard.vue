<script setup lang="ts">
/**
 * "Mis logros": los CasePuntos de la cuenta (los de sus logros de cuenta más los de su jugador en
 * cada club) y los logros de cuenta, que son comunes a todos los clubes. Los de cada club se
 * ven en la ficha del jugador en la web de ese club.
 */
import { computed, onMounted, ref } from "vue"
import {
    ACHIEVEMENT_CATEGORY_LABELS,
    achievementOwnershipLabel, formatPoints,
    type AchievementCategory, type IAchievementDefinitionWithStats
} from "@trueno-proclub-services/shared"
import { CLUBS, type ClubLink } from "@/config/site"
import { clubApi, type IMyAchievements } from "@/lib/api"
import { useRanking } from "@/composables/useRanking"
import LevelSummary from "@trueno-proclub-services/ui/levels/LevelSummary.vue"
import AchievementTile from "@trueno-proclub-services/ui/achievements/AchievementTile.vue"
import AchievementDetail from "@trueno-proclub-services/ui/achievements/AchievementDetail.vue"

const loading = ref(true)
const failed = ref(false)
const mine = ref<IMyAchievements | null>(null)
/** id de EA de cada club (lo dice su api), para saber de qué club son los puntos */
const clubById = ref(new Map<number, ClubLink>())
const definitions = ref<IAchievementDefinitionWithStats[]>([])
const showAll = ref(false)
const { byTotal, load: loadRanking } = useRanking()
const standing = computed(() => byTotal.value.find((p) => p.playerId === mine.value?.playerId) ?? null)
onMounted(loadRanking)

/** Orden dentro de cada apartado: conseguidos primero y, dentro, los más especiales */
const RARITY_RANK: Record<string, number> = { legendary: 3, epic: 2, rare: 1, common: 0 }
const ACCOUNT_CATEGORIES: AchievementCategory[] = ["account", "global", "collection"]

onMounted(async () => {
    // La base es común: vale lo que responda el api de cualquier club. Se pregunta a todos
    // para saber además el id de cada uno (los puntos de club vienen por id de EA)
    const answers = await Promise.allSettled(CLUBS.map(async (club) => {
        const api = clubApi(club)
        const [achievements, defs] = await Promise.all([api.myAchievements(), api.accountAchievementDefinitions()])
        return { club, achievements, defs }
    }))
    for (const answer of answers) {
        if (answer.status === "rejected") {
            console.warn("[cuenta] Logros: un api no responde", answer.reason)
            continue
        }
        const { club, achievements, defs } = answer.value
        if (achievements.clubId) clubById.value.set(achievements.clubId, club)
        if (!mine.value) {
            mine.value = achievements
            definitions.value = defs
        }
    }
    failed.value = !mine.value
    loading.value = false
})

const items = computed(() => {
    const unlocks = mine.value?.achievements ?? []
    return definitions.value.map(({ _id, ...def }) => {
        const got = unlocks.filter((u) => u.achievementId === _id)
        return {
            id: _id, def,
            unlockedAt: got.reduce<Date | string | undefined>((last, u) => (!last || new Date(u.unlockedAt) > new Date(last) ? u.unlockedAt : last), undefined),
            unlocked: got.length > 0,
            secret: !!def.hidden && got.length === 0,
            times: got.length,
            reached: got.reduce<number | undefined>((max, u) => (u.reached && u.reached > (max ?? 0) ? u.reached : max), undefined),
            progress: mine.value?.progress?.[_id],
            ownership: achievementOwnershipLabel(def.unlockedCount ?? 0, def.unlockedPercent ?? 0, { one: "cuenta", many: "cuentas" }),
        }
    })
})

const groups = computed(() =>
    ACCOUNT_CATEGORIES.map((key) => {
        const all = items.value.filter((i) => i.def.category === key)
            .sort((a, b) => Number(b.unlocked) - Number(a.unlocked) || Number(a.secret) - Number(b.secret) || RARITY_RANK[b.def.rarity] - RARITY_RANK[a.def.rarity] || b.def.points - a.def.points)
        return { key, label: ACHIEVEMENT_CATEGORY_LABELS[key], unlocked: all.filter((i) => i.unlocked).length, total: all.length, items: all.filter((i) => i.unlocked || (showAll.value && !i.secret)), hidden: showAll.value ? all.filter((i) => i.secret) : [] }
    }).filter((g) => g.total > 0)
)

/** El logro cuya ventana está abierta */
const openId = ref<string | null>(null)
const openItem = computed(() => items.value.find((i) => i.id === openId.value) ?? null)

const unlockedCount = computed(() => items.value.filter((i) => i.unlocked).length)
const clubPoints = computed(() =>
    (mine.value?.points.clubs ?? []).map((c) => ({ ...c, club: clubById.value.get(c.clubId) ?? null })))
</script>

<template>
    <section class="rounded-box bg-base-200 shadow-md p-4 sm:p-6" aria-labelledby="mis-logros">
        <div class="flex items-center justify-between gap-3 mb-5">
            <h2 id="mis-logros" class="text-xs font-black text-base-content/75 uppercase tracking-widest">Mis logros</h2>
            <button v-if="!loading && !failed && mine?.playerId" class="btn btn-sm btn-ghost" @click="showAll = !showAll">
                {{ showAll ? "Solo los conseguidos" : "Ver todos" }}
            </button>
        </div>

        <div v-if="loading" class="space-y-3" aria-busy="true">
            <div class="skeleton h-16 w-full"></div>
            <div class="skeleton h-10 w-full"></div>
        </div>

        <p v-else-if="failed" role="alert" class="text-sm text-base-content/75">No se han podido cargar tus logros ahora mismo.</p>

        <template v-else-if="mine">
            <!-- CasePuntos, nivel y puesto -->
            <div class="flex flex-wrap items-end gap-x-8 gap-y-2">
                <p>
                    <span class="text-5xl font-black tabular-nums text-brand">{{ formatPoints(mine.points.total) }}</span>
                    <span class="block text-xs font-bold uppercase tracking-wide text-base-content/75">CasePuntos</span>
                </p>
                <p v-if="mine.playerId">
                    <span class="text-3xl font-black tabular-nums">{{ unlockedCount }}</span>
                    <span class="text-lg font-black text-base-content/65 tabular-nums"> / {{ items.length }}</span>
                    <span class="block text-xs font-bold uppercase tracking-wide text-base-content/75">logros de cuenta</span>
                </p>
            </div>
            <p v-if="mine.playerId" class="text-xs text-base-content/75 mt-1">
                {{ mine.points.account }} de logros de cuenta<template v-for="c in clubPoints" :key="c.clubId"> · {{ formatPoints(c.points) }} en {{ c.club?.name ?? "otro club" }}</template>
            </p>
            <LevelSummary v-if="mine.playerId" class="mt-5" :points="mine.points.total" :standing="standing" ranking-href="/ranking" you />

            <p v-if="!mine.playerId" class="text-sm text-base-content/75 mt-4">
                Los logros de cuenta son para quien tiene su cuenta vinculada a su jugador. Pide la vinculación en
                <a href="/bienvenida" class="link">Vincular mi jugador</a> y, cuando un admin la apruebe, recibirás de golpe todos los que ya te correspondan.
            </p>
            <p v-else-if="unlockedCount === 0 && !showAll" class="text-sm text-base-content/75 mt-4">
                Todavía no tienes logros de cuenta. Si te acabas de vincular, aparecen en unos minutos.
            </p>

            <!-- Logros de cuenta por apartados -->
            <div v-for="g in groups" v-show="g.items.length || g.hidden.length" :key="g.key" class="mt-5">
                <div class="flex items-baseline justify-between gap-2 mb-2">
                    <h3 class="text-sm font-black uppercase tracking-wide">{{ g.label }}</h3>
                    <span class="text-xs font-bold text-base-content/75 tabular-nums">{{ g.unlocked }} / {{ g.total }}</span>
                </div>
                <ul class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <li v-for="i in g.items" :key="i.id" class="flex">
                        <AchievementTile class="w-full" :item="i" you @open="openId = $event" />
                    </li>
                    <li v-if="g.hidden.length" class="flex">
                        <AchievementTile class="w-full" :item="g.hidden[0]" :hidden-count="g.hidden.length" />
                    </li>
                </ul>
            </div>

            <AchievementDetail :item="openItem" you @close="openId = null" />

            <p v-if="mine.playerId" class="text-xs text-base-content/75 mt-5">
                Los logros de cada club se ven en la ficha de tu jugador, en la web de ese club.
            </p>
        </template>
    </section>
</template>
