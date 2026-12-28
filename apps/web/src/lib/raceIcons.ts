import { ACHIEVEMENT_CATEGORY_ICONS, ACHIEVEMENT_ICONS, type TitleRaceKey } from "@trueno-proclub-services/shared"

/** El icono de cada título del ranking (contenido de un SVG 24×24 relleno) y, si no cabe entero, su nombre corto */
export const RACE_ICONS: Record<TitleRaceKey | "all", string> = {
    all: ACHIEVEMENT_CATEGORY_ICONS.collection.solid,
    goals: ACHIEVEMENT_ICONS.ball.solid,
    assists: ACHIEVEMENT_ICONS.rocket.solid,
    passes: ACHIEVEMENT_ICONS.passes.solid,
    defending: ACHIEVEMENT_CATEGORY_ICONS.defense.solid,
    cleanSheets: ACHIEVEMENT_ICONS.wall.solid,
    keeping: ACHIEVEMENT_ICONS.hand.solid,
    motm: ACHIEVEMENT_CATEGORY_ICONS.performance.solid,
    redCards: ACHIEVEMENT_ICONS.redCard.solid,
}
export const RACE_SHORT: Partial<Record<TitleRaceKey, string>> = { redCards: "Más buscado" }
