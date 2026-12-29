import { CHECK_EVERY_MIN, COMPONENTS, HISTORY_DAYS } from "./config.js"

/**
 * El historial (un solo JSON en KV) y cómo avanza con cada comprobación. Todo puro: recibe lo de antes y lo
 * que se ha visto, y devuelve lo nuevo y los avisos para Discord.
 *
 *   components[id] = { state, since, pending: { state, since, count } | null }
 *   days[AAAA-MM-DD][id] = [comprobaciones, a medias, caído]
 *   incidents = [{ id, state, start, end }]   (end null: sigue)
 *   blocks[isp] = { since, misses }           blockLog = [{ isp, start, end }]
 */
export const emptyState = () => ({ v: 1, updatedAt: null, components: {}, days: {}, incidents: [], blocks: {}, blocksAt: null, blockLog: [], alerts: [] })

const MAX_INCIDENTS = 60
const MAX_BLOCKS = 200
/** Un operador deja de salir en la lista a ratos: se da por acabado a los 15 min */
const BLOCK_END_MISSES = 3
/** Sin poder leer las listas más de esto, ya no se sabe si seguimos bloqueados */
const BLOCKS_STALE_MS = 2 * 60 * 60_000

const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" })
export const dayKey = (ms) => dayFormat.format(ms)

function advanceComponent(next, c, seen, now, alerts) {
    // No se sabe: se queda como estaba (y si nunca se ha podido mirar, sin datos)
    if (!seen) return
    const cur = next.components[c.id] ?? { state: "up", since: now, pending: null }
    const day = (next.days[dayKey(now)] ??= {})
    const count = (day[c.id] ??= [0, 0, 0])
    const add = (state, n) => { if (state === "degraded") count[1] += n; if (state === "down") count[2] += n }
    count[0]++

    if (seen.state === cur.state) {
        add(cur.state, 1)
        next.components[c.id] = { ...cur, pending: null }
        return
    }
    // Volver a ir bien se cree a la primera; que falle, cuando se repite
    const bad = seen.state !== "up"
    const pending = bad && cur.pending ? { ...cur.pending, state: seen.state, count: cur.pending.count + 1 } : { state: seen.state, since: now, count: 1 }
    if (bad && cur.state === "up" && pending.count < c.confirm) {
        next.components[c.id] = { ...cur, pending }
        return
    }

    const open = next.incidents.find((i) => i.id === c.id && !i.end)
    if (!bad) {
        if (open) open.end = now
        alerts.push({ type: "up", id: c.id, was: open?.state ?? cur.state, start: cur.since, end: now })
        next.components[c.id] = { state: "up", since: now, pending: null }
        return
    }
    if (cur.state === "up") {
        add(seen.state, pending.count)
        next.incidents.unshift({ id: c.id, state: seen.state, start: pending.since, end: null })
        alerts.push({ type: seen.state, id: c.id, start: pending.since })
        next.components[c.id] = { state: seen.state, since: pending.since, pending: null }
        return
    }
    // De ir a medias a caerse (o al revés): es la misma incidencia, y solo se avisa si va a peor
    add(seen.state, 1)
    if (seen.state === "down") {
        if (open) open.state = "down"
        alerts.push({ type: "down", id: c.id, start: cur.since })
    }
    next.components[c.id] = { ...cur, state: seen.state, pending: null }
}

function advanceBlocks(next, isps, now, alerts) {
    if (!isps) {
        // No se sabe: se queda como estaba un rato, y luego se olvida sin decir que ha acabado
        if (next.blocksAt && now - next.blocksAt > BLOCKS_STALE_MS) {
            for (const isp of Object.keys(next.blocks)) closeBlock(next, isp, next.blocksAt)
        }
        return
    }
    next.blocksAt = now
    const started = [], ended = []
    for (const isp of isps) {
        if (!next.blocks[isp]) {
            started.push(isp)
            next.blockLog.unshift({ isp, start: now, end: null })
        }
        next.blocks[isp] = { since: next.blocks[isp]?.since ?? now, misses: 0 }
    }
    for (const [isp, b] of Object.entries(next.blocks)) {
        if (isps.includes(isp) || ++b.misses < BLOCK_END_MISSES) continue
        ended.push(isp)
        closeBlock(next, isp, now)
    }
    if (started.length) alerts.push({ type: "blocked", isps: started, start: now })
    if (ended.length) alerts.push({ type: "unblocked", isps: ended, end: now, left: Object.keys(next.blocks) })
}
function closeBlock(next, isp, end) {
    delete next.blocks[isp]
    const open = next.blockLog.find((b) => b.isp === isp && !b.end)
    if (open) open.end = end
}

/** Una comprobación más. `seen`: lo de checkAll; `isps`: lo de checkBlocks */
export function advance(state, seen, isps, now) {
    const next = structuredClone(state)
    const alerts = []
    for (const c of COMPONENTS) advanceComponent(next, c, seen[c.id], now, alerts)
    advanceBlocks(next, isps, now, alerts)

    const oldest = dayKey(now - (HISTORY_DAYS - 1) * 86_400_000)
    for (const d of Object.keys(next.days)) if (d < oldest) delete next.days[d]
    next.incidents = next.incidents.slice(0, MAX_INCIDENTS)
    next.blockLog = next.blockLog.slice(0, MAX_BLOCKS)
    // Lo que no se pudo mandar a Discord la otra vez va delante
    next.alerts = [...next.alerts, ...alerts].slice(-20)
    next.updatedAt = now
    return next
}

/** «12 min», «2 h 5 min», «3 días» */
export function duration(ms) {
    const min = Math.max(1, Math.round(ms / 60_000))
    if (min < 60) return `${min} min`
    const h = Math.floor(min / 60)
    if (h < 48) return min % 60 ? `${h} h ${min % 60} min` : `${h} h`
    return `${Math.round(h / 24)} días`
}

/** Los días de la gráfica, del más viejo a hoy: qué pasó y cuántos minutos */
export function history(state, id, now) {
    const out = []
    for (let i = HISTORY_DAYS - 1; i >= 0; i--) {
        const day = dayKey(now - i * 86_400_000)
        const [checks = 0, degraded = 0, down = 0] = state.days[day]?.[id] ?? []
        out.push({ day, checks, degraded, down, state: !checks ? "none" : down ? "down" : degraded ? "degraded" : "up", minutes: (down || degraded) * CHECK_EVERY_MIN })
    }
    return out
}
/** Tiempo sin caerse (ir a medias no cuenta como caído). null sin datos */
export function uptime(days) {
    const checks = days.reduce((n, d) => n + d.checks, 0)
    return checks ? 100 * (1 - days.reduce((n, d) => n + d.down, 0) / checks) : null
}
