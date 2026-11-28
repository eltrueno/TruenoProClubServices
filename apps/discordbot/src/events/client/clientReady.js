
const rabbitmqHandler = require("../../handlers/rabbitmqHandler")
const { startRpc } = require("../../handlers/rpc")
module.exports = {
    name: 'clientReady',
    once: true,

    /**
     * @param {Client} client 
     */
    async execute(client) {

        // Puts an activity
        // ActivityType: https://discord-api-types.dev/api/discord-api-types-v10/enum/ActivityType
        client.user.setActivity('¡Animando al equipo!', { type: 4 })

        // Send a message on the console
        console.log(`[LOG] ${client.user.tag} activo`);

        // Sin comandos: se quitan los que hubiera registrados en Discord (el /stats de antes)
        client.application.commands.set([])
            .then(() => console.log("[LOG] Comandos de Discord quitados"))
            .catch((e) => console.error("[LOG] No se han podido quitar los comandos de Discord", e))

        // RPC con el api (ajustes del club, canales, mensajes de prueba) y eventos del worker
        startRpc(client).catch((e) => console.error("[RPC] Error al arrancar", e))
        rabbitmqHandler.startConsumer(client)
    }
}
