/**
 * Ayudas comunes a los avisos: mandar un mensaje a varios canales (cada uno por su cuenta: si uno
 * falla, los demás salen) y nombrar a un jugador con mención o sin ella (ajustes del club).
 */
const settings = require("../settings")
const { mention, mentions } = require("./players")

/**
 * Manda `message` (o lo que devuelva `message()` para cada canal) a esos canales. Devuelve a
 * cuántos ha llegado.
 */
async function sendTo(client, channelIds, message, label) {
    let sent = 0
    for (const id of channelIds) {
        try {
            const channel = client.channels.cache.get(id) || await client.channels.fetch(id).catch(() => null)
            if (!channel || !channel.isTextBased()) {
                console.error(`[Announce] ${label}: no encuentro el canal ${id}`)
                continue
            }
            await channel.send(typeof message === "function" ? await message() : message)
            sent++
        } catch (e) {
            console.error(`[Announce] ${label}: error al mandar a ${id}`, e)
        }
    }
    if (!channelIds.length) console.warn(`[Announce] ${label}: no hay canales elegidos`)
    return sent
}

/** El jugador como se nombra en los avisos: mención (si tiene Discord y está activado) o su nombre en negrita */
async function who(player) {
    if (settings.get().bot.mentions) return mention(player)
    return `**${player.playerName}**`
}

async function whoMany(players) {
    if (settings.get().bot.mentions) return mentions(players)
    return players.map((p) => `**${p.playerName}**`)
}

module.exports = { sendTo, who, whoMany }
