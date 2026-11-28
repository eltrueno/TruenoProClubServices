/**
 * Ajustes del club para el bot (pestaña «Bot y avisos» del panel admin): qué se anuncia y en qué
 * canales, y si se menciona a los jugadores. Los pide al api por RPC al arrancar (`settings.get`) y
 * se actualizan solos con el evento `settings.changed`.
 *
 * Mientras no han llegado (api caído, RabbitMQ sin conexión), se usan los de siempre: solo el TOTW,
 * en los canales de config.js. Un tipo de aviso sin canales elegidos en el panel también usa los de
 * config.js, si los tiene (los del TOTW).
 */
const config = require("../config")

/** Igual que DEFAULT_CLUB_SETTINGS de shared (el bot es JS: no lo importa) */
const DEFAULTS = {
    bot: {
        enabled: true,
        mentions: true,
        matches: { enabled: false, channels: [], scope: "official" },
        moments: { enabled: false, channels: [] },
        totwBest: { enabled: true, channels: [] },
        totwWorst: { enabled: true, channels: [] },
        achievements: { enabled: false, channels: [], minRarity: "epic", unique: true, milestones: false },
    },
}

/** Canales de config.js por tipo de aviso (lo de antes del panel) */
const CONFIG_CHANNELS = {
    totwBest: config.totwBestChannelsID || [],
    totwWorst: config.totwWorstChannelsID || [],
}

let current = null

/** Los ajustes que valen ahora */
function get() {
    return current || DEFAULTS
}

/** Llegan los del api (al arrancar o con `settings.changed`) */
function set(settings) {
    if (!settings || typeof settings !== "object" || !settings.bot) return
    const first = !current
    current = settings
    const b = settings.bot
    const on = ["matches", "moments", "totwBest", "totwWorst", "achievements"].filter((k) => b[k] && b[k].enabled)
    console.info(`[Settings] ${first ? "Cargados" : "Actualizados"}: bot ${b.enabled ? "activo" : "SILENCIADO"} · avisos: ${on.join(", ") || "ninguno"}`)
}

const loaded = () => !!current

/** El aviso está encendido (y el bot no está silenciado) */
function isOn(kind) {
    const b = get().bot
    return !!(b.enabled && b[kind] && b[kind].enabled)
}

/** Canales de un tipo de aviso: los del panel, o los de config.js si no hay ninguno */
function channelsFor(kind) {
    const t = get().bot[kind]
    if (t && Array.isArray(t.channels) && t.channels.length) return t.channels
    return CONFIG_CHANNELS[kind] || []
}

module.exports = { get, set, loaded, isOn, channelsFor }
