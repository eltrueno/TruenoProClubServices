import {
    EVENT_KEYS, streakText,
    type EndedStreak, type IAccountEventPayload, type IAchievementEventPayload, type IPlayerMatchEvent, type ITeamStreakEvent,
    type ITotwPlayerEvent, type NotificationBody, type Streak,
} from "@trueno-proclub-services/shared"
import type { PushJob } from "./push.js"

/**
 * De un evento de un club a las notificaciones de cada cuenta (la campana y el push). Puro: tiene
 * tests. Qué se guarda y qué se manda lo decide después lo que tenga encendido cada cuenta
 * (`INotifyPrefs`), en index.ts.
 *
 * - Logros e hitos (`player.achievement.unlock.*`, con el userId del dueño).
 * - Tu partido (`player.match`): el partido y tus rachas (en marcha y cortadas).
 * - Rachas del equipo (`team.streak`), a las cuentas del club.
 * - TOTW (`totw.player`): sales en el equipo de la semana.
 * - Tu cuenta (`account.update`): vínculo, solicitud rechazada, foto.
 *
 * `group`: las de un mismo grupo se pisan (la racha de 7 pasa a 8, la cortada sustituye a la que
 * estaba en marcha, el último partido sustituye al anterior). Las rachas cortadas no van por push.
 */

/** A dónde lleva tocar la notificación */
export interface PushUrls {
    /** accounts.casemuro.stream */
    accounts: string
    /** la web de un club */
    clubWeb: (club: string) => string
}

/** Una notificación para una cuenta, antes de guardarla */
export interface Draft {
    userId: string
    notification: NotificationBody
    group: string | null
    /** null: no va por push (las rachas cortadas) */
    push: Omit<PushJob, "userId" | "kind"> | null
}

export const INBOX_KEYS = [
    "player.achievement.unlock.*",
    EVENT_KEYS.playerMatch,
    EVENT_KEYS.teamStreak,
    EVENT_KEYS.totwPlayer,
    EVENT_KEYS.accountUpdate,
]

export const clubLabel = (club: string) => club.charAt(0).toUpperCase() + club.slice(1)

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** «Victoria 3-1 contra Rival» */
export function matchTitle(m: IPlayerMatchEvent["match"]): string {
    const word = m.result === "win" ? "✅ Victoria" : m.result === "loose" ? "❌ Derrota" : "🤝 Empate"
    const pens = m.us.penalties != null && m.them.penalties != null ? ` (${m.us.penalties}-${m.them.penalties} pen.)` : ""
    return `${word} ${m.us.goals}-${m.them.goals}${pens} contra ${m.them.name}`
}

/** «2 goles, 1 asistencia · 8.4 · MVP» */
export function matchLine(e: Pick<IPlayerMatchEvent, "goals" | "assists" | "rating" | "mvp">): string {
    const parts: string[] = []
    const ga = [e.goals ? plural(e.goals, "gol", "goles") : "", e.assists ? plural(e.assists, "asistencia", "asistencias") : ""].filter(Boolean)
    if (ga.length) parts.push(ga.join(", "))
    if (e.rating) parts.push(`Nota ${e.rating.toFixed(1)}`)
    if (e.mvp) parts.push("MVP")
    return parts.join(" · ") || "Has jugado"
}

/** Del equipo, dicho del equipo: «4 victorias seguidas» → «lleva 4 victorias seguidas» */
export const teamStreakLine = (club: string, s: Streak) => `El ${clubLabel(club)} lleva ${streakText(s).toLowerCase()}`

function streakDrafts(userIds: string[], club: string, team: boolean, active: Streak[], ended: EndedStreak[], playerId: string | null, url: string): Draft[] {
    const kind = team ? "teamStreak" : "streak"
    const group = (s: Streak) => `${team ? "team-streak" : "streak"}:${s.kind}`
    const out: Draft[] = []
    for (const userId of userIds) {
        for (const s of active) {
            const title = team ? `🔥 ${teamStreakLine(club, s)}` : `🔥 ${streakText(s)}`
            out.push({
                userId, group: group(s),
                notification: { kind, data: { playerId, streak: s, endedAt: null } },
                push: {
                    title, body: team ? "Racha del equipo" : `Tu racha en el ${clubLabel(club)}`, url,
                    tag: `${kind}-${club}-${s.kind}`,
                    merge: { club, label: title },
                },
            })
        }
        for (const s of ended) {
            const { endedAt, ...streak } = s
            out.push({ userId, group: group(s), notification: { kind, data: { playerId, streak, endedAt } }, push: null })
        }
    }
    return out
}

export function draftsFor(club: string, routingKey: string, content: unknown, urls: PushUrls): Draft[] {
    if (!content || typeof content !== "object") return []
    const web = urls.clubWeb(club)
    const player = (id: string, tab?: "achievements" | "form") => `${web}/jugador?id=${encodeURIComponent(id)}${tab ? `&tab=${tab}` : ""}`
    switch (routingKey) {
        case EVENT_KEYS.achievementOneTime:
        case EVENT_KEYS.achievementMilestone: {
            const a = content as IAchievementEventPayload
            if (!a.userId || !a.playerId || !a.achievementId) return []
            const milestone = routingKey === EVENT_KEYS.achievementMilestone
            // Al dueño se le dice el nombre aunque sea oculto: es suyo
            const name = milestone && a.reached ? `${a.name} (${a.reached})` : a.name
            return [{
                userId: a.userId, group: null,
                notification: {
                    kind: "achievement",
                    data: {
                        playerId: a.playerId, playerName: a.playerName, achievementId: a.achievementId, name: a.name, rarity: a.rarity,
                        points: a.points, reached: a.reached ?? null, milestone, category: a.category, icon: a.icon ?? null,
                    },
                },
                push: {
                    title: milestone ? "📈 ¡Nuevo hito!" : "🏆 ¡Logro conseguido!",
                    body: `${name} · +${a.points} pts en el ${clubLabel(club)}`,
                    url: player(a.playerId, "achievements"),
                    tag: `achievement-${club}-${a.achievementId}-${a.reached ?? 0}`,
                    merge: { club, label: name, achievement: true },
                },
            }]
        }
        case EVENT_KEYS.playerMatch: {
            const e = content as IPlayerMatchEvent
            if (!e.userId || !e.playerId || typeof e.match?.matchId !== "number") return []
            const line = matchLine(e)
            const match: Draft = {
                userId: e.userId, group: "match",
                notification: {
                    kind: "match",
                    data: {
                        ...e.match, playerId: e.playerId, playerName: e.playerName,
                        goals: e.goals, assists: e.assists, rating: e.rating, mvp: e.mvp,
                    },
                },
                push: {
                    title: matchTitle(e.match), body: line,
                    url: `${web}/partido?id=${e.match.matchId}&player=${encodeURIComponent(e.playerId)}`,
                    tag: `match-${club}`,
                    merge: { club, label: line },
                },
            }
            return [match, ...streakDrafts([e.userId], club, false, e.streaks?.active ?? [], e.streaks?.ended ?? [], e.playerId, player(e.playerId, "form"))]
        }
        case EVENT_KEYS.teamStreak: {
            const e = content as ITeamStreakEvent
            const userIds = [...new Set((e.userIds ?? []).filter((id) => typeof id === "string" && id))]
            return streakDrafts(userIds, club, true, e.active ?? [], e.ended ?? [], null, `${web}/partidos`)
        }
        case EVENT_KEYS.totwPlayer: {
            const e = content as ITotwPlayerEvent
            if (!e.userId || !e.playerId || !e.weekIso) return []
            return [{
                userId: e.userId, group: null,
                notification: {
                    kind: "totw",
                    data: { playerId: e.playerId, playerName: e.playerName, weekIso: e.weekIso, weekNumber: e.weekNumber, position: e.position, avgRating: e.avgRating },
                },
                push: {
                    title: "⭐ ¡Estás en el equipo de la semana!",
                    body: `Semana ${e.weekNumber} en el ${clubLabel(club)} · media ${e.avgRating.toFixed(1)}`,
                    url: `${web}/totw?semana=${encodeURIComponent(e.weekIso)}`,
                    tag: `totw-${club}-${e.weekIso}`,
                    merge: { club, label: "⭐ Equipo de la semana" },
                },
            }]
        }
        case EVENT_KEYS.accountUpdate: {
            const e = content as IAccountEventPayload
            if (!e.userId || !e.playerId) return []
            const who = e.playerName || "tu jugador"
            const account = `${urls.accounts}/#mi-jugador`
            const make = (group: string, title: string, body: string, url: string, tag: string): Draft[] => [{
                userId: e.userId, group,
                notification: { kind: "account", data: { event: e.kind, playerId: e.playerId, playerName: e.playerName } },
                push: { title, body, url, tag },
            }]
            switch (e.kind) {
                case "linked": return make("account-link", "✅ Cuenta vinculada", `Ya eres ${who}: tus logros y estadísticas cuentan en tu cuenta.`, account, "account-link")
                case "unlinked": return make("account-link", "Cuenta desvinculada", `Tu cuenta ya no está vinculada a ${who}.`, account, "account-link")
                case "linkRejected": return make("account-link", "Solicitud de vínculo rechazada", `No se ha aprobado tu solicitud para ${who}. Si es un error, habla con un admin.`, account, "account-link")
                case "photo": return make("account-photo", "📸 Foto nueva", `Han actualizado la foto de ${who}.`, player(e.playerId), `account-photo-${e.playerId}`)
                default: return []
            }
        }
        default:
            return []
    }
}
