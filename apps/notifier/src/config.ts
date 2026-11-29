/**
 * Configuración del notifier (variables de entorno, ver .env.example):
 * - `CLUBS`: los clubes y el RabbitMQ de cada uno, `id=url` separados por `;`
 *   (p. ej. `city=amqp://u:p@rabbit/city;united=amqp://u:p@rabbit/united`);
 * - `ALLOWED_ORIGINS`: las webs que pueden escuchar (CORS), separadas por comas;
 * - `AUTH_URL`: el servicio de cuentas (para validar la sesión de los admin);
 * - `PORT`, `MAX_CLIENTS`.
 */
export interface ClubConfig { id: string; url: string }

/** `id=url;id=url` → clubes (ids en minúscula, sin repetir; lo mal escrito se ignora) */
export function parseClubs(raw: string | undefined): ClubConfig[] {
    const out: ClubConfig[] = []
    for (const part of (raw ?? "").split(";")) {
        const i = part.indexOf("=")
        if (i <= 0) continue
        const id = part.slice(0, i).trim().toLowerCase()
        const url = part.slice(i + 1).trim()
        if (!/^[a-z0-9-]+$/.test(id) || !/^amqps?:\/\//.test(url) || out.some((c) => c.id === id)) continue
        out.push({ id, url })
    }
    return out
}

export const parseList = (raw: string | undefined) => (raw ?? "").split(",").map((s) => s.trim()).filter(Boolean)
