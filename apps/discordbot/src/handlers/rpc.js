/**
 * RPC del bot con el api (packages/mq, sobre el RabbitMQ del club):
 * - el bot contesta en `bot.rpc`: quién es, en qué servidores está y sus canales de texto (para
 *   elegirlos en el panel) y mensajes de prueba a un canal;
 * - el bot pregunta al api (`api.rpc`) por los ajustes del club al arrancar, y reintenta cada 30 s
 *   hasta tenerlos (luego llegan solos con `settings.changed`, ver rabbitmqHandler).
 *
 * packages/mq es ESM: se carga con require(esm) (Node 22+).
 */
const { ChannelType, PermissionFlagsBits } = require("discord.js")
const { MqConnection, RpcServer, RpcClient, RpcError } = require("@trueno-proclub-services/mq")
const settings = require("../settings")
require("dotenv").config()

const TEXT_TYPES = [ChannelType.GuildText, ChannelType.GuildAnnouncement]
const SEND_PERMS = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks, PermissionFlagsBits.AttachFiles]

/** Los canales de texto de todos sus servidores, por servidor, categoría y posición */
function textChannels(client) {
    const out = []
    for (const guild of client.guilds.cache.values()) {
        const me = guild.members.me
        const channels = [...guild.channels.cache.values()]
            .filter((c) => TEXT_TYPES.includes(c.type))
            .sort((a, b) => ((a.parent && a.parent.rawPosition) ?? -1) - ((b.parent && b.parent.rawPosition) ?? -1) || a.rawPosition - b.rawPosition)
        for (const c of channels) {
            out.push({
                id: c.id,
                name: c.name,
                guildId: guild.id,
                guildName: guild.name,
                category: c.parent ? c.parent.name : null,
                canSend: !!(me && c.permissionsFor(me) && c.permissionsFor(me).has(SEND_PERMS)),
            })
        }
    }
    return out
}

async function testChannel(client, channelId) {
    const channel = client.channels.cache.get(channelId) || await client.channels.fetch(channelId).catch(() => null)
    if (!channel || !channel.isTextBased() || !channel.guild) throw new RpcError("bad_request", "No encuentro ese canal (¿está el bot en ese servidor?)")
    const me = channel.guild.members.me
    if (!me || !channel.permissionsFor(me) || !channel.permissionsFor(me).has(SEND_PERMS)) {
        throw new RpcError("bad_request", `No puedo escribir en #${channel.name}: me faltan permisos (ver canal, enviar mensajes, insertar enlaces o adjuntar archivos)`)
    }
    await channel.send({
        embeds: [new client.discord.EmbedBuilder()
            .setTitle("🔧 Mensaje de prueba")
            .setDescription("Enviado desde el panel admin. Si lo ves, los avisos llegarán bien a este canal.")
            .setColor(5793266)],
    })
    return { channelName: channel.name }
}

async function loadSettings(api) {
    try {
        settings.set(await api.call("settings.get", undefined, { timeoutMs: 8000 }))
    } catch (e) {
        console.warn(`[Settings] No se han podido pedir al api (${e && e.message}); se reintenta en 30 s. Mientras, los de siempre (solo el TOTM del derbi)`)
        setTimeout(() => loadSettings(api), 30_000)
    }
}

async function startRpc(client) {
    const url = process.env.RABBITMQ_URL || ""
    if (!url) {
        console.warn("[RPC] Sin RABBITMQ_URL: ni ajustes del panel ni canales para elegir")
        return
    }
    const mq = new MqConnection({ url, name: "bot" })
    const server = new RpcServer(mq, { queue: "bot.rpc" })
    server.handle("bot.info", () => ({
        tag: client.user.tag,
        guilds: [...client.guilds.cache.values()].map((g) => ({ id: g.id, name: g.name })),
        channels: textChannels(client),
    }))
    server.handle("bot.test", ({ channelId, requestedBy }) => {
        console.info(`[RPC] Mensaje de prueba a ${channelId}${requestedBy ? ` (pedido por ${requestedBy})` : ""}`)
        return testChannel(client, channelId)
    })
    const api = new RpcClient(mq, { queue: "api.rpc" })
    await server.init()
    await api.init()
    await mq.start()
    await loadSettings(api)
}

module.exports = { startRpc }
