import { ACHIEVEMENT_DEFINITIONS } from "./achievements.definitions.js"
import { ACCOUNT_ACHIEVEMENT_DEFINITIONS } from "./achievements.account.js"
import { LEVELS, LEVEL_KEYS, casePoints, levelFor, type FrameKey, type LevelKey, type SpecialFrameKey } from "./levels.js"
import type { AchievementRarity } from "./constants.js"
import type { ISubSpan } from "./types/playerIdentity.js"

/**
 * El aspecto de un jugador, uno para todos los clubes: el marco de su nivel (o uno anterior), un fondo detrás
 * de la foto y un título bajo el nombre. El marco va con el nivel (o se gana con un logro); el fondo y el
 * título los elige la cuenta que tiene vinculado al jugador, en accounts (/perfil).
 */
export const BACKGROUND_KEYS = [
    "stripes", "moustaches", "pitch", "balls", "burst", "lightning", "floodlights", "stainedGlass",
    "flames", "chains", "bus", "gloves", "redCards", "laurel", "snow", "pumpkins",
    "galaxy", "cardTable", "brickWall", "mineirazo", "derby", "grapes",
    "live",
    "spain", "argentina", "brazil", "portugal", "france", "italy", "germany", "england",
    "teamMadrid", "teamBarcelona", "teamAtletico", "teamAthletic", "teamBetis", "teamSevilla", "teamValencia", "teamZaragoza", "teamRayo",
] as const
export type BackgroundKey = (typeof BACKGROUND_KEYS)[number]

/** Con qué se consigue: un nivel, un logro (en cualquiera de los clubes) o ser sub, y solo mientras se es */
export type Unlock = { level: LevelKey } | { achievement: string } | { sub: true }

export interface Background { key: BackgroundKey; name: string; unlock: Unlock; /** los que van juntos al elegir */ group?: "country" | "team" }
const country = (key: BackgroundKey, name: string): Background => ({ key, name, unlock: { level: "bronze" }, group: "country" })
/** Con los colores y sin escudos ni nombres oficiales, que son marcas */
const team = (key: BackgroundKey, name: string): Background => ({ key, name, unlock: { level: "silver" }, group: "team" })
export const BACKGROUNDS: readonly Background[] = [
    { key: "stripes", name: "Rayas", unlock: { level: "bronze" } },
    { key: "moustaches", name: "Bigotes", unlock: { level: "bronze" } },
    { key: "pitch", name: "Césped", unlock: { level: "silver" } },
    { key: "balls", name: "Balones", unlock: { level: "silver" } },
    { key: "burst", name: "Destello", unlock: { level: "gold" } },
    { key: "lightning", name: "Rayitos", unlock: { level: "gold" } },
    { key: "floodlights", name: "Focos", unlock: { level: "elite" } },
    { key: "stainedGlass", name: "Vidriera", unlock: { level: "legend" } },
    { key: "flames", name: "Llamas", unlock: { achievement: "scoringStreak10_achievement" } },
    { key: "chains", name: "Cadenas", unlock: { achievement: "cleanSheetSaves_achievement" } },
    { key: "bus", name: "Cholismo", unlock: { achievement: "haramball_achievement" } },
    { key: "gloves", name: "Guantes", unlock: { achievement: "gkGoal_achievement" } },
    { key: "redCards", name: "Rojas", unlock: { achievement: "goalAndRedCard_achievement" } },
    { key: "laurel", name: "Laurel", unlock: { achievement: "unbeatenStreak30_achievement" } },
    { key: "snow", name: "Nieve", unlock: { achievement: "christmas_achievement" } },
    { key: "pumpkins", name: "Calabazas", unlock: { achievement: "halloween_achievement" } },
    { key: "galaxy", name: "Galaxia", unlock: { achievement: "50motm_achievement" } },
    { key: "cardTable", name: "Tapete", unlock: { achievement: "1poker_achievement" } },
    { key: "brickWall", name: "El muro", unlock: { achievement: "50cleanSheet_achievement" } },
    { key: "mineirazo", name: "Mineirazo", unlock: { achievement: "lossBy7_achievement" } },
    { key: "derby", name: "Derbi", unlock: { achievement: "derbyWins5_achievement" } },
    { key: "grapes", name: "Uvas", unlock: { achievement: "newYear_achievement" } },
    { key: "live", name: "Directo", unlock: { sub: true } },
    country("spain", "España"), country("argentina", "Argentina"), country("brazil", "Brasil"), country("portugal", "Portugal"),
    country("france", "Francia"), country("italy", "Italia"), country("germany", "Alemania"), country("england", "Inglaterra"),
    team("teamMadrid", "Merengue"), team("teamBarcelona", "Culé"), team("teamAtletico", "Colchonero"), team("teamAthletic", "León"),
    team("teamBetis", "Bético"), team("teamSevilla", "Sevillista"), team("teamValencia", "Che"), team("teamZaragoza", "Maño"), team("teamRayo", "Franjirrojo"),
]

/** Marcos que se ganan con un logro, tengas el nivel que tengas. El nivel se sigue viendo en el escudo */
export interface SpecialFrame { key: SpecialFrameKey; name: string; unlock: { achievement: string } }
export const SPECIAL_FRAMES: readonly SpecialFrame[] = [
    { key: "wreath", name: "Laurel", unlock: { achievement: "unbeatenStreak30_achievement" } },
    { key: "ice", name: "Hielo", unlock: { achievement: "global_1000games" } },
    { key: "barbedWire", name: "Alambrada", unlock: { achievement: "20redCard_achievement" } },
]
export const specialFrameOf = (key: string | null | undefined): SpecialFrame | null => SPECIAL_FRAMES.find((f) => f.key === key) ?? null
export const frameName = (key: FrameKey): string => specialFrameOf(key)?.name ?? LEVELS.find((l) => l.key === key)!.name

/** Título que da cada logro; su clave es el id del logro */
const TITLES: Record<string, string> = {
    "1save_achievement": "CaseMuro",
    "100match_achievement": "Centenario",
    "250match_achievement": "Eterno",
    "500match_achievement": "One Club Man",
    "100win_achievement": "Ganador nato",
    "winStreak10_achievement": "Imparable",
    "unbeatenStreak30_achievement": "Invencible",
    "debutGoal_achievement": "El Niño Maravilla",
    "scoringStreak5_achievement": "Enchufado",
    "scoringStreak10_achievement": "On fire",
    "100goal_achievement": "Killer",
    "250goal_achievement": "Máquina de goles",
    "1poker_achievement": "As de la manga",
    "3assistsMatch_achievement": "Repartidor",
    "100assist_achievement": "El socio de todos",
    "tripleTriple_achievement": "Triple triple",
    "hattrickMotm_achievement": "Siuuu",
    "50motm_achievement": "Galáctico",
    "10savesMatch_achievement": "San Iker",
    "cleanSheetSaves_achievement": "Cerrojo",
    "50cleanSheet_achievement": "Candado",
    "10tacklesMatch_achievement": "Segador",
    "defenderHattrick_achievement": "Central con gol",
    "gkGoal_achievement": "Portero goleador",
    "metronome_achievement": "Tiki taka",
    "positionsScored_achievement": "Todoterreno",
    "haramball_achievement": "Haramball",
    "lossBy7_achievement": "Yo estuve allí",
    "derbyWins5_achievement": "Rey del derbi",
    "1redCard_achievement": "Leñero",
    "5redCard_achievement": "Carnicero",
    "20redCard_achievement": "Casesino",
    "goalAndRedCard_achievement": "Zidane en Berlín",
    "ghost_achievement": "El fantasma",
    "shotsWithoutGoal_achievement": "Chupón",
    "dayMatches20_achievement": "Vicio",
    "newYear_achievement": "Campanero",
    "account_sub": "Socio",
    "account_subHighTier": "Socio de oro",
    "account_age730": "De toda la vida",
    "global_2clubs": "Doble agente",
    "global_500games": "Veterano",
    "global_1000games": "Inmortal",
    "collection_25": "Coleccionista",
    "collection_100": "Lo tiene todo",
}

const achievements = new Map([...ACHIEVEMENT_DEFINITIONS, ...ACCOUNT_ACHIEVEMENT_DEFINITIONS].map((d) => [d._id, d]))

export interface PlayerTitle { key: string; name: string; unlock: Unlock; rarity: AchievementRarity }
/** El único que cambia solo: lleva los meses («Sub · 7 meses»), que pone lookOf */
export const SUB_TITLE: PlayerTitle = { key: "sub", name: "Sub", unlock: { sub: true }, rarity: "epic" }
export const subTitleName = (months: number) => `Sub · ${months} ${months === 1 ? "mes" : "meses"}`
export const PLAYER_TITLES: readonly PlayerTitle[] = [SUB_TITLE, ...Object.entries(TITLES).map(([key, name]) =>
    ({ key, name, unlock: { achievement: key }, rarity: achievements.get(key)?.rarity ?? "common" }))]

export const backgroundOf = (key: string | null | undefined): Background | null => BACKGROUNDS.find((b) => b.key === key) ?? null
export const titleOf = (key: string | null | undefined): PlayerTitle | null => PLAYER_TITLES.find((t) => t.key === key) ?? null

/** Lo que se ve; null: el marco de su nivel, sin fondo o sin título */
export interface IPlayerStyle {
    frame: FrameKey | null
    background: BackgroundKey | null
    title: string | null
}
export const NO_STYLE: IPlayerStyle = { frame: null, background: null, title: null }

/** Lo elegido, sin lo de sub si ya no lo es. Es lo que da el api: ver shownStyle */
export interface IShownStyle extends IPlayerStyle {
    /** los meses que lleva, si se ha puesto el título de sub */
    subMonths?: number
}

/** `GET` y `PATCH /members/me/style`: lo elegido y con qué se puede elegir */
export interface IMyPlayerStyle {
    playerId: string
    /** su nombre y su foto en este club; null si no juega aquí */
    playerName: string | null
    imageUrl: string | null
    /** CasePuntos de todos los clubes y de la cuenta */
    points: number
    /** logros de este club y de la cuenta que ya tiene, de los que dan algo */
    unlocked: string[]
    /** meses que lleva de sub; null si ahora no lo es */
    subMonths?: number | null
    style: IPlayerStyle
}

/**
 * Los meses que lleva alguien de sub, contando el que corre; null si ahora no lo es (o si ha retirado el permiso
 * de Twitch, que ya no se puede saber). Twitch no los da: el worker apunta desde cuándo lo ve y los días de antes.
 */
export function subMonths(sub: ISubSpan | null | undefined, userId: string | null | undefined, now = Date.now()): number | null {
    if (!sub?.since || !userId || sub.userId !== userId) return null
    const days = (sub.days || 0) + Math.max(0, now - new Date(sub.since).getTime()) / 86_400_000
    return Math.floor(days / (365.25 / 12)) + 1
}

/** De menos a más: 0, el primer nivel */
export const levelRank = (key: LevelKey) => LEVEL_KEYS.indexOf(key)
export const hasLevel = (points: number, key: LevelKey): boolean => levelRank(levelFor(points).key) >= levelRank(key)
export const isUnlocked = (unlock: Unlock, points: number, unlocked: ReadonlySet<string>, isSub = false): boolean =>
    "level" in unlock ? hasLevel(points, unlock.level) : "sub" in unlock ? isSub : unlocked.has(unlock.achievement)

/** Si depende de un logro oculto: sin tenerlo, no se dice ni cómo se llama ni cómo se consigue */
export const isSecretUnlock = (unlock: Unlock): boolean => "achievement" in unlock && !!achievements.get(unlock.achievement)?.hidden

/** Qué le falta para tenerlo: «Nivel Oro: te faltan 40 CasePuntos», «Logro On fire: marca en 10 partidos seguidos» */
export function unlockHint(unlock: Unlock, points: number): string {
    if ("level" in unlock) {
        const level = LEVELS[levelRank(unlock.level)]!
        return `Nivel ${level.name}: te faltan ${casePoints(Math.max(0, level.min - points))}`
    }
    if ("sub" in unlock) return "Para subs del canal, mientras lo seas"
    if (isSecretUnlock(unlock)) return "Se consigue con un logro oculto"
    const def = achievements.get(unlock.achievement)
    if (!def?.description) return "Se consigue con un logro"
    return `Logro «${def.name}»: ${def.description.charAt(0).toLowerCase()}${def.description.slice(1)}`
}

/** «a, b y c» */
const listed = (parts: (string | false | null | undefined)[]): string => {
    const list = parts.filter((p): p is string => !!p)
    return list.length > 1 ? `${list.slice(0, -1).join(", ")} y ${list.at(-1)}` : list[0] ?? ""
}

/** «el fondo «Llamas» y el título «On fire»»: lo que da un logro; "" si no da nada */
export function rewardsLabel(achievementId: string): string {
    const gives = (x: { unlock: Unlock }) => "achievement" in x.unlock && x.unlock.achievement === achievementId
    const [frame, background, title] = [SPECIAL_FRAMES.find(gives), BACKGROUNDS.find(gives), PLAYER_TITLES.find(gives)]
    return listed([frame && `el marco «${frame.name}»`, background && `el fondo «${background.name}»`, title && `el título «${title.name}»`])
}

/** «el marco Oro y los fondos «Destello» y «Rayitos»»: lo que trae llegar a un nivel */
export function levelRewardsLabel(key: LevelKey): string {
    const mine = BACKGROUNDS.filter((b) => "level" in b.unlock && b.unlock.level === key)
    const names = mine.filter((b) => !b.group).map((b) => `«${b.name}»`)
    return listed([
        `el marco ${LEVELS[levelRank(key)]!.name}`,
        names.length > 1 ? `los fondos ${names.join(" y ")}` : names.length ? `el fondo ${names[0]}` : "",
        mine.some((b) => b.group === "country") && "los de países",
        mine.some((b) => b.group === "team") && "los de equipos",
    ])
}

/** Cómo se consigue, dicho a cualquiera: «Nivel Oro (300 CasePuntos)», «Logro «On fire»: marca en 10 partidos seguidos» */
export function unlockLabel(unlock: Unlock): string {
    if (!("level" in unlock)) return unlockHint(unlock, 0)
    const level = LEVELS[levelRank(unlock.level)]!
    return `Nivel ${level.name} (${casePoints(level.min)})`
}

const isLevel = (key: string): key is LevelKey => LEVEL_KEYS.includes(key as LevelKey)
/** El marco que lleva: el elegido si es de un logro o aún le llega el nivel, o el de su nivel */
export const frameFor = (points: number, chosen?: FrameKey | null): FrameKey =>
    chosen && (isLevel(chosen) ? hasLevel(points, chosen) : specialFrameOf(chosen)) ? chosen : levelFor(points).key

/** Lo que se pinta de alguien: el marco ya resuelto, y el fondo y el título si los tiene puestos */
export interface PlayerLook { frame: FrameKey; background: BackgroundKey | null; title: PlayerTitle | null }
export const lookOf = (points: number, style?: IShownStyle | null): PlayerLook => {
    const title = titleOf(style?.title)
    const dated = title?.key === SUB_TITLE.key ? (style?.subMonths ? { ...title, name: subTitleName(style.subMonths) } : null) : title
    return { frame: frameFor(points, style?.frame), background: backgroundOf(style?.background)?.key ?? null, title: dated }
}

const own = <K extends string>(list: readonly { key: K }[], v: unknown): v is K => list.some((x) => x.key === v)
/** Lo guardado, sin nada que ya no exista */
export const cleanStyle = (s: Partial<Record<keyof IPlayerStyle, unknown>> | null | undefined): IPlayerStyle => ({
    frame: own(LEVELS, s?.frame) || own(SPECIAL_FRAMES, s?.frame) ? s!.frame as FrameKey : null,
    background: own(BACKGROUNDS, s?.background) ? s.background : null,
    title: own(PLAYER_TITLES, s?.title) ? s.title : null,
})

/**
 * Lo que se enseña de lo que tiene elegido. Lo de sub solo sale mientras lo es (`months`, de subMonths): lo
 * guardado no se toca, así que si vuelve a serlo, vuelve solo.
 */
export function shownStyle(style: IPlayerStyle, months: number | null): IShownStyle {
    const forSubs = (x: { unlock: Unlock } | null) => !!x && "sub" in x.unlock
    return {
        frame: style.frame,
        background: !months && forSubs(backgroundOf(style.background)) ? null : style.background,
        title: !months && forSubs(titleOf(style.title)) ? null : style.title,
        ...(months && style.title === SUB_TITLE.key ? { subMonths: months } : {}),
    }
}
