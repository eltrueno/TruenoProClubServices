import type { IStreamInfo } from "@trueno-proclub-services/shared"

/**
 * El directo de Twitch del canal (`TWITCH_CHANNEL_ID`), con un token de la app: es público, no hace falta
 * permiso del canal ni de nadie. Lo pregunta el notifier cada minuto; la respuesta vale unos segundos para
 * que varias réplicas (u otros servicios) no pregunten lo mismo a la vez.
 */
const CACHE_MS = 20_000
const TIMEOUT_MS = 8_000

interface HelixStream {
  id: string
  type: string
  user_login: string
  user_name: string
  title?: string
  game_name?: string
  viewer_count?: number
  started_at: string
  thumbnail_url?: string
}

/** Lo que da Twitch a lo nuestro. `type` viene vacío si Twitch tiene un error: entonces no se da por hecho nada */
export function toStream(s: HelixStream | undefined): IStreamInfo | null {
  if (!s || s.type !== "live") return null
  return {
    id: s.id,
    login: s.user_login,
    name: s.user_name || s.user_login,
    title: (s.title ?? "").trim(),
    game: s.game_name || null,
    viewers: s.viewer_count ?? 0,
    startedAt: s.started_at,
    url: `https://www.twitch.tv/${s.user_login}`,
    thumbnail: s.thumbnail_url || null,
  }
}

let token: { value: string; expiresAt: number } | null = null
let cache: { at: number; stream: IStreamInfo | null } | null = null
let running: Promise<IStreamInfo | null> | null = null

async function appToken(): Promise<string> {
  if (token && token.expiresAt > Date.now()) return token.value
  const r = await fetch("https://id.twitch.tv/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.TWITCH_CLIENT_ID!,
      client_secret: process.env.TWITCH_CLIENT_SECRET!,
      grant_type: "client_credentials",
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!r.ok) throw new Error(`Twitch no da token de la app (${r.status})`)
  const d = (await r.json()) as { access_token: string; expires_in: number }
  // Un minuto de margen para no usarlo justo al caducar
  token = { value: d.access_token, expiresAt: Date.now() + (d.expires_in - 60) * 1000 }
  return token.value
}

async function ask(retry = true): Promise<IStreamInfo | null> {
  const channel = process.env.TWITCH_CHANNEL_ID
  if (!channel) throw new Error("TWITCH_CHANNEL_ID sin configurar")
  const r = await fetch(`https://api.twitch.tv/helix/streams?user_id=${encodeURIComponent(channel)}`, {
    headers: { Authorization: `Bearer ${await appToken()}`, "Client-Id": process.env.TWITCH_CLIENT_ID! },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  // El token ha dejado de valer antes de tiempo: uno nuevo, una sola vez
  if (r.status === 401 && retry) {
    token = null
    return ask(false)
  }
  if (!r.ok) throw new Error(`Twitch respondió ${r.status}`)
  const body = (await r.json()) as { data?: HelixStream[] }
  if (!Array.isArray(body.data)) throw new Error("Respuesta de Twitch sin datos")
  return toStream(body.data[0])
}

export const twitchStreamService = {
  /** El directo de ahora, o null si no hay. Lanza si no se puede saber */
  current(): Promise<IStreamInfo | null> {
    if (cache && Date.now() - cache.at < CACHE_MS) return Promise.resolve(cache.stream)
    running ??= ask()
      .then((stream) => {
        cache = { at: Date.now(), stream }
        return stream
      })
      .finally(() => { running = null })
    return running
  },
}
