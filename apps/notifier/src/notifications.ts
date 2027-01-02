import {
    ADMIN_REQUESTS_PATH, EVENT_KEYS, LEVELS, MARKET_NOTIFY_EVENTS, achievementPath, casePoints, decimal, isTotmPeriod, isTotmTitle, lastVoteDay, levelRewardsLabel, FIRST_STEPS_ACHIEVEMENT, marketNotificationPath, monthAwardName, raceValue, rewardsLabel, totmName, totmPath, totmTitleName, streakText, titleRankingPath,
    type IMarketNotifyRequest, type INotificationMarket,
    type EndedStreak, type IAccountEventPayload, type IAchievementEventPayload, type ILinkRequestEvent, type IPlayerMatchEvent, type ITeamStreakEvent,
    type ITotmPlayerEvent, type NotificationBody, type Streak,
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
 * - TOTM del derbi (`totm.player`): sales en el once del mes o te llevas un premio de la cara B. De la comunidad: sale uno para los dos clubes.
 * - Tu cuenta (`account.update`): vínculo, solicitud rechazada, foto, nivel nuevo, títulos que ganas o te quitan,
 *   y la votación del jugador del mes (de la comunidad: `community`).
 * - Una solicitud de vinculación (`account.link.request`, `linkRequestDrafts`): a los admins, que los sabe el auth.
 * - El mercado de fichajes (`marketDraft`): no llega por RabbitMQ sino del bot del mercado, por
 *   `POST /inbox/market` (ver index.ts); es de la comunidad, no de un club (`NOTIFY_COMMUNITY`).
 *
 * `group`: las de un mismo grupo se pisan mientras no se leen (la racha de 7 pasa a 8, la cortada
 * sustituye a la que estaba en marcha, el último partido sustituye al anterior). Las rachas cortadas no van por push.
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
    /** las de antes del equipo de la semana (`totw`) se siguen leyendo, pero ya no salen */
    notification: Exclude<NotificationBody, { kind: "totw" }>
    group: string | null
    /** null: no va por push (las rachas cortadas) */
    push: Omit<PushJob, "userId" | "kind"> | null
    /** de todos los clubes, aunque el aviso haya llegado por el de uno: sale en la campana de todas las webs */
    community?: boolean
}

export const INBOX_KEYS = [
    "player.achievement.unlock.*",
    EVENT_KEYS.playerMatch,
    EVENT_KEYS.teamStreak,
    EVENT_KEYS.totmPlayer,
    EVENT_KEYS.accountUpdate,
    EVENT_KEYS.linkRequest,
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
    if (e.rating) parts.push(`Nota ${decimal(e.rating)}`)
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
    const player = (id: string, tab?: "form") => `${web}/jugador?id=${encodeURIComponent(id)}${tab ? `&tab=${tab}` : ""}`
    switch (routingKey) {
        case EVENT_KEYS.achievementOneTime:
        case EVENT_KEYS.achievementMilestone: {
            const a = content as IAchievementEventPayload
            if (!a.userId || !a.playerId || !a.achievementId) return []
            const milestone = routingKey === EVENT_KEYS.achievementMilestone
            // Al dueño se le dice el nombre aunque sea oculto: es suyo
            const name = milestone && a.reached ? `${a.name} (${a.reached})` : a.name
            const rewards = rewardsLabel(a.achievementId)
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
                    body: `${name} · +${casePoints(a.points)} en el ${clubLabel(club)}${rewards && `. Desbloqueas ${rewards}`}`,
                    url: `${web}${achievementPath(a.playerId, a.achievementId)}`,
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
        case EVENT_KEYS.totmPlayer: {
            const { userId, ...data } = content as ITotmPlayerEvent
            if (!userId || !data.playerId || !isTotmPeriod(data.period) || (data.joke && !isTotmTitle(data.joke))) return []
            const url = `${web}${totmPath(data.period)}`, tag = `totm-${data.period}`
            if (data.joke) return [{
                userId, group: null, community: true,
                notification: { kind: "totm", data },
                push: { title: `🃏 Te llevas «${totmTitleName(data.joke, data.period)}»`, body: "Premio de la cara B del TOTM del derbi. El título ya es tuyo, si te atreves a llevarlo.", url, tag },
            }]
            return [{
                userId, group: null, community: true,
                notification: { kind: "totm", data },
                push: {
                    title: data.star ? "⭐ ¡Eres la estrella del derbi!" : `⭐ ¡Estás en el ${totmName(data.period)}!`,
                    body: `${data.star ? `${totmName(data.period)} · media` : "Media"} ${decimal(data.rating)} en los derbis del mes. Ponte su marco y su título.`,
                    url, tag,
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
                case "linked": return make("account-link", "✅ Cuenta vinculada", `Ya eres ${who}. Entra a ponerle marco, fondo y título a tu carta.`, `${urls.accounts}/bienvenida`, "account-link")
                case "unlinked": return make("account-link", "Cuenta desvinculada", `Tu cuenta ya no está vinculada a ${who}.`, account, "account-link")
                case "linkRejected": return make("account-link", "Solicitud de vínculo rechazada", `No se ha aprobado tu solicitud para ${who}. Si es un error, habla con un admin.`, `${urls.accounts}/bienvenida`, "account-link")
                case "hidden": return make("account-link", "🙈 Tu jugador ya no sale en las webs", `${who} deja de aparecer con su nombre y su foto. Puedes volver a salir cuando quieras.`, account, "account-link")
                case "hideRejected": return make("account-link", "Tu jugador sigue visible", `No se ha aprobado ocultar a ${who}. Habla con un admin.`, account, "account-link")
                case "photo": return make("account-photo", "📸 Foto nueva", `Han actualizado la foto de ${who}.`, player(e.playerId), `account-photo-${e.playerId}`)
                case "level": {
                    const level = LEVELS.find((l) => l.key === e.level)
                    if (!level) return []
                    return [{
                        userId: e.userId, group: "account-level",
                        notification: { kind: "account", data: { event: e.kind, playerId: e.playerId, playerName: e.playerName, level: level.key, points: e.points } },
                        push: { title: `⬆️ ¡Nivel ${level.name}!`, body: `Desbloqueas ${levelRewardsLabel(level.key)}.`, url: `${urls.accounts}/perfil`, tag: "account-level" },
                    }]
                }
                case "firstSteps": return make("first-steps", "🎬 ¡Primeros pasos completados!", `Tienes ${rewardsLabel(FIRST_STEPS_ACHIEVEMENT)}. Póntelos.`, `${urls.accounts}/perfil`, "first-steps")
                case "title":
                case "titleLost":
                case "titleWon": {
                    if (!e.title) return []
                    const { race, period, name, value } = e.title
                    const amount = raceValue(race, value)
                    const [title, body, url] = e.kind === "titleLost"
                        ? ["Te han quitado un título", `${e.rival ?? "Otro jugador"} se lleva «${name}» con ${amount}.`, `${web}${titleRankingPath(period, race)}`]
                        : e.kind === "titleWon"
                            ? ["🏆 ¡Título ganado!", `«${name}» es tuyo para siempre, con ${amount}.`, `${urls.accounts}/perfil#titulo`]
                            : ["👑 ¡Tienes un título!", `Te llevas «${name}» con ${amount}. Póntelo en tu perfil.`, `${urls.accounts}/perfil#titulo`]
                    // El mismo grupo en los tres: sin leer, solo queda lo último que ha pasado con ese título
                    return [{
                        userId: e.userId, group: `title-${race}-${period}`,
                        notification: { kind: "account", data: { event: e.kind, playerId: e.playerId, playerName: e.playerName, title: e.title, ...(e.rival ? { rival: e.rival } : {}) } },
                        push: { title, body, url, tag: `title-${club}-${race}-${period}` },
                    }]
                }
                case "voteOpen":
                case "voteWon": {
                    if (!e.month) return []
                    const won = e.kind === "voteWon", votes = e.votes ?? 0
                    return [{
                        userId: e.userId, group: "month-vote", community: true,
                        notification: { kind: "account", data: { event: e.kind, playerId: e.playerId, playerName: e.playerName, month: e.month, ...(won ? { votes } : {}) } },
                        push: {
                            title: won ? `🏅 ¡Eres el ${monthAwardName(e.month)}!` : `🗳️ Vota al ${monthAwardName(e.month)}`,
                            body: won ? `Has ganado con ${plural(votes, "voto", "votos")}. Ponte su marco y su título.` : `Tienes hasta el ${lastVoteDay(e.month)}, incluido.`,
                            url: `${urls.accounts}/${won ? "perfil#marco" : "votar"}`, tag: "month-vote",
                        },
                    }]
                }
                default: return []
            }
        }
        default:
            return []
    }
}

/**
 * Alguien pide vincular su cuenta u ocultar su jugador: a cada admin. De la comunidad (el vínculo vale para todos los clubes). Si la
 * misma cuenta vuelve a pedirlo, el aviso nuevo pisa al anterior.
 */
export function linkRequestDrafts(admins: string[], content: unknown, urls: PushUrls): Draft[] {
    const e = (content ?? {}) as Partial<ILinkRequestEvent>
    if (!e.userId || !e.playerId) return []
    const userName = e.userName || "Alguien", playerName = e.playerName || "un jugador"
    const hide = e.kind === "hide"
    const from = `${hide ? "hide" : "link"}-request`
    return [...new Set(admins)].map((userId) => ({
        userId, group: `${from}:${e.userId}`, community: true,
        notification: { kind: "admin", data: { event: hide ? "hideRequest" : "linkRequest", userName, playerId: e.playerId!, playerName } },
        push: {
            title: hide ? "🙈 Solicitud de ocultar jugador" : "🔗 Solicitud de vinculación",
            body: hide ? `${userName} quiere que ${playerName} no salga en las webs.` : `${userName} dice que es ${playerName}.`,
            url: `${urls.accounts}${ADMIN_REQUESTS_PATH}`, tag: `${from}-${e.userId}`,
        },
    }))
}

// ── El mercado de fichajes (del bot del mercado, por HTTP) ──

const str = (v: unknown, max: number): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null)

/** El cuerpo de `POST /inbox/market`, comprobado (null si no vale) */
export function parseMarketRequest(body: unknown): IMarketNotifyRequest | null {
    const b = (body ?? {}) as Record<string, unknown>
    const discordId = typeof b.discordId === "string" && /^\d{5,20}$/.test(b.discordId) ? b.discordId : null
    const event = MARKET_NOTIFY_EVENTS.find((e) => e === b.event) ?? null
    const listingKind = b.listingKind === "player" || b.listingKind === "team" ? b.listingKind : null
    const listingId = str(b.listingId, 64)
    const title = str(b.title, 80)
    if (!discordId || !event || !listingKind || !listingId || !title) return null
    const url = str(b.url, 300)
    return {
        discordId, event, listingKind, listingId, title,
        who: str(b.who, 80), section: str(b.section, 40),
        // Solo a Discord (el chat o la tarjeta); si no, al mercado de la web
        url: url && /^https:\/\/(?:\w+\.)?discord\.com\//.test(url) ? url : null,
    }
}

/** Qué dice el push de cada cosa del mercado */
export function marketPush(m: INotificationMarket): { title: string; body: string } {
    const t = `«${m.title}»`
    switch (m.event) {
        case "interest": return { title: `💬 ${m.who ?? "Alguien"} quiere hablar contigo`, body: `Por tu anuncio ${t} en el mercado. Tienes un chat privado en Discord.` }
        case "match": return m.listingKind === "player"
            ? { title: "🧑 Un jugador encaja con tu equipo", body: `${t} busca equipo${m.who ? ` (lo publica ${m.who})` : ""}.` }
            : { title: "🛡️ Un equipo busca alguien como tú", body: `${t} busca jugadores${m.who ? ` (lo publica ${m.who})` : ""}.` }
        case "expiring": return { title: "⏳ ¿Sigues buscando?", body: `Tu anuncio ${t} caduca pronto: renuévalo en la web o en Discord.` }
        case "expired": return { title: "🗑️ Tu anuncio ha caducado", body: `${t} se ha quitado del mercado. Puedes publicarlo otra vez cuando quieras.` }
        case "moved": return { title: "📦 Han movido tu anuncio", body: `${t} ahora está en ${m.section ?? "otra sección"}.` }
        case "deleted": return { title: "🛑 Han borrado tu anuncio", body: `Un admin ha quitado ${t} del mercado.` }
    }
}

/**
 * Lo del mercado, para una cuenta. Se pisan: el aviso de caducidad con el «ha caducado», y lo de la
 * moderación de un mismo anuncio. Los interesados y los que encajan, cada uno el suyo.
 */
export function marketDraft(userId: string, r: IMarketNotifyRequest, urls: PushUrls): Draft {
    const data: INotificationMarket = {
        event: r.event, listingId: r.listingId, listingKind: r.listingKind, title: r.title,
        who: r.who ?? null, section: r.section ?? null, url: r.url ?? null,
    }
    const group = r.event === "expiring" || r.event === "expired" ? `market-expiry:${r.listingId}`
        : r.event === "moved" || r.event === "deleted" ? `market-mod:${r.listingId}`
        : null
    return {
        userId, group,
        notification: { kind: "market", data },
        push: { ...marketPush(data), url: data.url ?? `${urls.accounts}${marketNotificationPath(data.event, data.listingId)}`, tag: `market-${r.event}-${r.listingId}` },
    }
}
