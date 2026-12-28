/** La vuelta de Discord al conectarlo (`?discord=ok`, o `?discord=error&error=<código>`): qué ha pasado, y limpia la URL */
const ERRORS: Record<string, string> = {
    account_already_linked_to_different_user: "Esa cuenta de Discord ya está conectada a otra cuenta de Casemuro. Desconéctala allí primero.",
    access_denied: "Has cancelado la conexión en Discord.",
}

export function readDiscordReturn(): { ok: boolean; text: string } | null {
    const params = new URLSearchParams(window.location.search)
    const result = params.get("discord")
    if (!result) return null
    const code = params.get("error") ?? ""
    for (const k of ["discord", "error", "error_description"]) params.delete(k)
    const qs = params.toString()
    history.replaceState(history.state, "", window.location.pathname + (qs ? `?${qs}` : "") + window.location.hash)
    return result === "ok" ? { ok: true, text: "Discord conectado." } : { ok: false, text: ERRORS[code] ?? "No se ha podido conectar Discord. Inténtalo de nuevo." }
}
