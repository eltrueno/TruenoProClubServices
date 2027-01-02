const { AttachmentBuilder } = require("discord.js")
require("dotenv").config()
const settings = require("../settings")
const { sendTo, who, whoMany } = require("../utils/announce")

const WWW_URL = process.env.WWW_URL || "https://city.casemuro.stream"
const API_URL = (process.env.API_URL || "").replace(/\/+$/, "")
/** El api guarda el once 30 s: hasta entonces podría pintar el de antes de cerrar el mes */
const IMAGE_DELAY = 35_000

const LINES = [["Portería", "goalkeeper"], ["Defensa", "defender"], ["Medio", "midfielder"], ["Ataque", "forward"]]
const decimal = (n) => n.toFixed(1).replace(".", ",")

/** La misma imagen que sale al compartir el enlace */
async function image(totm) {
    if (!API_URL) return null
    await new Promise((r) => setTimeout(r, IMAGE_DELAY))
    const res = await fetch(`${API_URL}/og/totm/${totm.period}.jpg?v=${Date.parse(totm.closedAt)}`, { signal: AbortSignal.timeout(20_000) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return Buffer.from(await res.arrayBuffer())
}

/** `totm.new`: el once del mes del derbi, el mismo para todos los clubes. Cada bot lo anuncia en los canales del suyo */
async function handle(client, totm) {
    try {
        console.log("[Event Listener] 'totm.new' recibido", totm.period)
        if (!settings.isOn("totm") || !totm.eleven.length) return
        const month = new Date(`${totm.period}-15T12:00:00Z`).toLocaleDateString("es-ES", { month: "long", timeZone: "UTC" })
        const url = `${WWW_URL}/totm?mes=${totm.period}`
        const star = totm.eleven.find((p) => p.playerId === totm.star)
        const embed = new client.discord.EmbedBuilder()
            .setTitle(`Ya está el TOTM del derbi de ${month}`)
            .setURL(url)
            .setDescription(totm.score.map((s) => `${s.name}: **${s.wins}**`).join(" · "))
            .setAuthor({ name: "Ver más en la web", iconURL: `${WWW_URL}/logo.webp`, url })
            .setColor(13110541)
        if (star) embed.addFields({ name: "Estrella del derbi", value: `${await who(star)} con una media de **${decimal(star.stats.rating)}**` })
        for (const [name, position] of LINES) {
            const line = totm.eleven.filter((p) => p.position === position)
            if (line.length) embed.addFields({ name, value: (await whoMany(line)).join(", "), inline: true })
        }
        let files = []
        try {
            const img = await image(totm)
            if (img) {
                files = [new AttachmentBuilder(img, { name: `totm_${totm.period}.jpg` })]
                embed.setImage(`attachment://totm_${totm.period}.jpg`)
            }
        } catch (e) {
            console.warn("[Event Listener] 'totm.new': sin imagen", e && e.message)
        }
        const n = await sendTo(client, settings.channelsFor("totm"), { embeds: [embed], files }, "totm")
        console.info(`[Event Listener] 'totm.new': anunciado en ${n} canal(es)`)
    } catch (e) {
        console.error("[Event Listener] 'totm.new' hook: ", e)
    }
}

module.exports = { handle }
