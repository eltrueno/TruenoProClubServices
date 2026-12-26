<script setup lang="ts">
/**
 * Récords de equipo de la portada, sobre la banda de color del club: mayor goleada, mejor racha de
 * victorias, partidos sin encajar, mejor partido, el de más goles y quien no se pierde una. Todos llevan
 * a algún sitio: a su partido, a la ficha del jugador o a la lista de partidos ya filtrada (la racha, con sus fechas y solo victorias). Debajo, curiosidades.
 * Las tarjetas tienen un reflejo suave que sigue al ratón y se inclinan un poco (solo con ratón y sin
 * prefers-reduced-motion). Se oculta si todavía hay pocos partidos (los récords no significarían nada).
 */
import { computed, onBeforeMount } from "vue"
import { useMatches } from "@/composables/useMatches"
import { usePlayerStats } from "@/composables/usePlayerStats"
import { routes } from "@/lib/query"
import AnimatedNumber from "@/components/ui/AnimatedNumber.vue"

/** Partidos mínimos del club para que los récords signifiquen algo */
const MIN_CLUB_MATCHES = 10

const { matches: allMatches, loading, load } = useMatches()
const { stats, load: loadStats } = usePlayerStats()
onBeforeMount(() => {
    load()
    loadStats()
})

// Los nulos no cuentan para récords. Del más antiguo al más reciente (para las rachas)
const matches = computed(() => allMatches.value.filter((m) => m.counts).sort((a, b) => a.timestamp - b.timestamp))
const enoughData = computed(() => matches.value.length >= MIN_CLUB_MATCHES)
type Match = (typeof matches.value)[number]

const fmtMonth = (ts: number) => new Date(ts * 1000).toLocaleDateString("es-ES", { month: "short", year: "numeric" })
/** Formato de las fechas de los filtros de /partidos: d/m/aaaa */
const fmtDay = (ts: number) => {
    const d = new Date(ts * 1000)
    return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`
}
const score = (m: Match) => `${m.ourClub.matchStats.goals} : ${m.opponentClub.matchStats.goals}`

interface TeamRecord {
    label: string
    value: number | string
    decimals?: number
    sub: string
    href: string
    cta: string
}

const records = computed<TeamRecord[]>(() => {
    const list = matches.value
    const out: TeamRecord[] = []

    // Mayor goleada
    let win: Match | null = null
    for (const m of list) {
        const diff = m.ourClub.matchStats.goals - m.opponentClub.matchStats.goals
        if (diff > 0 && (!win || diff > win.ourClub.matchStats.goals - win.opponentClub.matchStats.goals)) win = m
    }
    if (win) out.push({ label: "Mayor goleada", value: score(win), sub: `vs ${win.opponentClub.name} · ${fmtMonth(win.timestamp)}`, href: routes.match(win.matchId), cta: "Ver el partido" })

    // Mejor racha de victorias: la más larga; lleva a esos partidos
    let best = { n: 0, from: 0, to: 0 }
    let run = { n: 0, from: 0 }
    for (const m of list) {
        if (m.result === "win") {
            run = run.n ? { n: run.n + 1, from: run.from } : { n: 1, from: m.timestamp }
            if (run.n > best.n) best = { n: run.n, from: run.from, to: m.timestamp }
        } else run = { n: 0, from: 0 }
    }
    if (best.n > 1) {
        out.push({
            label: "Mejor racha",
            value: best.n,
            sub: `victorias seguidas · ${fmtMonth(best.from)}`,
            href: `/partidos?resultado=v&desde=${encodeURIComponent(fmtDay(best.from))}&hasta=${encodeURIComponent(fmtDay(best.to))}&orden=oldest`,
            cta: "Ver la racha",
        })
    }

    // Sin encajar: cuántos, y lleva al último
    const clean = list.filter((m) => m.opponentClub.matchStats.goals === 0)
    const lastClean = clean.at(-1)
    if (lastClean) out.push({ label: "Porterías a cero", value: clean.length, sub: `de ${list.length} · la última vs ${lastClean.opponentClub.name}`, href: routes.match(lastClean.matchId), cta: "Ver la última" })

    // Mejor partido: la media más alta del equipo
    let top: { avg: number; m: Match } | null = null
    for (const m of list) {
        const played = m.ourClub.players.filter((p) => p.played)
        if (!played.length) continue
        const avg = played.reduce((a, p) => a + p.rating, 0) / played.length
        if (!top || avg > top.avg) top = { avg, m }
    }
    if (top) out.push({ label: "Mejor partido", value: top.avg, decimals: 1, sub: `media del equipo · vs ${top.m.opponentClub.name}`, href: routes.match(top.m.matchId), cta: "Ver el partido" })

    // Partido con más goles, entre los dos equipos
    let wild: { total: number; m: Match } | null = null
    for (const m of list) {
        const total = m.ourClub.matchStats.goals + m.opponentClub.matchStats.goals
        if (!wild || total > wild.total) wild = { total, m }
    }
    if (wild) out.push({ label: "Más goles en un partido", value: wild.total, sub: `${score(wild.m).replace(" : ", "–")} vs ${wild.m.opponentClub.name}`, href: routes.match(wild.m.matchId), cta: "Ver el partido" })

    // Quien no se pierde una: más partidos jugados (su nombre, el del último)
    const games = new Map<string, { n: number; name: string }>()
    for (const m of list) {
        for (const p of m.ourClub.players) {
            if (!p.played || !p.playerId) continue
            games.set(p.playerId, { n: (games.get(p.playerId)?.n ?? 0) + 1, name: p.playerName })
        }
    }
    const regular = [...games.entries()].sort((a, b) => b[1].n - a[1].n)[0]
    if (regular) out.push({ label: "No se pierde una", value: regular[1].n, sub: `partidos de ${regular[1].name} (${Math.round((regular[1].n / list.length) * 100)} %)`, href: routes.player(regular[0]), cta: "Ver su ficha" })

    return out
})

const DAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"]
const curiosities = computed(() => {
    const list = matches.value
    if (!list.length) return []
    const goals = list.reduce((a, m) => a + m.ourClub.matchStats.goals, 0)
    const rivals = new Map<string, number>()
    const days = new Array(7).fill(0)
    for (const m of list) {
        rivals.set(m.opponentClub.name, (rivals.get(m.opponentClub.name) ?? 0) + 1)
        days[new Date(m.timestamp * 1000).getDay()]++
    }
    const topRival = [...rivals.entries()].sort((a, b) => b[1] - a[1])[0]
    const players = new Set([...stats.value.official, ...stats.value.friendly].map((s) => s.playerId).filter(Boolean)).size
    return [
        `${(goals / list.length).toFixed(1).replace(".", ",")} goles por partido`,
        players ? `${players} jugadores distintos` : "",
        topRival ? `Rival más repetido: ${topRival[0]} (${topRival[1]})` : "",
        `Día favorito: ${DAYS[days.indexOf(Math.max(...days))]}`,
    ].filter(Boolean)
})

// ── Reflejo e inclinación con el ratón ──
const reduced = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches
function onMove(e: PointerEvent) {
    if (e.pointerType !== "mouse") return
    const el = e.currentTarget as HTMLElement
    const r = el.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width
    const y = (e.clientY - r.top) / r.height
    el.style.setProperty("--px", `${x * 100}%`)
    el.style.setProperty("--py", `${y * 100}%`)
    if (!reduced) {
        el.style.setProperty("--ry", `${(x - 0.5) * 8}deg`)
        el.style.setProperty("--rx", `${(0.5 - y) * 8}deg`)
    }
}
function onLeave(e: PointerEvent) {
    const el = e.currentTarget as HTMLElement
    el.style.setProperty("--rx", "0deg")
    el.style.setProperty("--ry", "0deg")
}
</script>

<template>
    <div v-if="loading || enoughData" class="flex flex-col gap-8">
        <div class="grid grid-cols-2 lg:grid-cols-3 gap-3 lg:gap-4 reveal-stagger">
            <template v-if="loading">
                <div v-for="i in 6" :key="i" class="rounded-3xl bg-black/20 h-44"></div>
            </template>
            <a v-for="r in loading ? [] : records" :key="r.label" :href="r.href" @pointermove="onMove" @pointerleave="onLeave"
                class="record glass-on-color group relative overflow-hidden rounded-3xl p-4 sm:p-5 lg:p-6 min-h-44 flex flex-col text-white
                    focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
                <span class="text-[11px] uppercase tracking-widest font-black text-white/70">{{ r.label }}</span>
                <AnimatedNumber class="mt-2 block text-4xl lg:text-5xl font-black tracking-tighter tabular-nums" :value="r.value" :decimals="r.decimals ?? 0" />
                <span class="mt-1 text-xs text-white/75 line-clamp-2">{{ r.sub }}</span>
                <span class="mt-auto pt-4 flex items-center gap-1 text-[0.6875rem] uppercase font-black tracking-widest text-white/75 group-hover:text-white transition-colors">
                    {{ r.cta }}
                    <svg class="size-3.5 transition-transform group-hover:translate-x-0.5" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M5 12h14m-5-5 5 5-5 5" /></svg>
                </span>
            </a>
        </div>

        <ul v-if="!loading && curiosities.length" class="flex flex-wrap gap-2 justify-center reveal-stagger">
            <li v-for="c in curiosities" :key="c" class="rounded-full bg-black/20 ring-1 ring-white/20 px-4 py-1.5 text-sm font-semibold text-white">{{ c }}</li>
        </ul>
    </div>
    <p v-else class="text-center text-white/80">Con unos cuantos partidos más saldrán aquí los récords del club.</p>
</template>

<style scoped>
/* Tarjeta de vidrio oscuro sobre la banda, con un reflejo muy suave que sigue al ratón */
/* El cristal oscuro lo pone .glass-on-color (global.css); aquí, la inclinación y el brillo */
.record {
    transform: perspective(800px) rotateX(var(--rx, 0deg)) rotateY(var(--ry, 0deg));
    transition: transform 0.4s cubic-bezier(0.22, 1, 0.36, 1), background-color 0.3s, box-shadow 0.3s;
}
/* En táctil no hay ratón que seguir: sin 3D, una capa menos por tarjeta */
@media (hover: none), (pointer: coarse) {
    .record { transform: none; }
}
.record:hover {
    background-color: rgb(0 0 0 / 0.3);
    box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.35), 0 24px 50px -20px rgb(0 0 0 / 0.7);
}
/* Reflejo: una franja tenue de color que se desplaza con el ratón, y un punto de luz */
.record::before,
.record::after {
    content: "";
    position: absolute;
    inset: 0;
    pointer-events: none;
    opacity: 0;
    transition: opacity 0.35s;
}
.record::before {
    background: linear-gradient(115deg, transparent 30%, rgb(255 214 240 / 0.9) 44%, rgb(214 228 255 / 0.9) 52%, rgb(214 255 240 / 0.9) 60%, transparent 72%) var(--px, 50%) var(--py, 50%) / 260% 260%;
    mix-blend-mode: soft-light;
}
.record::after {
    background: radial-gradient(circle at var(--px, 50%) var(--py, 50%), rgb(255 255 255 / 0.12), transparent 55%);
}
@media (hover: hover) and (pointer: fine) {
    .record:hover::before { opacity: 0.35; }
    .record:hover::after { opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
    .record { transition: background-color 0.3s, box-shadow 0.3s; }
}
</style>
