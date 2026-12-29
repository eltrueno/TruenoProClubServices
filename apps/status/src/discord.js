import { ISPS, byId, textOf } from "./config.js"
import { duration } from "./state.js"

const COLORS = { up: 0x16a34a, unblocked: 0x16a34a, degraded: 0xf59e0b, blocked: 0xf59e0b, down: 0xdc2626 }
export const names = (isps) => new Intl.ListFormat("es").format(isps.map((i) => ISPS[i]?.name ?? i))

function embed(a, url) {
    const at = (ms) => `<t:${Math.floor(ms / 1000)}:t>`
    switch (a.type) {
        case "up": {
            const c = byId[a.id]
            return { title: `Ya funciona: ${c?.label ?? a.id}`, description: `${textOf(a.id, a.was)}. Ha durado ${duration(a.end - a.start)} (de ${at(a.start)} a ${at(a.end)}).`, color: COLORS.up, url }
        }
        case "blocked":
            return { title: `Bloqueados por el fútbol: ${names(a.isps)}`, description: `Desde ${at(a.start)}, según hayahora.futbol. Las webs funcionan; quien use ${a.isps.length > 1 ? "esos operadores" : "ese operador"} puede no poder entrar.`, color: COLORS.blocked, url }
        case "unblocked":
            return { title: `Fin del bloqueo: ${names(a.isps)}`, description: a.left?.length ? `Sigue en ${names(a.left)}.` : "Ya no nos bloquea ningún operador.", color: COLORS.unblocked, url }
        default:
            return { title: textOf(a.id, a.type), description: `Desde ${at(a.start)}.`, color: COLORS[a.type], url }
    }
}

/** El mensaje: todo lo de una comprobación va junto */
export const discordMessage = (alerts, url) => ({ username: "Estado de Casemuro", allowed_mentions: { parse: [] }, embeds: alerts.slice(0, 10).map((a) => embed(a, url)) })

/** Devuelve lo que no se ha podido mandar, para la próxima vez */
export async function sendAlerts(webhook, alerts, url) {
    if (!alerts.length) return []
    if (!webhook) {
        console.warn("[Status] sin DISCORD_WEBHOOK, no se avisa de:", JSON.stringify(alerts))
        return []
    }
    try {
        const res = await fetch(webhook, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(discordMessage(alerts, url)), signal: AbortSignal.timeout(10_000) })
        if (res.ok) return alerts.slice(10)
        console.warn("[Status] Discord respondió", res.status)
        // Un 4xx (salvo el de ir muy rápido) no se arregla repitiendo
        return res.status === 429 || res.status >= 500 ? alerts : []
    } catch (err) {
        console.warn("[Status] Discord:", err instanceof Error ? err.message : err)
        return alerts
    }
}
