import type { IPushSendRequest, NotifyKind } from "@trueno-proclub-services/shared"

/**
 * Notificaciones push (al móvil u ordenador, con la web cerrada): las manda el auth
 * (`POST /api/v1/push/send`), que sabe los dispositivos de cada cuenta. Qué push sale de cada evento
 * lo dice notifications.ts; aquí, cómo se juntan y se mandan. Puro salvo `authSender`: tiene tests.
 *
 * Lo de un mismo partido llega seguido (tu partido, tus logros, tus rachas, las del equipo): se junta
 * en un solo push por cuenta y club para no llenar el móvil.
 */

/** Un push a una cuenta */
export interface PushJob {
    userId: string
    kind: NotifyKind
    title: string
    body: string
    url: string
    tag: string
    /**
     * se junta con lo que llegue a la vez para esa cuenta y club. `label`: cómo se dice dentro del push
     * juntado; `achievement`: es un logro (varios logros solos: «3 logros nuevos»). Sin merge, sale ya
     */
    merge?: { club: string; label: string; achievement?: boolean }
}

/** Qué manda en el título cuando se juntan varias cosas */
const PRIORITY: NotifyKind[] = ["match", "totm", "achievement", "streak", "teamStreak", "account", "admin"]
const clubLabel = (club: string) => club.charAt(0).toUpperCase() + club.slice(1)

/** Lo de una cuenta y club que ha llegado a la vez, en uno solo */
export function mergeJobs(jobs: PushJob[]): PushJob {
    if (jobs.length === 1) return jobs[0]!
    const club = jobs[0]!.merge?.club ?? ""
    const tag = `merged-${club}-${Date.now()}`
    // Solo logros: «3 logros nuevos» con sus nombres
    if (jobs.every((j) => j.merge?.achievement)) {
        const names = jobs.map((j) => j.merge?.label ?? "")
        const shown = names.slice(0, 3).join(", ")
        return {
            ...jobs[0]!,
            title: `🏆 ${jobs.length} logros nuevos`,
            body: `${shown}${names.length > 3 ? ` y ${names.length - 3} más` : ""} en el ${clubLabel(club)}`,
            tag,
        }
    }
    // De todo: manda lo más importante (el partido, si lo hay) y el resto va detrás
    const sorted = [...jobs].sort((a, b) => PRIORITY.indexOf(a.kind) - PRIORITY.indexOf(b.kind))
    const main = sorted[0]!
    const lines = sorted.map((j) => (j.merge?.achievement ? `🏆 ${j.merge.label}` : j.merge?.label ?? j.title))
    const shown = lines.slice(0, 4)
    return { ...main, body: `${shown.join(" · ")}${lines.length > 4 ? ` y ${lines.length - 4} más` : ""}`, tag }
}

type Sender = (req: IPushSendRequest) => Promise<void>

/** El auth no ha llegado a mandarlo (parado, reiniciándose): se puede volver a intentar sin que salga dos veces */
export class PushNotSent extends Error { }

/** Cuánto se espera para volver a intentar un push que no ha salido */
export const PUSH_RETRY_MS = [30_000, 2 * 60_000, 10 * 60_000]

/**
 * Cola de envío: lo que se puede juntar (`merge`) espera `windowMs` por si llega más de la misma cuenta
 * y club (lo de un partido llega seguido) y se manda junto; lo demás (la cuenta) sale al momento. Si el auth
 * no lo ha podido mandar, se reintenta (PUSH_RETRY_MS).
 */
export class PushQueue {
    private readonly pending = new Map<string, PushJob[]>()

    constructor(private readonly sender: Sender, private readonly windowMs = 4000, private readonly schedule: (fn: () => void, ms: number) => void = (fn, ms) => { setTimeout(fn, ms).unref?.() }) { }

    add(job: PushJob) {
        if (!job.merge) {
            void this.flushOne([job])
            return
        }
        const key = `${job.userId}|${job.merge.club}`
        const list = this.pending.get(key)
        if (list) {
            list.push(job)
            return
        }
        this.pending.set(key, [job])
        this.schedule(() => {
            const jobs = this.pending.get(key) ?? []
            this.pending.delete(key)
            if (jobs.length) void this.flushOne([mergeJobs(jobs)])
        }, this.windowMs)
    }

    private async flushOne(jobs: PushJob[], attempt = 0) {
        for (const j of jobs) {
            try {
                await this.sender({ userIds: [j.userId], kind: j.kind, title: j.title, body: j.body, url: j.url, tag: j.tag })
            } catch (err) {
                const wait = err instanceof PushNotSent ? PUSH_RETRY_MS[attempt] : undefined
                console.warn(`[Notifier] push (${j.kind}) no enviado${wait ? `, se reintenta en ${wait / 1000} s` : ""}:`, err instanceof Error ? err.message : err)
                if (wait) this.schedule(() => void this.flushOne([j], attempt + 1), wait)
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
        }).catch((err: unknown) => {
            // Si se ha pasado de tiempo puede que haya salido: ese no se repite
            if (err instanceof Error && err.name === "TimeoutError") throw err
            throw new PushNotSent(err instanceof Error ? err.message : String(err))
        })
        if (r.status === 502 || r.status === 521 || r.status === 522 || r.status === 523 || r.status === 530) throw new PushNotSent(`auth respondió ${r.status}`)
        if (!r.ok) throw new Error(`auth respondió ${r.status}`)
        const data = (await r.json().catch(() => null)) as { data?: { sent?: number } } | null
        console.info(`[Notifier] push ${req.kind} → ${data?.data?.sent ?? 0} dispositivo(s)`)
    }
}
