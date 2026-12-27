import { ACHIEVEMENT_DEFINITIONS } from "./achievements.definitions.js"
import { ACCOUNT_ACHIEVEMENT_DEFINITIONS } from "./achievements.account.js"
import { LEVELS, LEVEL_KEYS, casePoints, levelFor, type LevelKey } from "./levels.js"
import type { AchievementRarity } from "./constants.js"

/**
 * El aspecto de un jugador, uno para todos los clubes: el marco de su nivel (o uno anterior), un fondo detrás
 * de la foto y un título bajo el nombre. El marco va con el nivel; el fondo y el título los elige la cuenta
 * que tiene vinculado al jugador, en accounts (/perfil).
 */
export const BACKGROUND_KEYS = [
    "stripes", "moustaches", "pitch", "balls", "burst", "lightning", "floodlights", "stainedGlass",
    "flames", "chains", "bus", "gloves", "redCards", "laurel", "snow", "pumpkins",
] as const
export type BackgroundKey = (typeof BACKGROUND_KEYS)[number]

/** Con qué se consigue: un nivel o un logro (en cualquiera de los clubes) */
export type Unlock = { level: LevelKey } | { achievement: string }

export interface Background { key: BackgroundKey; name: string; unlock: Unlock }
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
    { key: "bus", name: "Autobús", unlock: { achievement: "haramball_achievement" } },
    { key: "gloves", name: "Guantes", unlock: { achievement: "gkGoal_achievement" } },
    { key: "redCards", name: "Rojas", unlock: { achievement: "goalAndRedCard_achievement" } },
    { key: "laurel", name: "Laurel", unlock: { achievement: "unbeatenStreak30_achievement" } },
    { key: "snow", name: "Nieve", unlock: { achievement: "christmas_achievement" } },
    { key: "pumpkins", name: "Calabazas", unlock: { achievement: "halloween_achievement" } },
]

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
    "1redCard_achievement": "Leñero",
    "5redCard_achievement": "Carnicero",
    "20redCard_achievement": "Casesino",
    "goalAndRedCard_achievement": "Zidane en Berlín",
    "ghost_achievement": "El fantasma",
    "shotsWithoutGoal_achievement": "Chupón",
    "dayMatches20_achievement": "Vicio",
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

export interface PlayerTitle { key: string; name: string; unlock: { achievement: string }; rarity: AchievementRarity }
export const PLAYER_TITLES: readonly PlayerTitle[] = Object.entries(TITLES).map(([key, name]) =>
    ({ key, name, unlock: { achievement: key }, rarity: achievements.get(key)?.rarity ?? "common" }))

export const backgroundOf = (key: string | null | undefined): Background | null => BACKGROUNDS.find((b) => b.key === key) ?? null
export const titleOf = (key: string | null | undefined): PlayerTitle | null => PLAYER_TITLES.find((t) => t.key === key) ?? null

/** Lo que se ve; null: el marco de su nivel, sin fondo o sin título */
export interface IPlayerStyle {
    frame: LevelKey | null
    background: BackgroundKey | null
    title: string | null
}
export const NO_STYLE: IPlayerStyle = { frame: null, background: null, title: null }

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
    style: IPlayerStyle
}

/** De menos a más: 0, el primer nivel */
export const levelRank = (key: LevelKey) => LEVEL_KEYS.indexOf(key)
export const hasLevel = (points: number, key: LevelKey): boolean => levelRank(levelFor(points).key) >= levelRank(key)
export const isUnlocked = (unlock: Unlock, points: number, unlocked: ReadonlySet<string>): boolean =>
    "level" in unlock ? hasLevel(points, unlock.level) : unlocked.has(unlock.achievement)

/** Si depende de un logro oculto: sin tenerlo, no se dice ni cómo se llama ni cómo se consigue */
export const isSecretUnlock = (unlock: Unlock): boolean => "achievement" in unlock && !!achievements.get(unlock.achievement)?.hidden

/** Qué le falta para tenerlo: «Nivel Oro: te faltan 40 CasePuntos», «Logro On fire: marca en 10 partidos seguidos» */
export function unlockHint(unlock: Unlock, points: number): string {
    if ("level" in unlock) {
        const level = LEVELS[levelRank(unlock.level)]!
        return `Nivel ${level.name}: te faltan ${casePoints(Math.max(0, level.min - points))}`
    }
    if (isSecretUnlock(unlock)) return "Se consigue con un logro oculto"
    const def = achievements.get(unlock.achievement)
    if (!def?.description) return "Se consigue con un logro"
    return `Logro «${def.name}»: ${def.description.charAt(0).toLowerCase()}${def.description.slice(1)}`
}

/** «el fondo «Llamas» y el título «On fire»»: lo que da un logro; "" si no da nada */
export function rewardsLabel(achievementId: string): string {
    const background = BACKGROUNDS.find((b) => "achievement" in b.unlock && b.unlock.achievement === achievementId)
    const title = titleOf(achievementId)
    return [background && `el fondo «${background.name}»`, title && `el título «${title.name}»`].filter(Boolean).join(" y ")
}

/** «el marco Oro y los fondos «Destello» y «Rayitos»»: lo que trae llegar a un nivel */
export function levelRewardsLabel(key: LevelKey): string {
    const names = BACKGROUNDS.filter((b) => "level" in b.unlock && b.unlock.level === key).map((b) => `«${b.name}»`)
    const backgrounds = names.length > 1 ? `los fondos ${names.join(" y ")}` : names.length ? `el fondo ${names[0]}` : ""
    return [`el marco ${LEVELS[levelRank(key)]!.name}`, backgrounds].filter(Boolean).join(" y ")
}

/** Cómo se consigue, dicho a cualquiera: «Nivel Oro (300 CasePuntos)», «Logro «On fire»: marca en 10 partidos seguidos» */
export function unlockLabel(unlock: Unlock): string {
    if (!("level" in unlock)) return unlockHint(unlock, 0)
    const level = LEVELS[levelRank(unlock.level)]!
    return `Nivel ${level.name} (${casePoints(level.min)})`
}

/** El marco que lleva: el elegido si aún le llega el nivel, o el de su nivel */
export const frameFor = (points: number, chosen?: LevelKey | null): LevelKey => (chosen && hasLevel(points, chosen) ? chosen : levelFor(points).key)

/** Lo que se pinta de alguien: el marco ya resuelto, y el fondo y el título si los tiene puestos */
export interface PlayerLook { frame: LevelKey; background: BackgroundKey | null; title: PlayerTitle | null }
export const lookOf = (points: number, style?: IPlayerStyle | null): PlayerLook =>
    ({ frame: frameFor(points, style?.frame), background: backgroundOf(style?.background)?.key ?? null, title: titleOf(style?.title) })

const own = <K extends string>(list: readonly { key: K }[], v: unknown): v is K => list.some((x) => x.key === v)
/** Lo guardado, sin nada que ya no exista */
export const cleanStyle = (s: Partial<Record<keyof IPlayerStyle, unknown>> | null | undefined): IPlayerStyle => ({
    frame: own(LEVELS, s?.frame) ? s.frame : null,
    background: own(BACKGROUNDS, s?.background) ? s.background : null,
    title: own(PLAYER_TITLES, s?.title) ? s.title : null,
})
