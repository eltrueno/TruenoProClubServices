require('dotenv').config();
const WWW_URL = process.env.WWW_URL || "https://city.casemuro.stream"
const settings = require("../settings")
const { sendTo, who } = require("../utils/announce")

/**
 * Logros de jugador recién conseguidos (`player.achievement.unlock.onetime` y `.milestone`, con el
 * desbloqueo y la definición del logro). Según los ajustes del club: los de una vez, los hitos o
 * los dos, y de una rareza para arriba. Los ocultos no se destripan: se dice que es uno oculto.
 */

const RARITIES = ["common", "rare", "epic", "legendary"]
const RARITY = {
    common: { label: "común", color: 9807270 },
    rare: { label: "raro", color: 3901635 },
    epic: { label: "épico", color: 9133302 },
    legendary: { label: "legendario", color: 16096779 },
}

/** kind: "unique" (de una vez) o "milestone" (hito) */
async function handle(client, a, kind) {
    try {
        const s = settings.get().bot
        if (!settings.isOn("achievements")) return
        if (kind === "unique" && !s.achievements.unique) return
        if (kind === "milestone" && !s.achievements.milestones) return
        if (RARITIES.indexOf(a.rarity) < RARITIES.indexOf(s.achievements.minRarity)) return

        const r = RARITY[a.rarity] || RARITY.common
        const player = await who({ playerId: a.playerId, playerName: a.playerName })
        const name = a.hidden ? "un logro oculto" : `«${a.name}»`
        const lines = [`${player} ha conseguido ${name}${kind === "milestone" && a.reached ? ` (**${a.reached}**)` : ""}`]
        if (!a.hidden && a.description) lines.push(`*${a.description}*`)
        lines.push(`\n+${a.points} CasePuntos`)

        const embed = new client.discord.EmbedBuilder()
            .setTitle(`🎖️ Logro ${r.label}`)
            .setDescription(lines.join("\n"))
            .setAuthor({ name: 'Ver sus logros', iconURL: WWW_URL + '/logo.webp', url: WWW_URL + '/jugador?id=' + a.playerId + '&tab=achievements' })
            .setColor(r.color)
        const n = await sendTo(client, settings.channelsFor("achievements"), { embeds: [embed] }, "logro")
        console.info(`[Event Listener] logro ${a.achievementId} de ${a.playerName}: anunciado en ${n} canal(es)`)
    } catch (e) {
        console.error("[Event Listener] logro: ", e)
    }
}

module.exports = { handle }
