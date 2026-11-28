const { AttachmentBuilder } = require("discord.js")
const { render } = require("@trueno-proclub-services/imagerenderer-client")
require('dotenv').config();
const WWW_URL = process.env.WWW_URL || "https://city.casemuro.stream"
const settings = require("../settings")
const { sendTo, who, whoMany } = require("../utils/announce")

/**
 * `match.new` (IMatchAnnouncement del worker): el partido y, aparte, sus momentos (debuts, partido
 * 100, primer gol, hat-tricks, rachas). Cada cosa con su interruptor y sus canales (ajustes del
 * club); los partidos, además, según el alcance: todos, solo oficiales o solo derbis.
 */

const TYPE_LABEL = { league: "Liga", playoff: "Playoff", friendly: "Amistoso" }
const RESULT = {
    win: { title: "¡Victoria!", color: 5763719 },
    tie: { title: "Empate", color: 9807270 },
    loose: { title: "Derrota", color: 15548997 },
}

function inScope(m) {
    const scope = settings.get().bot.matches.scope
    if (scope === "derby") return !!m.isDerby
    if (scope === "official") return m.matchType !== "friendly"
    return true
}

/** "Fulano ×2, Mengano" con los que hicieron algo */
async function listBy(players, field, mark) {
    const list = players.filter((p) => p[field] > 0).sort((a, b) => b[field] - a[field])
    if (!list.length) return null
    const names = await whoMany(list)
    return list.map((p, i) => names[i] + (mark && p[field] > 1 ? ` ×${p[field]}` : "")).join(", ")
}

async function matchMessage(client, m) {
    const r = RESULT[m.result] || RESULT.tie
    const pens = m.winnerByPen && m.us.penalties != null ? ` (pen. ${m.us.penalties}–${m.them.penalties})` : ""
    const lines = [
        `**${m.us.name} ${m.us.goals} – ${m.them.goals} ${m.them.name}**${pens}`,
        `${TYPE_LABEL[m.matchType] || m.matchType}${m.isDerby ? " · Derbi" : ""}${m.winnerByDnf ? " · el rival abandonó" : ""}`,
    ]
    const goals = await listBy(m.players, "goals", true)
    const assists = await listBy(m.players, "assists", true)
    const mvp = m.players.find((p) => p.manOfTheMatch)
    if (goals) lines.push(`\n⚽ ${goals}`)
    if (assists) lines.push(`👟 ${assists}`)
    if (mvp) lines.push(`⭐ MVP: ${await who(mvp)}`)

    const embed = new client.discord.EmbedBuilder()
        .setTitle((m.isDerby ? "⚔️ Derbi · " : "") + r.title)
        .setDescription(lines.join("\n"))
        .setAuthor({ name: 'Ver el partido en la web', iconURL: WWW_URL + '/logo.webp', url: WWW_URL + '/partido?id=' + m.matchId })
        .setColor(r.color)
        .setTimestamp(new Date(m.timestamp * 1000))

    // La imagen del resumen, si el renderizador contesta (si no, el aviso sale igual)
    try {
        const img = await render({ type: 'match-summary', data: { matchId: m.matchId } })
        const name = `match_${m.matchId}.jpeg`
        embed.setImage(`attachment://${name}`)
        return { embeds: [embed], files: [new AttachmentBuilder(img, { name })] }
    } catch (e) {
        console.warn("[Event Listener] 'match.new': sin imagen del resumen", e && e.message)
        return { embeds: [embed] }
    }
}

const HAT = (n) => (n >= 5 ? "Manita" : n === 4 ? "Póker" : "Hat-trick")

async function momentLine(mo) {
    const p = mo.playerId ? await who({ playerId: mo.playerId, playerName: mo.playerName }) : ""
    switch (mo.kind) {
        case "debut": return `🎉 Debut de ${p} con el club`
        case "games": return `🏅 ${p} cumple **${mo.value}** partidos con el club`
        case "firstGoal": return `⚽ Primer gol de ${p} con el club`
        case "hatTrick": return `🎩 ${HAT(mo.value)} de ${p}`
        case "winStreak": return `🔥 **${mo.value}** victorias seguidas`
        case "loseStreak": return `🥶 **${mo.value}** derrotas seguidas`
        case "unbeaten": return `🛡️ **${mo.value}** partidos sin perder`
        default: return null
    }
}

async function momentsMessage(client, m) {
    const lines = (await Promise.all(m.moments.map(momentLine))).filter(Boolean)
    if (!lines.length) return null
    return {
        embeds: [new client.discord.EmbedBuilder()
            .setTitle("Momentos del partido")
            .setDescription(lines.join("\n"))
            .setFooter({ text: `${m.us.name} ${m.us.goals} – ${m.them.goals} ${m.them.name}` })
            .setURL(WWW_URL + '/partido?id=' + m.matchId)
            .setColor(16766720)],
    }
}

async function handle(client, m) {
    try {
        console.log(`[Event Listener] 'match.new' ${m.matchId} recibido`)
        if (settings.isOn("matches") && inScope(m)) {
            const msg = await matchMessage(client, m)
            const n = await sendTo(client, settings.channelsFor("matches"), msg, "match.new")
            console.info(`[Event Listener] 'match.new': anunciado en ${n} canal(es)`)
        }
        if (settings.isOn("moments") && m.moments && m.moments.length) {
            const msg = await momentsMessage(client, m)
            if (msg) await sendTo(client, settings.channelsFor("moments"), msg, "momentos")
        }
    } catch (e) {
        console.error("[Event Listener] 'match.new' hook: ", e)
    }
}

module.exports = { handle }
