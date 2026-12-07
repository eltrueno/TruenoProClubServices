import { EVENT_KEYS, type IAccountEventPayload, type IAchievementEventPayload, type IPushSendRequest } from "@trueno-proclub-services/shared"

/**
 * Notificaciones push (al móvil u ordenador, con la web cerrada): de un evento de RabbitMQ a qué
 * cuenta avisar y con qué texto. Las manda el auth (`POST /api/v1/push/send`), que sabe los
 * dispositivos de cada cuenta y qué tiene encendido cada una. Puro salvo `PushQueue.send`: tiene tests.
 *
 * - Logros e hitos: al dueño del jugador (el worker manda su `userId`). Los de un mismo partido se
 *   juntan en uno («3 logros nuevos») para no llenar el móvil.
 * - Cuenta (`account.update`, del api): vínculo con el jugador, solicitud rechazada, foto nueva.
 */

export interface PushUrls {
    /** accounts.casemuro.stream */
    accounts: string
    /** la web de un club */
    clubWeb: (club: string) => string
}

/** Un push a una cuenta */
export interface PushJob {
    userId: string
    kind: IPushSendRequest["kind"]
    title: string
    body: string
    url: string
    tag: string
    /** los logros: se juntan con los demás de la misma cuenta y club que lleguen a la vez */
    achievement?: { name: string; club: string }
}

const clubLabel = (club: string) => club.charAt(0).toUpperCase() + club.slice(1)

export function pushFor(club: string, routingKey: string, content: unknown, urls: PushUrls): PushJob | null {
    if (!content || typeof content !== "object") return null
    switch (routingKey) {
        case EVENT_KEYS.achievementOneTime:
        case EVENT_KEYS.achievementMilestone: {
            const a = content as IAchievementEventPayload
            if (!a.userId || !a.playerId || !a.achievementId) return null
            const milestone = routingKey === EVENT_KEYS.achievementMilestone
            // Al dueño se le dice el nombre aunque sea oculto: es suyo
            const name = milestone && a.reached ? `${a.name} (${a.reached})` : a.name
            return {
                userId: a.userId,
                kind: "achievement",
                title: milestone ? "📈 ¡Nuevo hito!" : "🏆 ¡Logro conseguido!",
                body: `${name} · +${a.points} pts en el ${clubLabel(club)}`,
                url: `${urls.clubWeb(club)}/jugador?id=${encodeURIComponent(a.playerId)}`,
                tag: `achievement-${club}-${a.achievementId}-${a.reached ?? 0}`,
                achievement: { name, club },
            }
        }
        case EVENT_KEYS.accountUpdate: {
            const e = content as IAccountEventPayload
            if (!e.userId || !e.playerId) return null
            const player = e.playerName || "tu jugador"
            const account = `${urls.accounts}/#mi-jugador`
            switch (e.kind) {
                case "linked":
                    return { userId: e.userId, kind: "account", title: "✅ Cuenta vinculada", body: `Ya eres ${player}: tus logros y estadísticas cuentan en tu cuenta.`, url: account, tag: "account-link" }
                case "unlinked":
                    return { userId: e.userId, kind: "account", title: "Cuenta desvinculada", body: `Tu cuenta ya no está vinculada a ${player}.`, url: account, tag: "account-link" }
                case "linkRejected":
                    return { userId: e.userId, kind: "account", title: "Solicitud de vínculo rechazada", body: `No se ha aprobado tu solicitud para ${player}. Si es un error, habla con un admin.`, url: account, tag: "account-link" }
                case "photo":
                    return { userId: e.userId, kind: "account", title: "📸 Foto nueva", body: `Han actualizado la foto de ${player}.`, url: `${urls.clubWeb(club)}/jugador?id=${encodeURIComponent(e.playerId)}`, tag: `account-photo-${e.playerId}` }
                default:
                    return null
            }
        }
        default:
            return null
    }
}

/** Varios logros de una cuenta a la vez (un partido): uno solo con todos */
export function mergeAchievements(jobs: PushJob[]): PushJob {
    if (jobs.length === 1) return jobs[0]!
    const first = jobs[0]!
    const names = jobs.map((j) => j.achievement?.name ?? "")
    const shown = names.slice(0, 3).join(", ")
    return {
        ...first,
        title: `🏆 ${jobs.length} logros nuevos`,
        body: `${shown}${names.length > 3 ? ` y ${names.length - 3} más` : ""} en el ${clubLabel(first.achievement?.club ?? "")}`,
        tag: `achievements-${first.achievement?.club}-${Date.now()}`,
    }
}

type Sender = (req: IPushSendRequest) => Promise<void>

/**
 * Cola de envío: los logros esperan `windowMs` por si llegan más de la misma cuenta y club (los de un
 * partido llegan seguidos) y se mandan juntos; lo demás sale al momento.
 */
export class PushQueue {
    private readonly pending = new Map<string, PushJob[]>()

    constructor(private readonly sender: Sender, private readonly windowMs = 4000, private readonly schedule: (fn: () => void, ms: number) => void = (fn, ms) => { setTimeout(fn, ms).unref?.() }) { }

    add(job: PushJob) {
        if (!job.achievement) {
            void this.flushOne([job])
            return
        }
        const key = `${job.userId}|${job.achievement.club}`
        const list = this.pending.get(key)
        if (list) {
            list.push(job)
            return
        }
        this.pending.set(key, [job])
        this.schedule(() => {
            const jobs = this.pending.get(key) ?? []
            this.pending.delete(key)
            if (jobs.length) void this.flushOne([mergeAchievements(jobs)])
        }, this.windowMs)
    }

    private async flushOne(jobs: PushJob[]) {
        for (const j of jobs) {
            try {
                await this.sender({ userIds: [j.userId], kind: j.kind, title: j.title, body: j.body, url: j.url, tag: j.tag })
            } catch (err) {
                console.warn(`[Notifier] push (${j.kind}) no enviado:`, err instanceof Error ? err.message : err)
            }
        }
    }
}

/** El envío de verdad: al auth, con el token de API del notifier */
export function authSender(authUrl: string, token: string): Sender {
    return async (req) => {
        const r = await fetch(`${authUrl}/api/v1/push/send`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
            body: JSON.stringify(req),
            signal: AbortSignal.timeout(15_000),
        })
        if (!r.ok) throw new Error(`auth respondió ${r.status}`)
        const data = (await r.json().catch(() => null)) as { data?: { sent?: number } } | null
        console.info(`[Notifier] push ${req.kind} → ${data?.data?.sent ?? 0} dispositivo(s)`)
    }
}
