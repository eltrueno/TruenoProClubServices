import { COMPONENTS, ISPS } from "./config.js"

const TIMEOUT_MS = 10_000
const get = (url, init = {}) => fetch(url, { ...init, redirect: "follow", signal: AbortSignal.timeout(TIMEOUT_MS), headers: { "user-agent": "casemuro-status", ...init.headers } })

/** Una respuesta que no se lee deja su conexión ocupada */
const drop = (res) => res.body?.cancel().catch(() => undefined)

const UP = { state: "up" }, DOWN = { state: "down" }, SLOW = { state: "degraded" }

/** Lo último que se pidió a EA: si hace mucho, no se está pidiendo; si contesta mal, es cosa de EA */
export function syncState(sync, now) {
    if (!sync) return null
    const max = Math.max(3 * (sync.intervalSec ?? 300), 20 * 60) * 1000
    if (now - Date.parse(sync.at) > max) return DOWN
    return sync.ok ? UP : SLOW
}

async function json(res) {
    try { return await res.json() } catch { return null }
}

/** El /health de un club da dos cosas: el api y los partidos */
async function clubHealth(url, now) {
    try {
        const res = await get(url)
        // El api de antes de tener /health: contesta, y no se sabe más
        if (res.status === 404) {
            await drop(res)
            return { api: UP, sync: null }
        }
        // Con un error también se lee: así se suelta la conexión
        const h = (await json(res))?.response
        if (!res.ok || !h?.db) return { api: DOWN, sync: null }
        return { api: UP, sync: syncState(h.sync, now) }
    } catch {
        // Con el api caído no se sabe nada de los partidos: se queda como estaba
        return { api: DOWN, sync: null }
    }
}

async function simple(c) {
    try {
        const res = await get(c.url)
        if (c.check === "live") {
            const clubs = (await json(res))?.response?.clubs
            if (!res.ok || !clubs) return DOWN
            return Object.values(clubs).every(Boolean) ? UP : SLOW
        }
        await drop(res)
        return res.ok ? UP : DOWN
    } catch {
        return DOWN
    }
}

/**
 * Mira todo → { id: { state } | null } (null: no se sabe, no cuenta).
 *
 * En dos tandas, y los bloqueos después (runCheck): un Worker solo puede tener 6 conexiones a la vez, y a lo
 * que espera turno le corre el tiempo máximo. Con algo lento, saldría caído lo que solo estaba en la cola.
 */
export async function checkAll(now) {
    const urls = [...new Set(COMPONENTS.filter((c) => c.check === "api" || c.check === "sync").map((c) => c.url))]
    const run = (list) => Promise.all(list.map(async (c) => [c.id, await simple(c)]))
    const [clubs, services] = await Promise.all([
        Promise.all(urls.map(async (url) => [url, await clubHealth(url, now)])).then(Object.fromEntries),
        run(COMPONENTS.filter((c) => c.check === "ok" || c.check === "live")),
    ])
    const pages = await run(COMPONENTS.filter((c) => c.check === "page"))
    const out = Object.fromEntries([...services, ...pages])
    for (const c of COMPONENTS) if (c.check === "api" || c.check === "sync") out[c.id] = clubs[c.url][c.check]
    return out
}

const LISTS = "https://hayahora.futbol/estado"
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/

/** Una lista de IPs, una por línea. Si no lo parece (un error, otra cosa), no vale */
async function ipList(name) {
    const res = await get(`${LISTS}/blocked-${name}.txt`)
    if (!res.ok) {
        await drop(res)
        throw new Error(`lista ${name}: ${res.status}`)
    }
    const lines = (await res.text()).split("\n").map((l) => l.trim()).filter(Boolean)
    if (!lines.every((l) => IPV4.test(l))) throw new Error(`lista ${name}: formato raro`)
    return new Set(lines)
}

/** Las IPs de las webs: todo el dominio va por las mismas dos de Cloudflare */
async function ourIps() {
    const res = await get("https://cloudflare-dns.com/dns-query?name=city.casemuro.stream&type=A", { headers: { accept: "application/dns-json" } })
    const ips = ((await res.json()).Answer ?? []).filter((a) => a.type === 1).map((a) => a.data)
    if (!ips.length) throw new Error("sin IPs")
    return ips
}

/**
 * Qué operadores nos están bloqueando ahora, según las mediciones de hayahora.futbol (no es una lista
 * oficial). null si no se ha podido saber. Las de cada operador solo se piden si salimos en la general.
 */
export async function checkBlocks() {
    try {
        const [ips, any] = await Promise.all([ourIps(), ipList("any")])
        const hit = (list) => ips.some((ip) => list.has(ip))
        if (!hit(any)) return []
        const keys = Object.keys(ISPS)
        const lists = await Promise.all(keys.map(ipList))
        return keys.filter((_, i) => hit(lists[i]))
    } catch (err) {
        console.warn("[Status] bloqueos:", err instanceof Error ? err.message : err)
        return null
    }
}
