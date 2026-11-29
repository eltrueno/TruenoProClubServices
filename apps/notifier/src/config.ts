/**
 * Configuración del notifier (variables de entorno, ver .env.example):
 * - `CLUBS`: los clubes y el RabbitMQ de cada uno, `id=url` separados por `;`
 *   (p. ej. `city=amqp://u:p@rabbit/city;united=amqp://u:p@rabbit/united`);
 * - `ALLOWED_ORIGINS`: las webs que pueden escuchar (CORS), separadas por comas;
 * - `AUTH_URL`: el servicio de cuentas (para validar la sesión de los admin);
 * - `PORT`, `MAX_CLIENTS`.
 */
export interface ClubConfig { id: string; url: string }

/** Quita comillas de alrededor: en docker compose (`- CLUBS="..."`) llegan tal cual */
const unquote = (v: string) => v.trim().replace(/^(["'])(.*)$/, "$2").replace(/^["']|["']$/g, "").trim()

/**
 * `id=url;id=url` → clubes (ids en minúscula, sin repetir). Lo mal escrito se
 * ignora y, si se pasa `onIgnored`, se avisa (sin la URL, que lleva la contraseña).
 */
export function parseClubs(raw: string | undefined, onIgnored?: (part: string) => void): ClubConfig[] {
    const out: ClubConfig[] = []
    for (const rawPart of unquote(raw ?? "").split(";")) {
        const part = unquote(rawPart)
        if (!part) continue
        const i = part.indexOf("=")
        const id = i > 0 ? unquote(part.slice(0, i)).toLowerCase() : ""
        const url = i > 0 ? unquote(part.slice(i + 1)) : ""
        if (!/^[a-z0-9-]+$/.test(id) || !/^amqps?:\/\//.test(url) || out.some((c) => c.id === id)) {
            onIgnored?.(id || part.slice(0, 20))
            continue
        }
        out.push({ id, url })
    }
    return out
}

export const parseList = (raw: string | undefined) => (raw ?? "").split(",").map((s) => s.trim()).filter(Boolean)
