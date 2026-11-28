const { AttachmentBuilder } = require("discord.js")
const { render } = require("@trueno-proclub-services/imagerenderer-client")
require('dotenv').config();
const WWW_URL = process.env.WWW_URL || "https://city.casemuro.stream"
const settings = require("../settings")
const { sendTo, who } = require("../utils/announce")

/**
 * `totw.new`: el mejor XI y el peor de la semana, cada uno con su interruptor y sus canales (ajustes
 * del club; sin canales elegidos, los de config.js).
 */

const KINDS = {
    best: {
        setting: "totwBest",
        players: (t) => [...t.bestPlayers].sort((a, b) => b.avgRating - a.avgRating),
        title: (t) => "¡Ya tenemos el mejor XI de la semana! (Semana " + t.weekNumber + ")",
        field: "El mejor jugador de la semana es: ",
    },
    worst: {
        setting: "totwWorst",
        players: (t) => [...t.worstPlayers].sort((a, b) => a.avgRating - b.avgRating),
        title: (t) => "¡Aquí llegan los más cojos de la semana! (Semana " + t.weekNumber + ")",
        field: "El peor jugador de la semana es: ",
    },
}

async function announce(client, totw, type) {
    const k = KINDS[type]
    if (!settings.isOn(k.setting)) return
    const players = k.players(totw)
    if (!players.length) return
    const top = players[0]
    const filename = `totw_${totw.weekIso}_${type}.jpeg`
    const embed = new client.discord.EmbedBuilder()
        .setTitle(k.title(totw))
        .addFields({ name: k.field, value: (await who(top)) + " con una valoración de ***" + top.avgRating.toFixed(2) + "***", inline: false })
        .setAuthor({ name: 'Ver más en la web', iconURL: WWW_URL + '/logo.webp', url: WWW_URL + '/totw?semana=' + totw.weekIso + '&tipo=' + type })
        .setColor(13110541)
    let files = []
    try {
        const img = await render({ type: 'totw', data: { week: totw.weekIso, type } })
        files = [new AttachmentBuilder(img, { name: filename })]
        embed.setImage('attachment://' + filename)
    } catch (e) {
        console.warn(`[Event Listener] 'totw.new' (${type}): sin imagen`, e && e.message)
    }
    const n = await sendTo(client, settings.channelsFor(k.setting), { embeds: [embed], files }, `totw ${type}`)
    console.info(`[Event Listener] 'totw.new' (${type}): anunciado en ${n} canal(es)`)
}

async function handle(client, totw) {
    try {
        console.log("[Event Listener] 'totw.new' recibido", totw.weekIso)
        await announce(client, totw, "best")
        await announce(client, totw, "worst")
    } catch (e) {
        console.error("[Event Listener] 'totw.new' hook: ", e)
    }
}

module.exports = { handle }
