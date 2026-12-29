import type { EventContext } from "@trueno-proclub-services/mq"
import { NOTIFY_COMMUNITY, NOTIFY_PREFS_DEFAULTS } from "@trueno-proclub-services/shared"
import type { Draft } from "./notifications.js"
import type { PrefsReader } from "./prefs.js"
import type { PushJob } from "./push.js"
import type { Saved } from "./store.js"

/**
 * De los borradores de un evento a cada cuenta, según lo que tenga encendido: se guarda (y a sus pestañas)
 * y por push.
 *
 * Con un evento de RabbitMQ (`ctx`) se puede repetir sin duplicar nada: si alguna no se ha podido guardar,
 * se lanza para que se reintente entero; las que ya estaban se saltan y el push solo sale la primera vez.
 */
export interface InboxDeps {
    readPrefs: PrefsReader
    /** null: ya estaba, o hay otra más nueva. Sin base, no se pasa */
    save?: (club: string, d: Draft, ctx: { eventKey: string; since: Date | null } | null) => Promise<Saved | null>
    deliver: (club: string, userId: string, saved: Saved) => Promise<void>
    push?: (job: PushJob) => void
}

/** Un reintento de hace más de esto ya no va al móvil («Victoria 3-1» de ayer), solo a la campana */
const PUSH_MAX_AGE_MS = 3 * 60 * 60_000
const PUSHED = "push"

export async function sendDrafts(deps: InboxDeps, from: string, drafts: Draft[], ctx?: EventContext, now = Date.now()): Promise<{ saved: number; pushed: number }> {
    if (!drafts.length) return { saved: 0, pushed: 0 }
    const prefs = await deps.readPrefs(drafts.map((d) => d.userId))
    const of = (d: Draft) => prefs.get(d.userId) ?? NOTIFY_PREFS_DEFAULTS

    // El push, antes de guardar: si la base falla, al menos llega al móvil, y solo una vez
    let pushed = 0
    const since = ctx?.publishedAt ?? ctx?.firstFailedAt
    const late = !!ctx?.firstFailedAt && !!since && now - since.getTime() > PUSH_MAX_AGE_MS
    if (deps.push && !late && !ctx?.done.has(PUSHED)) {
        for (const d of drafts) {
            const kind = d.notification.kind
            if (!d.push || !of(d).push[kind]) continue
            deps.push({ userId: d.userId, kind, ...d.push })
            pushed++
        }
        ctx?.done.add(PUSHED)
    }

    let saved = 0
    const errors: unknown[] = []
    /** El mismo evento da siempre los mismos borradores: su puesto dentro de los de esa cuenta los distingue */
    const nth = new Map<string, number>()
    for (const d of drafts) {
        const n = nth.get(d.userId) ?? 0
        nth.set(d.userId, n + 1)
        if (!deps.save || !of(d).web[d.notification.kind]) continue
        const club = d.community ? NOTIFY_COMMUNITY : from
        try {
            const done = await deps.save(club, d, ctx ? { eventKey: `${ctx.id}:${d.userId}:${n}`, since: ctx.firstFailedAt } : null)
            if (!done) continue
            await deps.deliver(club, d.userId, done)
            saved++
        } catch (err) {
            console.error(`[Notifier] no se ha podido guardar una notificación (${d.notification.kind}):`, err instanceof Error ? err.message : err)
            errors.push(err)
        }
    }
    if (ctx && errors.length) throw new Error(`${errors.length} notificaciones sin guardar: ${errors[0] instanceof Error ? errors[0].message : errors[0]}`)
    return { saved, pushed }
}
