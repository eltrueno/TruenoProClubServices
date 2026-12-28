import { BACKGROUNDS, LEVELS, PLAYER_TITLES, SPECIAL_FRAMES, hasLevel, isUnlocked, type IClubMember, type IMyPlayerStyle, type IPlayerProfile, type Unlock } from "@trueno-proclub-services/shared"

/** Lo que no es de pintar de la bienvenida (/bienvenida): direcciones, buscar tu jugador y las cifras que se enseñan */

/** La bienvenida; `player`: con ese jugador ya elegido; `redirect`: a dónde se vuelve al acabar */
export function welcomePath({ player, redirect }: { player?: string | null; redirect?: string | null } = {}): string {
    const q = new URLSearchParams()
    if (player) q.set("jugador", player)
    if (redirect && redirect !== "/") q.set("redirect", redirect)
    const qs = q.toString()
    return `/bienvenida${qs ? `?${qs}` : ""}`
}
export const isWelcomePath = (path: string) => /^\/bienvenida\/?(?:[?#]|$)/.test(path)

/** Tras iniciar sesión: una cuenta recién creada pasa antes por la bienvenida, que luego sigue a donde iba */
export const afterLogin = (user: { welcomePending?: boolean | null } | null | undefined, target: string): string =>
    user?.welcomePending === true && !isWelcomePath(target) ? welcomePath({ redirect: target }) : target

type Named = Pick<IClubMember, "playerName"> & Partial<Pick<IClubMember, "nameHistory">>
/** Sin tildes, mayúsculas, guiones ni espacios: «Pepe_Gol-9» y «pepegol9» son lo mismo */
export const plainName = (s: string) => s.normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase()
const namesOf = (m: Named) => [m.playerName, ...(m.nameHistory ?? [])].map(plainName).filter(Boolean)

/** Por su nombre de EA, el de ahora o uno de antes. Los que empiezan así, primero */
export function searchPlayers<T extends { member: Named }>(list: readonly T[], query: string): T[] {
    const q = plainName(query)
    if (!q) return [...list]
    const rank = (m: Named) => Math.min(...namesOf(m).map((n) => (n.startsWith(q) ? 0 : n.includes(q) ? 1 : 2)), 2)
    return list.map((item) => ({ item, r: rank(item.member) })).filter((x) => x.r < 2).sort((a, b) => a.r - b.r).map((x) => x.item)
}

/** Los que se llaman como en Twitch o Discord (o casi): se proponen arriba. Como mucho dos */
export function guessPlayers<T extends { member: Named }>(list: readonly T[], names: (string | null | undefined)[]): T[] {
    const mine = [...new Set(names.map((n) => plainName(n ?? "")))].filter((n) => n.length >= 4)
    const score = (m: Named) => Math.max(0, ...namesOf(m).flatMap((n) => mine.map((me) => {
        if (n === me) return 3
        if (n.length < 4) return 0
        return n.includes(me) || me.includes(n) ? 2 : n.length >= 6 && n.slice(0, 6) === me.slice(0, 6) ? 1 : 0
    })))
    return list.map((item) => ({ item, s: score(item.member) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 2).map((x) => x.item)
}

const POSITIONS: Record<string, string> = { goalkeeper: "Portero", defender: "Defensa", midfielder: "Centrocampista", forward: "Delantero" }
export interface PlayerTotals { games: number; goals: number; assists: number; achievements: number; position: string | null }
/** Lo suyo sumando los clubes en los que juega */
export function totalsOf(profiles: Pick<IPlayerProfile, "stats" | "achievements">[]): PlayerTotals {
    const out = { games: 0, goals: 0, assists: 0, achievements: 0 }
    const byPosition = new Map<string, number>()
    for (const p of profiles) {
        out.achievements += p.achievements?.length ?? 0
        for (const s of [...(p.stats?.official ?? []), ...(p.stats?.friendly ?? [])]) {
            const games = Number(s.gamesPlayed) || 0
            out.games += games
            out.goals += Number(s.goals) || 0
            out.assists += Number(s.assists) || 0
            if (s.position) byPosition.set(s.position, (byPosition.get(s.position) ?? 0) + games)
        }
    }
    const top = [...byPosition].sort((a, b) => b[1] - a[1])[0]
    return { ...out, position: top && top[1] > 0 ? POSITIONS[top[0]] ?? null : null }
}

/** Cuántos marcos, fondos y títulos tiene ya para elegir, con lo de todos los clubes */
export function unlockedCounts(mine: Pick<IMyPlayerStyle, "points" | "unlocked" | "subMonths" | "titles">[]) {
    const points = Math.max(0, ...mine.map((m) => m.points))
    const done = new Set(mine.flatMap((m) => m.unlocked))
    const held = mine.find((m) => m.titles?.length)?.titles ?? []
    const has = (x: { unlock: Unlock }) => isUnlocked(x.unlock, points, done, mine.some((m) => !!m.subMonths), held.some((t) => t.current))
    return {
        points,
        frames: LEVELS.filter((l) => hasLevel(points, l.key)).length + SPECIAL_FRAMES.filter(has).length,
        backgrounds: BACKGROUNDS.filter(has).length,
        titles: PLAYER_TITLES.filter(has).length + held.length,
    }
}
