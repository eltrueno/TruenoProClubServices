/**
 * status.casemuro.stream: la página de estado. Cada 5 min (cron) mira las webs, el login, los avisos en
 * directo, el api de cada club y si algún operador nos está bloqueando por el fútbol; lo guarda en KV, y
 * si algo cambia lo dice en Discord.
 *
 *   GET /             la página
 *   GET /status.json  lo mismo en JSON; con ?site=city|united|accounts|market, además, el aviso para esa web
 *
 * Ver docs/STATUS.md.
 */
import { checkAll, checkBlocks } from "./checks.js"
import { ispOf } from "./config.js"
import { sendAlerts } from "./discord.js"
import { LOGO, renderPage } from "./page.js"
import { advance, emptyState } from "./state.js"
import { publicStatus } from "./view.js"

const KEY = "state"
const PAGE = "https://status.casemuro.stream"
/** Lo leído de KV se guarda un poco en memoria: muchas visitas a la vez, una sola lectura */
const MEMORY_MS = 20_000
let memory = null

async function readState(env, now) {
    if (memory && now - memory.at < MEMORY_MS) return memory.state
    const state = (await env.STATE.get(KEY, "json")) ?? emptyState()
    memory = { at: now, state }
    return state
}

export async function runCheck(env, now = Date.now()) {
    // Si KV falla aquí, se lanza: mejor perder una comprobación que guardar encima un historial vacío
    const before = (await env.STATE.get(KEY, "json")) ?? emptyState()
    const seen = await checkAll(now)
    const isps = await checkBlocks()
    const next = advance(before, seen, isps, now)
    next.alerts = await sendAlerts(env.DISCORD_WEBHOOK, next.alerts, PAGE)
    await env.STATE.put(KEY, JSON.stringify(next))
    memory = { at: now, state: next }
    return next
}

const HEADERS = { "x-content-type-options": "nosniff", "referrer-policy": "strict-origin-when-cross-origin" }

export default {
    async scheduled(_event, env) {
        await runCheck(env)
    },

    async fetch(request, env) {
        const url = new URL(request.url), now = Date.now()
        if (request.method !== "GET" && request.method !== "HEAD") return new Response(null, { status: 405, headers: { allow: "GET, HEAD" } })
        switch (url.pathname) {
            case "/":
                return new Response(renderPage(await readState(env, now), now), {
                    headers: { ...HEADERS, "content-type": "text/html; charset=utf-8", "cache-control": "no-cache", "x-frame-options": "DENY" },
                })
            case "/status.json": {
                // El operador de quien pregunta, por su red: solo para contestarle a él, no se guarda
                const isp = ispOf(request.cf?.asn)
                return Response.json(publicStatus(await readState(env, now), { site: url.searchParams.get("site"), isp, now }), {
                    // Público y sin cookies: lo pueden leer las webs, y cualquiera
                    headers: { ...HEADERS, "access-control-allow-origin": "*", "cache-control": "private, max-age=60" },
                })
            }
            case "/favicon.svg":
                return new Response(LOGO, { headers: { ...HEADERS, "content-type": "image/svg+xml", "cache-control": "public, max-age=86400" } })
            default:
                return new Response("No existe", { status: 404, headers: { ...HEADERS, "content-type": "text/plain; charset=utf-8" } })
        }
    },
}
