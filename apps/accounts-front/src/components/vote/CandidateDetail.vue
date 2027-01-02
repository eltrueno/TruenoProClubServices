<script setup lang="ts">
/**
 * Un candidato con todo lo que hizo en el mes, en una ventana: los números gordos, en cada club, en cada puesto (con
 * lo que importa en él), lo demás y su mejor partido. Se pasa al siguiente sin salir y se vota desde aquí.
 */
import { computed, nextTick, ref, watch } from "vue"
import { MONTH_METRICS_PER_GAME, backgroundUrl, decimal, monthMetric, monthMetricText, type IMonthStats, type MonthMetric, type MonthMetricKey } from "@trueno-proclub-services/shared"
import { PLAYER_PLACEHOLDER, onPlayerImageError } from "@trueno-proclub-services/ui/lib/playerImage"
import { POSITION_NAMES, brandOf, metricsOf, positionsLabel, type Nominee, type VoteState } from "@/lib/monthVote"
import VoteButton from "./VoteButton.vue"

const props = defineProps<{ nominee: Nominee | null; month: string; /** delante, los números por partido; los totales, debajo. O al revés */ byGame: boolean; state: VoteState; needs: string | null; busy?: boolean; error?: string; /** puesto en la lista, desde 1 */ place: number; count: number }>()
const emit = defineEmits<{ close: []; vote: []; step: [by: 1 | -1] }>()

const dialog = ref<HTMLDialogElement | null>(null), body = ref<HTMLElement | null>(null)
/** El último abierto: se sigue pintando mientras la ventana se va */
const shown = ref<Nominee | null>(null)
watch(() => props.nominee, async (n) => {
    if (!n) { dialog.value?.close(); return }
    const other = shown.value?.c.playerId !== n.c.playerId
    shown.value = n
    await nextTick()
    if (props.nominee && !dialog.value?.open) dialog.value?.showModal()
    if (other) body.value?.scrollTo({ top: 0 })
}, { immediate: true, flush: "post" })

const text = (k: MonthMetricKey, s: IMonthStats) => monthMetricText(monthMetric(k, props.byGame), s)
/** El otro número, en pequeño: «18 en total», «0,69 por partido» o «23 % de los partidos» */
function other(m: MonthMetric, s: IMonthStats): string {
    if (!MONTH_METRICS_PER_GAME[m.key]) return ""
    const o = monthMetric(m.key, !props.byGame), value = monthMetricText(o, s)
    return props.byGame ? `${value} en total` : o.kind === "percent" ? `${value} de los partidos` : `${value} por partido`
}
const record = (s: IMonthStats) => `${s.wins}-${s.ties}-${s.losses}`
const CLUB_KEYS = ["goals", "assists", "motm", "rating"] as const
const clubHeads = computed(() => [["PJ", "Partidos"], ["V-E-D", "Victorias, empates y derrotas"], ...CLUB_KEYS.map((k) => { const m = monthMetric(k, props.byGame); return [m.short, m.label] })] as [string, string][])
const detail = computed(() => shown.value?.detail ?? null)
const head = computed(() => { const t = detail.value?.total; return t ? metricsOf("all", true, props.byGame).map((m) => ({ key: m.key, label: m.label, value: monthMetricText(m, t), other: other(m, t) })) : [] })
const more = computed(() => {
    const t = detail.value?.total
    return t ? [
        { title: "En ataque", rows: [["Tiros", t.shots], ["Tiros por partido", decimal(t.games ? t.shots / t.games : 0)], ["Tiros que acaban en gol", text("shotAccuracy", t)]] },
        { title: "Con el balón", rows: [["Pases buenos", t.passesSuccess], ["Pases buenos por partido", decimal(t.games ? t.passesSuccess / t.games : 0)], ["Acierto en el pase", text("passAccuracy", t)]] },
        { title: "Sin el balón", rows: [["Entradas ganadas", t.tacklesSuccess], ["Entradas ganadas por partido", decimal(t.games ? t.tacklesSuccess / t.games : 0)], ["Acierto en las entradas", text("tackleAccuracy", t)], ["Tarjetas rojas", t.redCards]] },
    ] : []
})
const RESULTS = { win: "Victoria", tie: "Empate", loose: "Derrota" } as const
const best = computed(() => {
    const d = detail.value, b = d?.best
    const club = b && brandOf(d.clubs.find((c) => c.clubId === b.clubId)?.name ?? "")
    if (!b) return null
    const plural = (n: number, one: string, many: string) => (n ? `${n} ${n === 1 ? one : many}` : "")
    return {
        club, href: club ? `${club.webUrl}/partido?id=${b.matchId}` : undefined, score: b.score.join("–"), rating: decimal(b.rating), title: `${RESULTS[b.result]} contra ${b.rival}`,
        sub: [new Date(b.timestamp * 1000).toLocaleDateString("es-ES", { day: "numeric", month: "long", timeZone: "Europe/Madrid" }), b.position && POSITION_NAMES[b.position].as, plural(b.goals, "gol", "goles"), plural(b.assists, "asistencia", "asistencias")].filter(Boolean).join(" · "),
    }
})
function onKey(e: KeyboardEvent) {
    if (props.count < 2 || (e.key !== "ArrowRight" && e.key !== "ArrowLeft")) return
    e.preventDefault()
    emit("step", e.key === "ArrowRight" ? 1 : -1)
}
</script>

<template>
    <dialog ref="dialog" class="modal max-sm:modal-bottom" closedby="any" aria-labelledby="candidato" @close="emit('close')" @keydown="onKey">
        <div v-if="shown && detail" class="modal-box max-w-2xl p-0 flex flex-col overflow-hidden max-h-[92dvh]">
            <div ref="body" class="overflow-y-auto overscroll-contain flex-1 min-h-0 outline-none">
                <header class="hero">
                    <img v-if="shown.c.look.background" :src="backgroundUrl(shown.c.look.background)" alt="" class="absolute inset-0 size-full object-cover object-top" />
                    <span class="absolute right-0 sm:right-6 inset-y-0 aspect-[9/10]"><img :key="shown.c.playerId" :src="shown.c.imageUrl || PLAYER_PLACEHOLDER" alt="" decoding="async" class="photo-shadow-lg absolute inset-x-0 bottom-0 h-[92%] w-full object-cover object-top scale-[1.32] origin-top" @error="onPlayerImageError" /></span>
                    <span class="hero-shade" aria-hidden="true"></span>
                    <div class="relative max-w-[62%]">
                        <p class="text-sm font-semibold text-white/85 first-letter:uppercase">{{ month }}</p>
                        <h2 id="candidato" class="text-2xl sm:text-4xl font-black tracking-tight leading-tight wrap-anywhere">{{ shown.c.playerName }}</h2>
                        <p class="font-semibold text-white/90">{{ positionsLabel(detail) }}</p>
                    </div>
                </header>
                <div class="p-4 sm:p-6 space-y-6">
                    <dl class="grid grid-cols-3 sm:grid-cols-6 gap-2">
                        <div v-for="m in head" :key="m.key" class="flex flex-col-reverse justify-end rounded-xl bg-base-200 px-1 py-2.5 text-center">
                            <dt class="text-xs text-base-content/75 leading-tight">{{ m.label }}<span v-if="m.other" class="block font-bold mt-0.5">{{ m.other }}</span></dt><dd class="text-xl sm:text-2xl font-black tabular-nums leading-tight">{{ m.value }}</dd>
                        </div>
                    </dl>

                    <section aria-labelledby="en-clubes">
                        <h3 id="en-clubes" class="font-black text-lg mb-2">En cada club</h3>
                        <div class="overflow-x-auto rounded-xl bg-base-200">
                            <table class="w-full text-sm tabular-nums">
                                <thead class="text-xs text-base-content/75"><tr>
                                    <th scope="col" class="p-2.5 pr-0 text-left font-semibold">Club</th>
                                    <th v-for="h in clubHeads" :key="h[0]" scope="col" class="px-1.5 sm:px-3 py-2.5 text-right font-semibold" :title="h[1]">{{ h[0] }}</th>
                                </tr></thead>
                                <tbody>
                                    <tr v-for="c in detail.clubs" :key="c.clubId" class="border-t border-base-content/8 font-bold">
                                        <th scope="row" class="p-2.5 pr-0 text-left"><span class="flex items-center gap-2"><img v-if="brandOf(c.name)" :src="brandOf(c.name)!.logo" alt="" width="26" height="26" class="size-6.5 object-contain shrink-0" /><span class="max-sm:sr-only">{{ brandOf(c.name)?.name ?? c.name }}</span></span></th>
                                        <td v-for="(v, i) in [c.games, record(c), ...CLUB_KEYS.map((k) => text(k, c))]" :key="i" class="px-1.5 sm:px-3 py-2.5 text-right whitespace-nowrap">{{ v }}</td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </section>

                    <section v-if="detail.positions.length" aria-labelledby="en-puestos">
                        <h3 id="en-puestos" class="font-black text-lg mb-2">En cada puesto</h3>
                        <ul class="grid gap-2">
                            <li v-for="p in detail.positions" :key="p.position" class="rounded-xl bg-base-200 p-3">
                                <h4 class="font-black">{{ POSITION_NAMES[p.position].one }}</h4>
                                <dl class="mt-1.5 grid grid-cols-3 sm:grid-cols-6 gap-x-2 gap-y-2.5">
                                    <div v-for="m in metricsOf(p.position, true, byGame)" :key="m.key" class="flex flex-col-reverse justify-end"><dt class="text-xs text-base-content/75 leading-tight">{{ m.label }}<span v-if="other(m, p)" class="block font-bold mt-0.5">{{ other(m, p) }}</span></dt><dd class="text-lg font-black tabular-nums leading-tight">{{ monthMetricText(m, p) }}</dd></div>
                                </dl>
                            </li>
                        </ul>
                    </section>

                    <div class="grid sm:grid-cols-3 gap-5 sm:gap-4">
                        <section v-for="g in more" :key="g.title">
                            <h3 class="font-black text-lg mb-1">{{ g.title }}</h3>
                            <dl class="text-sm"><div v-for="[label, value] in g.rows" :key="label" class="flex justify-between gap-3 border-b border-base-content/8 py-1.5"><dt class="text-base-content/80">{{ label }}</dt><dd class="font-black tabular-nums whitespace-nowrap">{{ value }}</dd></div></dl>
                        </section>
                    </div>

                    <section v-if="best" aria-labelledby="mejor">
                        <h3 id="mejor" class="font-black text-lg mb-2">Su mejor partido</h3>
                        <component :is="best.href ? 'a' : 'div'" :href="best.href" class="flex items-center gap-3 rounded-xl bg-base-200 p-3" :class="best.href && 'hover:bg-base-300'">
                            <img v-if="best.club" :src="best.club.logo" :alt="best.club.name" width="36" height="36" class="size-9 object-contain shrink-0" />
                            <span class="text-2xl font-black tabular-nums whitespace-nowrap">{{ best.score }}</span>
                            <span class="min-w-0 flex-1"><span class="block font-bold leading-tight wrap-anywhere">{{ best.title }}</span><span class="block text-sm text-base-content/75">{{ best.sub }}</span></span>
                            <span class="text-center shrink-0"><span class="block text-xl font-black tabular-nums leading-none">{{ best.rating }}</span><span class="text-xs text-base-content/75">Nota</span></span>
                        </component>
                    </section>

                    <p class="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                        <template v-for="c in detail.clubs" :key="c.clubId"><a v-if="brandOf(c.name)" :href="`${brandOf(c.name)!.webUrl}/jugador?id=${encodeURIComponent(shown.c.playerId)}`" class="link font-semibold">Su ficha en {{ brandOf(c.name)!.name }}</a></template>
                    </p>
                </div>
            </div>

            <p v-if="error" role="alert" class="bg-error text-error-content px-4 py-2 text-sm font-semibold">{{ error }}</p>
            <footer class="flex items-center gap-2 border-t border-base-content/10 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                <template v-if="count > 1">
                    <button type="button" class="btn btn-square" aria-label="Candidato anterior" @click="emit('step', -1)"><svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg></button>
                </template>
                <div class="grid flex-1 min-w-0"><VoteButton :name="shown.c.playerName" :state="state" :needs="needs" :busy="busy" long @vote="emit('vote')" /></div>
                <button v-if="count > 1" type="button" class="btn btn-square" aria-label="Candidato siguiente" @click="emit('step', 1)"><svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg></button>
                <p class="sr-only" aria-live="polite">{{ shown.c.playerName }}, {{ place }} de {{ count }}</p>
            </footer>
            <form method="dialog" class="absolute top-3 right-3"><button class="btn btn-sm btn-circle border-0 bg-black/60 text-white hover:bg-black/80" aria-label="Cerrar">✕</button></form>
        </div>
        <form method="dialog" class="modal-backdrop"><button tabindex="-1">Cerrar</button></form>
    </dialog>
</template>

<style scoped>
.hero { position: relative; display: flex; align-items: end; min-height: 12rem; padding: 1rem; overflow: hidden; color: #fff; background: linear-gradient(180deg, var(--color-primary) 10%, #0b0c10 95%); }
@media (width >= 40rem) { .hero { min-height: 15rem; padding: 1.5rem; } }
.hero-shade { position: absolute; inset: 0; background: linear-gradient(90deg, rgb(0 0 0 / 0.8), rgb(0 0 0 / 0.35) 55%, transparent 80%); }
</style>
