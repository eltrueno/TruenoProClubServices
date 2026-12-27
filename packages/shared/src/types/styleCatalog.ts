import type { BackgroundShape } from "../backgroundArt.js"
import type { AchievementRarity } from "../constants.js"
import type { FrameArtKind, LevelArtKind } from "../levelArt.js"
import type { FrameKey, LevelKey, SpecialFrameKey } from "../levels.js"
import type { BackgroundKey, Unlock } from "../playerStyle.js"
import type { HeldTitle } from "../titles.js"

/**
 * El aspecto de los jugadores para servicios que no comparten este código (GET /styles…): nombres y textos ya
 * resueltos y los dibujos como URLs de SVG. Las webs no lo usan: tienen shared. Ver docs/API.md › Aspecto.
 */
export type LevelImages = Record<LevelArtKind, string>
export type FrameImages = Record<FrameArtKind, string>
export type BackgroundImages = Record<BackgroundShape, string>

/** Con qué se consigue: `unlock` para programas y `how` para personas */
interface Obtainable { unlock: Unlock; how: string }

/** `GET /styles`: todo lo que hay. Sin el nivel secreto ni lo que da un logro oculto */
export interface IStyleCatalog {
    levels: { key: LevelKey; name: string; min: number; color: string; images: LevelImages }[]
    /** los que se ganan con un logro, sin escudo (el escudo es siempre el del nivel) */
    frames: ({ key: SpecialFrameKey; name: string; color: string; images: FrameImages } & Obtainable)[]
    /** `group`: los de países y los de equipos van juntos */
    backgrounds: ({ key: BackgroundKey; name: string; group: "country" | "team" | null; images: BackgroundImages } & Obtainable)[]
    titles: ({ key: string; name: string; rarity: AchievementRarity } & Obtainable)[]
}

/** `GET /styles/players`: cómo se pinta un jugador, ya resuelto. Igual en el api de todos los clubes */
export interface IPlayerAppearance {
    playerId: string
    /** su cuenta; null si no tiene */
    userId: string | null
    /** CasePuntos de todos los clubes y de la cuenta */
    points: number
    level: { key: LevelKey; name: string }
    /** el siguiente nivel y lo que le falta; null si ya no hay más */
    next: { key: LevelKey; name: string; left: number } | null
    /** el que lleva puesto: el de su nivel, uno anterior o el de un logro (`images.badge` es entonces el escudo de su nivel) */
    frame: { key: FrameKey; name: string; color: string; images: LevelImages }
    background: { key: BackgroundKey; name: string; images: BackgroundImages } | null
    title: { key: string; name: string; rarity: AchievementRarity } | null
    /** los títulos en juego que lleva ahora y los meses que ha ganado, los tenga puestos o no */
    held: HeldTitle[]
}
