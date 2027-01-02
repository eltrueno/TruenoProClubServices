import type { INotificationHistory, INotifyPrefs, INotifyPrefsPatch, IPushDevice, IPushSendResult, IPushState } from "@trueno-proclub-services/shared"
import type { IFoundPlayer, IHiddenPlayer, IMyVisibility } from "@trueno-proclub-services/shared"
import type { ApiResponse, IPlayerProfile, IAccountAchievements, IAchievementDefinitionWithStats, IAdminAuditEntry, IAdminStatus, IAdminBotHealth, IAdminIngestHealth, IAdminWorkerHealth, IClubMember, IClubSettings, IMaintenancePreview, IMaintenanceTask, IAdminTotm, ITotmScheduleInfo, TotmSchedule, IFailedEvent, IWorkerJob, IClubMemberAdminPatch, ILinkRequest, IMatch, IMonthAward, IMonthDetails, IMyMonthVote, IFirstSteps, VisitStep, IMyPlayerStyle, IPlayerStyle, IPublicUser, IRanking, ImageScope, UserRole } from "@trueno-proclub-services/shared"
import { AUTH_URL, CLUBS, NOTIFIER_URL, type ClubLink } from "@/config/site"

/** Error de cualquier llamada: `code` estable (TWITCH_TOKEN_EXPIRED, ALREADY_LINKED…) + `httpStatus` */
export class ApiError extends Error {
    constructor(public readonly code: string, message: string, public readonly httpStatus: number) {
        super(message)
        this.name = "ApiError"
    }
}

interface RequestOptions {
    method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"
    body?: unknown
    /** que termine aunque se cambie de página */
    keepalive?: boolean
}

/** Todas las llamadas llevan la cookie de sesión (.casemuro.stream) */
async function request<T>(url: string, options: RequestOptions = {}): Promise<T> {
    let res: Response
    try {
        res = await fetch(url, {
            method: options.method ?? "GET",
            keepalive: options.keepalive,
            credentials: "include",
            headers: options.body ? { "Content-Type": "application/json" } : undefined,
            body: options.body ? JSON.stringify(options.body) : undefined,
        })
    } catch (e) {
        throw new ApiError("CONNECTION_REFUSED", e instanceof Error ? e.message : "Network error", 0)
    }

    const text = await res.text()
    let body: any = {}
    try { body = text ? JSON.parse(text) : {} } catch { body = {} }
    if (!res.ok) {
        // auth: { status: "error", message, code? } · api: { status: { code, message } }
        const code = typeof body?.code === "string" ? body.code
            : typeof body?.status?.message === "string" ? body.status.message
                : typeof body?.message === "string" ? body.message
                    : `HTTP_${res.status}`
        throw new ApiError(code, typeof body?.message === "string" ? body.message : code, res.status)
    }
    return body as T
}

export interface ITwitchSyncResult {
    status: "success"
    twitchFollowing: boolean
    twitchSub: boolean
    twitchSubTier: string | null
    role: UserRole | string
    twitchSyncedAt?: string
    partial?: boolean
}

/** Rutas propias del servicio de auth (fuera de Better Auth) */
export const authApi = {
    /** Qué notificaciones quiero y dónde (campana de las webs y push) */
    notifyPrefs: () => request<{ status: string; data: INotifyPrefs }>(`${AUTH_URL}/api/notify/prefs`).then((r) => r.data),
    /** Un interruptor; devuelve todas */
    setNotifyPref: (patch: INotifyPrefsPatch) =>
        request<{ status: string; data: INotifyPrefs }>(`${AUTH_URL}/api/notify/prefs`, { method: "PATCH", body: patch }).then((r) => r.data),
    /** Push: si lo hay, la clave pública y mis dispositivos */
    pushState: () => request<{ status: string; data: IPushState }>(`${AUTH_URL}/api/push`).then((r) => r.data),
    pushSubscribe: (subscription: PushSubscriptionJSON) =>
        request<{ status: string; data: IPushDevice }>(`${AUTH_URL}/api/push/subscriptions`, { method: "POST", body: { subscription } }).then((r) => r.data),
    pushUnsubscribe: (endpoint: string) =>
        request<{ status: string }>(`${AUTH_URL}/api/push/unsubscribe`, { method: "POST", body: { endpoint } }),
    pushRemoveDevice: (id: string) =>
        request<{ status: string }>(`${AUTH_URL}/api/push/subscriptions/${encodeURIComponent(id)}`, { method: "DELETE" }),
    pushTest: () => request<{ status: string; data: IPushSendResult }>(`${AUTH_URL}/api/push/test`, { method: "POST" }).then((r) => r.data),
    twitchSync: () => request<ITwitchSyncResult>(`${AUTH_URL}/api/twitch/sync`),
    /** Cuentas para el panel admin (vincular cuenta ↔ jugador). Solo admins */
    adminUsers: (q?: string) =>
        request<{ status: string; data: IAdminUser[] }>(`${AUTH_URL}/api/admin/users${q ? `?q=${encodeURIComponent(q)}` : ""}`).then((r) => r.data),
    /** Si se puede vincular Discord (el auth tiene credenciales) y qué hay vinculado */
    discordStatus: () =>
        request<{ status: string; data: IDiscordStatus }>(`${AUTH_URL}/api/discord`).then((r) => r.data),
    unlinkDiscord: () =>
        request<{ status: string; data: { unlinked: boolean } }>(`${AUTH_URL}/api/discord/link`, { method: "DELETE" }).then((r) => r.data),
    /** Tokens de API para servicios externos. Solo admins */
    apiTokens: () => request<{ status: string; data: IApiToken[] }>(`${AUTH_URL}/api/admin/tokens`).then((r) => r.data),
    /** Crea un token: `token` (en claro) solo viene en esta respuesta */
    createApiToken: (name: string) =>
        request<{ status: string; data: IApiToken & { token: string } }>(`${AUTH_URL}/api/admin/tokens`, { method: "POST", body: { name } }).then((r) => r.data),
    revokeApiToken: (id: string) =>
        request<{ status: string }>(`${AUTH_URL}/api/admin/tokens/${encodeURIComponent(id)}`, { method: "DELETE" }),
    /** Cambia el rol de una cuenta (visitor = quitar el rol puesto a mano). Solo admins */
    setUserRole: (id: string, role: string) =>
        request<{ status: string; data: { id: string; role: string } }>(`${AUTH_URL}/api/admin/users/${encodeURIComponent(id)}/role`, { method: "PATCH", body: { role } }).then((r) => r.data),
    /** Acciones de admin hechas en el auth (roles y tokens) */
    adminAudit: (limit = 100) =>
        request<{ status: string; data: IAdminAuditEntry[] }>(`${AUTH_URL}/api/admin/audit?limit=${limit}`).then((r) => r.data),
}

/** Las notificaciones de la cuenta, en el notifier (con la sesión) */
export const notificationsApi = {
    /** Todas, leídas o no: `of` (un club, `market` o `account`; vacío, todo), solo sin leer, y por dónde seguir */
    history: ({ of, unread, cursor }: { of: string; unread: boolean; cursor?: string | null }) => {
        const q = new URLSearchParams()
        if (of) q.set("of", of)
        if (unread) q.set("unread", "1")
        if (cursor) q.set("cursor", cursor)
        return request<ApiResponse<INotificationHistory>>(`${NOTIFIER_URL}/notifications/history?${q}`).then((r) => r.response)
    },
    /** Marca como leídas unas, o todas con null. Devuelve cuántas quedan sin leer */
    markRead: (ids: string[] | null) =>
        request<ApiResponse<{ unread: number }>>(`${NOTIFIER_URL}/notifications/read`, { method: "POST", body: ids ? { ids } : { all: true }, keepalive: true }).then((r) => r.response.unread),
}

export interface IDiscordStatus {
    enabled: boolean
    discordId: string | null
    discordName: string | null
}

/** Token de API tal y como lo lista `GET /api/admin/tokens` del auth (sin el token) */
export interface IApiToken {
    id: string
    name: string
    /** principio del token, para reconocerlo */
    hint: string
    createdAt: string
    createdBy: string | null
    lastUsedAt: string | null
}

/** `GET /members/me/achievements` del api de un club */
export interface IMyAchievements extends IAccountAchievements {
    playerId: string | null
    clubId: number | null
}

/** Usuario tal y como lo lista `GET /api/admin/users` del auth */
export interface IAdminUser extends IPublicUser {
    role: UserRole | string
    twitchId: string | null
    discordId: string | null
    discordName?: string | null
    twitchFollowing?: boolean
    twitchSub?: boolean
    twitchSubTier?: string | null
    twitchSyncedAt?: string | null
    /** el permiso de Twitch ya no sirve: follow / sub pueden estar desfasados */
    twitchNeedsReauth?: boolean
    createdAt?: string | null
}

/**
 * Api de un club. Cada club tiene el suyo, pero la vinculación cuenta ↔ jugador y las
 * solicitudes viven en la base compartida: cualquiera de los dos las ve igual.
 */
export const clubApi = (club: ClubLink) => {
    const api = <T>(path: string, options?: RequestOptions) =>
        request<ApiResponse<T>>(`${club.apiUrl}${path}`, options).then((r) => r.response as T)
    return {
        members: () => api<IClubMember[]>("/members"),
        /** Ficha completa de un jugador en este club (stats por posición, logros…) */
        profile: (playerId: string) => api<IPlayerProfile>(`/members/${encodeURIComponent(playerId)}`),
        /** Jugador vinculado a la cuenta, si juega en este club (null si no) */
        mine: () => api<IClubMember | null>("/members/me"),
        /** EA ID vinculado a la cuenta, juegue o no en este club */
        myPlayerId: () => api<{ playerId: string | null }>("/members/me/identity").then((r) => r.playerId),
        /** CasePuntos de los jugadores de este club (público) */
        ranking: () => api<IRanking>("/ranking"),
        /** Marco, fondo y título de mi jugador, y lo que tengo para elegir en este club (null sin jugador) */
        myStyle: () => api<IMyPlayerStyle | null>("/members/me/style"),
        setMyStyle: (patch: Partial<IPlayerStyle>) => api<IMyPlayerStyle>("/members/me/style", { method: "PATCH", body: patch }),
        /** Los primeros pasos de la cuenta. Ver lib/firstStepsApi */
        firstSteps: () => api<IFirstSteps>("/members/me/steps"),
        markStep: (step: VisitStep) => api<IFirstSteps>("/members/me/steps", { method: "POST", body: { step } }),
        /** Jugador del mes, por votación: la abierta y quién lo ha sido (público). Ver lib/monthAward */
        monthAward: () => api<IMonthAward>("/player-of-the-month"),
        /** Los candidatos por puesto y por club */
        monthDetails: () => api<IMonthDetails>("/player-of-the-month/candidates"),
        myVote: () => api<IMyMonthVote>("/player-of-the-month/vote"),
        vote: (playerId: string) => api<IMyMonthVote>("/player-of-the-month/vote", { method: "PUT", body: { playerId } }),
        myLinkRequest: () => api<ILinkRequest | null>("/members/me/link-request"),
        requestLink: (playerId: string) => api<ILinkRequest>("/members/me/link-request", { method: "POST", body: { playerId } }),
        cancelLinkRequest: () => api<{ cancelled: boolean }>("/members/me/link-request", { method: "DELETE" }),
        /** Que mi jugador no salga en las webs: `true` lo pide (lo aprueba un admin); `false` lo retira o vuelve a salir ya */
        visibility: () => api<IMyVisibility>("/members/me/visibility"),
        setVisibility: (hidden: boolean) => api<IMyVisibility>("/members/me/visibility", { method: "PUT", body: { hidden } }),
        /** Suelta el jugador vinculado y retira la solicitud pendiente (antes de borrar la cuenta) */
        unlinkMe: () => api<{ unlinked: boolean }>("/members/me/identity", { method: "DELETE" }),
        /** Logros de cuenta y puntos de la cuenta con sesión. `clubId` es el id (de EA) de ESTE club */
        myAchievements: () => api<IMyAchievements>("/members/me/achievements"),
        accountAchievementDefinitions: () => api<IAchievementDefinitionWithStats[]>("/achievements/account"),
        /** Últimos partidos del club (también los nulos) */
        latestMatches: (limit = 100) => api<IMatch[]>(`/matches/ordered?limit=${limit}`),

        /** Panel admin (/admin): plantilla, fotos y solicitudes de vinculación de este club */
        admin: {
            patchMember: (playerId: string, patch: IClubMemberAdminPatch) =>
                api<IClubMember>(`/admin/members/${encodeURIComponent(playerId)}`, { method: "PATCH", body: patch }),
            /** Sube la foto ya recortada (PNG 400x450 en data URL) a R2 y la asigna al jugador:
             *  como foto global (todos los clubes) o solo de este club */
            uploadMemberImage: (playerId: string, imageDataUrl: string, scope: ImageScope = "global") =>
                api<IClubMember>(`/admin/members/${encodeURIComponent(playerId)}/image`, { method: "POST", body: { image: imageDataUrl, scope } }),
            /** Descarga una imagen remota vía api (POST a propósito: exige preflight) para pintarla en canvas sin CORS */
            fetchImageViaProxy: async (url: string): Promise<Blob> => {
                const res = await fetch(`${club.apiUrl}/admin/image-proxy`, {
                    method: "POST",
                    credentials: "include",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ url }),
                })
                if (!res.ok) {
                    const body = await res.json().catch(() => null)
                    const code = body?.status?.message || `HTTP_${res.status}`
                    throw new ApiError(code, code, res.status)
                }
                return res.blob()
            },
            /** Pendientes de jugadores de este club (las solicitudes son globales, cada api filtra las suyas) */
            linkRequests: () => api<ILinkRequest[]>("/admin/link-requests"),
            approveLinkRequest: (id: string) =>
                api<{ request: ILinkRequest; member: IClubMember | null }>(`/admin/link-requests/${encodeURIComponent(id)}/approve`, { method: "POST" }),
            rejectLinkRequest: (id: string) =>
                api<ILinkRequest>(`/admin/link-requests/${encodeURIComponent(id)}/reject`, { method: "POST" }),
            /** Los que no salen en las webs (en `members()` tampoco), y ocultar o volver a mostrar a uno */
            hiddenPlayers: () => api<IHiddenPlayer[]>("/admin/hidden-players"),
            setHidden: (playerId: string, hidden: boolean) =>
                api<{ playerId: string; playerName: string; hidden: boolean }>(`/admin/players/${encodeURIComponent(playerId)}/hidden`, { method: "PUT", body: { hidden } }),
            /** Por nombre exacto en los partidos del club, también los rivales */
            searchPlayers: (name: string) => api<IFoundPlayer[]>(`/admin/players/search?name=${encodeURIComponent(name)}`),
            /** Solicitudes ya resueltas de un jugador: quién la aprobó o rechazó y cuándo */
            linkRequestHistory: (playerId: string) => api<ILinkRequest[]>(`/admin/link-requests/history?playerId=${encodeURIComponent(playerId)}`),
            /** Nulo a mano (true / false) o vuelta al automático (null); el worker recalcula */
            setMatchVoided: (matchId: number, voided: boolean | null) =>
                api<{ match: IMatch; recalculation: "queued" | "unavailable" }>(`/admin/matches/${matchId}/voided`, { method: "PUT", body: { voided } }),
            /** Estado del club: worker, partidos, miembros, RabbitMQ */
            status: () => api<IAdminStatus>("/admin/status"),
            /** Ping al worker por RPC: vivo, versión y qué tiene en la cola (alive: false si no contesta) */
            worker: () => api<IAdminWorkerHealth>("/admin/worker"),
            ingest: () => api<IAdminIngestHealth>("/admin/ingest"),
            /** El worker sincroniza ya con EA / recalcula stats: devuelve el trabajo (503 si el worker no está) */
            syncNow: () => api<IWorkerJob>("/admin/sync", { method: "POST" }),
            recalculate: () => api<IWorkerJob>("/admin/recalculate", { method: "POST" }),
            /** Cómo va un trabajo (404: el worker ya no lo conoce, p. ej. se ha reiniciado) */
            job: (id: string) => api<IWorkerJob>(`/admin/jobs/${encodeURIComponent(id)}`),
            /** Mantenimientos: lista, vista previa (no toca nada) y aplicar (`expected` = afectados de la vista previa; 409 si ya no) */
            failedEvents: () => api<IFailedEvent[]>("/admin/events/failed"),
            /** `ids` null: todos */
            settleFailedEvents: (what: "retry" | "discard", ids: string[] | null) =>
                api<{ count: number }>(`/admin/events/failed/${what}`, { method: "POST", body: ids ? { ids } : { all: true } }),
            maintenance: () => api<IMaintenanceTask[]>("/admin/maintenance"),
            previewMaintenance: (name: string) => api<IMaintenancePreview>(`/admin/maintenance/${encodeURIComponent(name)}/preview`, { method: "POST" }),
            applyMaintenance: (name: string, expected: number) =>
                api<IWorkerJob>(`/admin/maintenance/${encodeURIComponent(name)}/apply`, { method: "POST", body: { expected } }),
            /** Ajustes del club (bot, worker, aviso en la web): leer y guardar enteros (devuelve cómo quedan y si el bot/worker se han enterado) */
            settings: () => api<IClubSettings>("/admin/settings"),
            saveSettings: (settings: IClubSettings) => api<{ settings: IClubSettings; notified: boolean }>("/admin/settings", { method: "PUT", body: settings }),
            /** El bot en directo: su usuario, servidores y canales de texto (alive: false si no contesta) */
            bot: () => api<IAdminBotHealth>("/admin/bot"),
            /** Mensaje de prueba a un canal (409 BOT_CANNOT_SEND si no puede escribir ahí) */
            testBotChannel: (channelId: string) => api<{ channelName: string }>("/admin/bot/test", { method: "POST", body: { channelId } }),
            /** TOTM del derbi: los meses publicados y rehacer uno (`announce`: volver a anunciarlo en el Discord de este club) */
            totms: () => api<IAdminTotm[]>("/admin/totm"),
            /** Cuándo sale (es de todos los clubes). 409 TOTM_TOO_SOON si no da tiempo */
            totmSchedule: () => api<ITotmScheduleInfo>("/admin/totm/schedule"),
            saveTotmSchedule: (schedule: TotmSchedule) => api<ITotmScheduleInfo>("/admin/totm/schedule", { method: "PUT", body: schedule }),
            redoTotm: (period: string, announce: boolean) => api<IWorkerJob>(`/admin/totm/${encodeURIComponent(period)}/redo`, { method: "POST", body: { announce } }),
            /** Acciones de admin de este club y las globales (vínculos, fotos) */
            audit: (limit = 100) => api<IAdminAuditEntry[]>(`/admin/audit?limit=${limit}`),
        },
    }
}

/** El EA ID del jugador vinculado a la cuenta: el más reciente si juega en varios clubes (null: no hay, o no responden) */
export async function linkedPlayerName(): Promise<string | null> {
    const mine = await Promise.allSettled(CLUBS.map((c) => clubApi(c).mine()))
    const members = mine.flatMap((r) => (r.status === "fulfilled" && r.value ? [r.value] : []))
    return members.sort((a, b) => (b.lastSeenAt ?? 0) - (a.lastSeenAt ?? 0))[0]?.playerName ?? null
}
