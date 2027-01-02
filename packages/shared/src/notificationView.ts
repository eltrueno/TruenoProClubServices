import { FIRST_STEPS_ACHIEVEMENT } from "./firstSteps.js"
import { ACHIEVEMENT_RARITY_LABELS, type AchievementRarity } from "./constants.js"
import { decimal } from "./format.js"
import { LEVELS, casePoints } from "./levels.js"
import { achievementIcon } from "./achievementIcons.js"
import { levelRewardsLabel, rewardsLabel } from "./playerStyle.js"
import { endedText, streakText, type StreakKind } from "./streaks.js"
import { lastVoteDay, monthAwardName } from "./monthAward.js"
import { MONTH_AWARD, periodName, raceValue, titleRankingPath } from "./titles.js"
import { totmName, totmPath, totmTitleName } from "./totm.js"
import type { AccountEventKind } from "./types/events.js"
import type { INotification, MarketNotifyEvent } from "./types/notification.js"

/**
 * Cómo se cuenta una notificación: icono, de qué es, qué ha pasado, el detalle y a dónde lleva. Lo usan
 * la campana de las webs de los clubes (BellItem) y el historial de la cuenta (accounts › /notificaciones),
 * para que digan lo mismo. Los colores (`tone`) los pone cada web con sus clases.
 */

export type NotificationTone = AchievementRarity | "win" | "loss" | "neutral" | "off" | "account" | "chat" | "fit" | "warning" | "star" | "live" | `streak-${StreakKind}`

export interface NotificationView {
    /** el dibujo (SVG 24×24, relleno): `svg` es el interior ya hecho; `path`, un solo trazo */
    icon: { svg: string | null; path: string | null }
    tone: NotificationTone
    /** de qué es, en pequeño: «Logro», «Tu partido»… */
    tag: string
    title: string
    /** la rareza, en los logros (va delante de `sub`, de su color) */
    rarity: AchievementRarity | null
    rarityLabel: string | null
    sub: string
    href: string
    /** fuera de las webs de la comunidad (Discord): en otra pestaña */
    external: boolean
    /** algo que se ha acabado: el icono, tachado */
    ended: boolean
}

export interface NotificationViewContext {
    /** nombre del club de la notificación */
    clubName: string
    /** origen de la web de ese club, sin barra al final («» si ya se está en ella) */
    clubWeb: string
    /** origen de la web de la cuenta, sin barra al final («» si ya se está en ella) */
    accounts: string
    /** La web del mercado. Sin ella, por accounts (su /mercado lleva allí) */
    market?: string
    /** decir también cuándo («hoy», «hace 3 días»); no, si ya va por días */
    when?: boolean
    now?: number
}

/** Iconos (heroicons, sólido) */
const BOLT = "M14.615 1.595a.75.75 0 0 1 .359.852L12.982 9.75h7.268a.75.75 0 0 1 .548 1.262l-10.5 11.25a.75.75 0 0 1-1.272-.71l1.992-7.302H3.75a.75.75 0 0 1-.548-1.262l10.5-11.25a.75.75 0 0 1 .913-.143Z"
const PATH = {
    check: "M2.25 12c0-5.385 4.365-9.75 9.75-9.75s9.75 4.365 9.75 9.75-4.365 9.75-9.75 9.75S2.25 17.385 2.25 12Zm13.36-1.814a.75.75 0 1 0-1.22-.872l-3.236 4.53L9.53 12.22a.75.75 0 0 0-1.06 1.06l2.25 2.25a.75.75 0 0 0 1.14-.094l3.75-5.25Z",
    cross: "M12 2.25c-5.385 0-9.75 4.365-9.75 9.75s4.365 9.75 9.75 9.75 9.75-4.365 9.75-9.75S17.385 2.25 12 2.25Zm-1.72 6.97a.75.75 0 1 0-1.06 1.06L10.94 12l-1.72 1.72a.75.75 0 1 0 1.06 1.06L12 13.06l1.72 1.72a.75.75 0 1 0 1.06-1.06L13.06 12l1.72-1.72a.75.75 0 1 0-1.06-1.06L12 10.94l-1.72-1.72Z",
    tie: "M12 2.25c-5.385 0-9.75 4.365-9.75 9.75s4.365 9.75 9.75 9.75 9.75-4.365 9.75-9.75S17.385 2.25 12 2.25ZM7.5 10.5a.75.75 0 0 0 0 1.5h9a.75.75 0 0 0 0-1.5h-9Zm0 3a.75.75 0 0 0 0 1.5h9a.75.75 0 0 0 0-1.5h-9Z",
    star: "M10.788 3.21c.448-1.077 1.976-1.077 2.424 0l2.082 5.006 5.404.434c1.164.093 1.636 1.545.749 2.305l-4.117 3.527 1.257 5.273c.271 1.136-.964 2.033-1.96 1.425L12 18.354 7.373 21.18c-.996.608-2.231-.29-1.96-1.425l1.257-5.273-4.117-3.527c-.887-.76-.415-2.212.749-2.305l5.404-.434 2.082-5.005Z",
    chat: "M4.804 21.644A6.707 6.707 0 0 0 6 21.75a6.721 6.721 0 0 0 3.583-1.029c.774.182 1.584.279 2.417.279 5.322 0 9.75-3.97 9.75-9 0-5.03-4.428-9-9.75-9s-9.75 3.97-9.75 9c0 2.409 1.025 4.587 2.674 6.192.232.226.277.428.254.543a3.73 3.73 0 0 1-.814 1.686.75.75 0 0 0 .44 1.223ZM8.25 10.875a1.125 1.125 0 1 0 0 2.25 1.125 1.125 0 0 0 0-2.25ZM10.875 12a1.125 1.125 0 1 1 2.25 0 1.125 1.125 0 0 1-2.25 0Zm4.875-1.125a1.125 1.125 0 1 0 0 2.25 1.125 1.125 0 0 0 0-2.25Z",
    clock: "M12 2.25c-5.385 0-9.75 4.365-9.75 9.75s4.365 9.75 9.75 9.75 9.75-4.365 9.75-9.75S17.385 2.25 12 2.25ZM12.75 6a.75.75 0 0 0-1.5 0v6c0 .414.336.75.75.75h4.5a.75.75 0 0 0 0-1.5h-3.75V6Z",
    sparkle: "M9 4.5a.75.75 0 0 1 .721.544l.813 2.846a3.75 3.75 0 0 0 2.576 2.576l2.846.813a.75.75 0 0 1 0 1.442l-2.846.813a3.75 3.75 0 0 0-2.576 2.576l-.813 2.846a.75.75 0 0 1-1.442 0l-.813-2.846a3.75 3.75 0 0 0-2.576-2.576l-2.846-.813a.75.75 0 0 1 0-1.442l2.846-.813A3.75 3.75 0 0 0 7.466 7.89l.813-2.846A.75.75 0 0 1 9 4.5Z",
    live: "M4.5 4.5a3 3 0 0 0-3 3v9a3 3 0 0 0 3 3h8.25a3 3 0 0 0 3-3v-9a3 3 0 0 0-3-3H4.5ZM19.94 18.75l-2.69-2.69V7.94l2.69-2.69c.944-.945 2.56-.276 2.56 1.06v11.38c0 1.336-1.616 2.005-2.56 1.06Z",
    user: "M7.5 6a4.5 4.5 0 1 1 9 0 4.5 4.5 0 0 1-9 0ZM3.751 20.105a8.25 8.25 0 0 1 16.498 0 .75.75 0 0 1-.437.695A18.683 18.683 0 0 1 12 22.5c-2.786 0-5.433-.608-7.812-1.7a.75.75 0 0 1-.437-.695Z",
}
const STREAK_PATH: Record<StreakKind, string> = {
    wins: "M12.963 2.286a.75.75 0 0 0-1.071-.136 9.742 9.742 0 0 0-3.539 6.176 7.547 7.547 0 0 1-1.705-1.715.75.75 0 0 0-1.152-.082A9 9 0 1 0 15.68 4.534a7.46 7.46 0 0 1-2.717-2.248ZM15.75 14.25a3.75 3.75 0 1 1-7.313-1.172c.628.465 1.35.81 2.133 1a5.99 5.99 0 0 1 1.925-3.546 3.75 3.75 0 0 1 3.255 3.718Z",
    unbeaten: "M12.516 2.17a.75.75 0 0 0-1.032 0 11.209 11.209 0 0 1-7.877 3.08.75.75 0 0 0-.722.515A12.74 12.74 0 0 0 2.25 9.75c0 5.942 4.064 10.933 9.563 12.348a.749.749 0 0 0 .374 0c5.499-1.415 9.563-6.406 9.563-12.348 0-1.39-.223-2.73-.635-3.985a.75.75 0 0 0-.722-.516l-.143.001c-2.996 0-5.717-1.17-7.734-3.08Z",
    scoring: BOLT,
    involved: BOLT,
    mvp: PATH.star,
}
const RESULT = {
    win: { word: "Victoria", path: PATH.check, tone: "win" },
    loose: { word: "Derrota", path: PATH.cross, tone: "loss" },
    tie: { word: "Empate", path: PATH.tie, tone: "neutral" },
} as const
const ACCOUNT_TEXT: Record<AccountEventKind, string> = {
    linked: "Cuenta vinculada",
    unlinked: "Cuenta desvinculada",
    linkRejected: "Solicitud de vínculo rechazada",
    hidden: "Tu jugador ya no sale en las webs",
    hideRejected: "Tu jugador sigue visible",
    photo: "Foto nueva",
    firstSteps: "Primeros pasos completados",
    level: "Has subido de nivel",
    title: "Tienes un título nuevo",
    titleLost: "Te han quitado un título",
    titleWon: "Has ganado un título",
    voteOpen: "Vota al jugador del mes",
    voteWon: "Eres el jugador del mes",
}
const MARKET: Record<MarketNotifyEvent, { path: string; tone: NotificationTone; text: (who: string | null) => string }> = {
    interest: { path: PATH.chat, tone: "chat", text: (who) => `${who ?? "Alguien"} quiere hablar contigo` },
    match: { path: PATH.sparkle, tone: "fit", text: () => "Un anuncio encaja con el tuyo" },
    expiring: { path: PATH.clock, tone: "warning", text: () => "¿Sigues buscando? Tu anuncio caduca pronto" },
    expired: { path: PATH.clock, tone: "off", text: () => "Tu anuncio ha caducado" },
    moved: { path: PATH.tie, tone: "neutral", text: () => "Han movido tu anuncio" },
    deleted: { path: PATH.cross, tone: "loss", text: () => "Han borrado tu anuncio" },
}

const dayMonth = (ms: number) => new Date(ms).toLocaleDateString("es-ES", { day: "numeric", month: "short" })
function ago(iso: string, now: number): string {
    const ms = new Date(iso).getTime()
    // Por días del calendario: lo de anoche es «ayer», aunque no hayan pasado 24 horas
    const d = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(ms).setHours(0, 0, 0, 0)) / 86_400_000)
    if (d < 1) return "hoy"
    if (d === 1) return "ayer"
    if (d < 30) return `hace ${d} días`
    return dayMonth(ms)
}
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** La ficha de un jugador en la pestaña de logros, en ese logro (baja hasta él y lo resalta) */
export const achievementPath = (playerId: string, achievementId: string) =>
    `/jugador?id=${encodeURIComponent(playerId)}&tab=achievements&logro=${encodeURIComponent(achievementId)}`

/** Las solicitudes de vinculación, en el panel admin de la web de la cuenta */
export const ADMIN_REQUESTS_PATH = "/admin?tab=solicitudes"

/** Un anuncio del mercado, por accounts (su /mercado lleva a la web del mercado, que lo abre entero) */
export const marketListingPath = (listingId: string) => `/mercado?anuncio=${encodeURIComponent(listingId)}`

/** A dónde lleva algo del mercado: el chat o la tarjeta en Discord, el anuncio o, si ya no está, el mercado */
export const marketNotificationPath = (event: MarketNotifyEvent, listingId: string) =>
    (event === "expired" || event === "deleted" ? "/mercado" : marketListingPath(listingId))

export function notificationView(i: INotification, ctx: NotificationViewContext): NotificationView {
    const now = ctx.now ?? Date.now()
    const player = (id: string, tab?: string) => `${ctx.clubWeb}/jugador?id=${encodeURIComponent(id)}${tab ? `&tab=${tab}` : ""}`
    const when = ctx.when === false ? [] : [ago(i.createdAt, now)]
    const base = { rarity: null, rarityLabel: null, external: false, ended: false }
    switch (i.kind) {
        case "achievement": {
            const a = i.data
            // Sin categoría ni icono (no debería pasar), una estrella
            const pair = a.category || a.icon ? achievementIcon({ category: a.category!, icon: a.icon ?? undefined }) : null
            return {
                ...base,
                icon: pair ? { svg: pair.solid, path: null } : { svg: null, path: PATH.star },
                tone: a.rarity,
                tag: a.milestone ? "Hito" : "Logro",
                title: a.reached ? `${a.name} · ${a.reached}` : a.name,
                rarity: a.rarity,
                rarityLabel: ACHIEVEMENT_RARITY_LABELS[a.rarity],
                sub: [`+${casePoints(a.points)}`, ...(rewardsLabel(a.achievementId) ? [`Desbloqueas ${rewardsLabel(a.achievementId)}`] : []), ...when].join(" · "),
                href: `${ctx.clubWeb}${achievementPath(a.playerId, a.achievementId)}`,
            }
        }
        case "streak":
        case "teamStreak": {
            const { streak, endedAt, playerId } = i.data
            const team = i.kind === "teamStreak"
            return {
                ...base,
                icon: { svg: null, path: STREAK_PATH[streak.kind] },
                tone: endedAt ? "off" : `streak-${streak.kind}`,
                tag: team ? ctx.clubName : "Tu racha",
                title: endedAt ? endedText(streak) : streakText(streak),
                sub: endedAt ? `Se cortó el ${dayMonth(endedAt * 1000)}` : `Desde el ${dayMonth(streak.since * 1000)}`,
                href: team || !playerId ? `${ctx.clubWeb}/partidos` : player(playerId, "form"),
                ended: !!endedAt,
            }
        }
        case "match": {
            const m = i.data
            const r = RESULT[m.result]
            const line = [
                [m.goals ? plural(m.goals, "gol", "goles") : "", m.assists ? plural(m.assists, "asistencia", "asistencias") : ""].filter(Boolean).join(", "),
                m.rating ? `Nota ${decimal(m.rating)}` : "",
                m.mvp ? "MVP" : "",
            ].filter(Boolean)
            return {
                ...base,
                icon: { svg: null, path: r.path },
                tone: r.tone,
                tag: "Tu partido",
                title: `${r.word} ${m.us.goals}-${m.them.goals} contra ${m.them.name}`,
                sub: [...line, ...when].join(" · "),
                href: `${ctx.clubWeb}/partido?id=${m.matchId}&player=${encodeURIComponent(m.playerId)}`,
            }
        }
        case "totm": {
            const t = i.data
            return {
                ...base,
                icon: { svg: null, path: PATH.star },
                tone: "star",
                tag: "TOTM del derbi",
                title: t.joke ? `Te llevas «${totmTitleName(t.joke, t.period)}»` : t.star ? `¡Eres la estrella del derbi de ${periodName(t.period).split(" ")[0]}!` : `¡Estás en el ${totmName(t.period)}!`,
                sub: [t.joke ? "Premio de la cara B. El título ya es tuyo, si te atreves a llevarlo" : `Nota media ${decimal(t.rating)}. Ponte su marco y su título`, ...when].join(" · "),
                href: `${ctx.clubWeb}${totmPath(t.period)}`,
            }
        }
        // De cuando era semanal: ya no hay página de cada semana
        case "totw": {
            const t = i.data
            return {
                ...base,
                icon: { svg: null, path: PATH.star },
                tone: "star",
                tag: "Equipo de la semana",
                title: "¡Estás en el TOTW!",
                sub: `Semana ${t.weekNumber} · media ${decimal(t.avgRating)}`,
                href: `${ctx.clubWeb}${totmPath()}`,
            }
        }
        case "account": {
            const a = i.data
            const level = a.event === "level" ? LEVELS.find((l) => l.key === a.level) : undefined
            if (level) {
                return {
                    ...base,
                    icon: { svg: null, path: PATH.sparkle },
                    tone: "star",
                    tag: "Nivel nuevo",
                    title: `¡Ya eres nivel ${level.name}!`,
                    sub: [`Desbloqueas ${levelRewardsLabel(level.key)}`, ...when].join(" · "),
                    href: `${ctx.accounts}/perfil`,
                }
            }
            if (a.event === "firstSteps") {
                return {
                    ...base,
                    icon: { svg: null, path: PATH.star },
                    tone: "star",
                    tag: "Primeros pasos",
                    title: "¡Primeros pasos completados!",
                    sub: [`Tienes ${rewardsLabel(FIRST_STEPS_ACHIEVEMENT)}. Póntelos`, ...when].join(" · "),
                    href: `${ctx.accounts}/perfil`,
                }
            }
            if (a.title) {
                const { race, period, name, value } = a.title
                const amount = raceValue(race, value)
                const lost = a.event === "titleLost"
                return {
                    ...base,
                    icon: { svg: null, path: PATH.star },
                    tone: lost ? "off" : "star",
                    tag: "Título",
                    title: lost ? `Te han quitado «${name}»` : a.event === "titleWon" ? `¡Has ganado «${name}»!` : `¡Te llevas «${name}»!`,
                    sub: [lost ? `${a.rival ?? "Otro jugador"} lleva ${amount}` : a.event === "titleWon" ? `Con ${amount}. Es tuyo para siempre` : `Con ${amount}. Póntelo en tu perfil`, ...when].join(" · "),
                    href: lost ? `${ctx.clubWeb}${titleRankingPath(period, race)}` : `${ctx.accounts}/perfil#titulo`,
                    ended: lost,
                }
            }
            if (a.month) {
                const won = a.event === "voteWon", votes = a.votes ?? 0
                return {
                    ...base,
                    icon: { svg: null, path: PATH.star },
                    tone: "star",
                    tag: MONTH_AWARD.name,
                    title: won ? `¡Eres el ${monthAwardName(a.month)}!` : `Vota al ${monthAwardName(a.month)}`,
                    sub: [won ? `Con ${plural(votes, "voto", "votos")}. Ponte su marco y su título` : `Hasta el ${lastVoteDay(a.month)}, incluido`, ...when].join(" · "),
                    href: won ? `${ctx.accounts}/perfil#marco` : `${ctx.accounts}/votar`,
                }
            }
            return {
                ...base,
                icon: { svg: null, path: PATH.user },
                tone: "account",
                tag: "Tu cuenta",
                title: ACCOUNT_TEXT[a.event] ?? "Tu cuenta",
                sub: [a.playerName, ...when].join(" · "),
                href: a.event === "photo" ? player(a.playerId) : `${ctx.accounts}${["unlinked", "hidden", "hideRejected"].includes(a.event) ? "/#mi-jugador" : "/bienvenida"}`,
            }
        }
        case "market": {
            const m = i.data
            const look = MARKET[m.event] ?? MARKET.match
            const detail = m.event === "match"
                ? `${m.listingKind === "player" ? "Jugador" : "Equipo"}: ${m.title}`
                : m.event === "moved" && m.section ? `${m.title} → ${m.section}` : m.title
            return {
                ...base,
                icon: { svg: null, path: look.path },
                tone: look.tone,
                tag: "Mercado de fichajes",
                title: look.text(m.who),
                sub: [detail, ...when].join(" · "),
                href: m.url ?? (ctx.market ? `${ctx.market}${marketNotificationPath(m.event, m.listingId).replace("/mercado", "/")}` : `${ctx.accounts}${marketNotificationPath(m.event, m.listingId)}`),
                external: !!m.url,
                ended: m.event === "expired" || m.event === "deleted",
            }
        }
        case "admin": {
            const a = i.data
            return {
                ...base,
                icon: { svg: null, path: PATH.user },
                tone: "warning",
                tag: "Admin",
                title: a.event === "hideRequest" ? `${a.userName} quiere ocultar a ${a.playerName}` : `${a.userName} dice que es ${a.playerName}`,
                sub: [a.event === "hideRequest" ? "Solicitud de no salir en las webs" : "Solicitud de vinculación por revisar", ...when].join(" · "),
                href: `${ctx.accounts}${ADMIN_REQUESTS_PATH}`,
            }
        }
        case "stream": {
            const s = i.data
            return {
                ...base,
                icon: { svg: null, path: PATH.live },
                tone: "live",
                tag: "Twitch",
                title: `${s.name} ha empezado directo`,
                sub: [s.title, ...when].filter(Boolean).join(" · "),
                href: s.url,
                external: true,
            }
        }
    }
}
