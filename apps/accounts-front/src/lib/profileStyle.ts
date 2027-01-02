/**
 * Lo que se puede elegir en /perfil, ya ordenado: para el fondo, el marco y el título, lo que se tiene (en grupos)
 * y lo que falta, con cómo se consigue. De lo que da un logro oculto solo se dice cuántos hay.
 */
import {
    BACKGROUNDS, LEVELS, PLAYER_TITLES, SPECIAL_FRAMES, SUB_TITLE, hasLevel, isSecretUnlock, isUnlocked, levelFor, subTitleName, unlockHint,
    type AchievementRarity, type BackgroundKey, type FrameKey, type HeldTitle, type IPlayerStyle, type Unlock
} from "@trueno-proclub-services/shared"

export type StyleField = keyof IPlayerStyle
export interface StyleItem {
    /** lo que se guarda; null: sin fondo, sin título o el marco del nivel */
    key: string | null
    name: string
    /** en lo que se tiene, un matiz («Mientras seas sub»); en lo que falta, cómo se consigue */
    note?: string
    background?: BackgroundKey
    frame?: FrameKey
    rarity?: AchievementRarity
}
export interface StyleGroup { title: string; hint?: string; items: StyleItem[] }
export interface StyleShelf { groups: StyleGroup[]; locked: StyleItem[]; secrets: number }
export interface Owned {
    points: number
    unlocked: ReadonlySet<string>
    /** meses de sub; 0 si ahora no lo es */
    months: number
    held: readonly HeldTitle[]
}

const RARITY: AchievementRarity[] = ["legendary", "epic", "rare", "common"]
/** Lo que se pierde al dejar de serlo */
const whileNote = (u: Unlock) => ("sub" in u ? "Mientras seas sub" : "totm" in u ? "Hasta el siguiente once" : "monthAward" in u || "race" in u ? "Mientras lo seas" : undefined)

export function styleShelves({ points, unlocked, months, held }: Owned): Record<StyleField, StyleShelf> {
    const split = <T extends { unlock: Unlock }>(list: readonly T[]) => {
        const mine = list.filter((x) => isUnlocked(x.unlock, points, unlocked, !!months, held))
        const rest = list.filter((x) => !mine.includes(x))
        return { mine, locked: rest.filter((x) => !isSecretUnlock(x.unlock)), secrets: rest.filter((x) => isSecretUnlock(x.unlock)).length }
    }
    const filled = (groups: StyleGroup[]) => groups.filter((g) => g.items.length)

    const b = split(BACKGROUNDS)
    const asBackground = (x: (typeof BACKGROUNDS)[number], note?: string): StyleItem => ({ key: x.key, name: x.name, background: x.key, note })
    const mine = (pick: (x: (typeof BACKGROUNDS)[number]) => boolean) => b.mine.filter(pick).map((x) => asBackground(x, whileNote(x.unlock)))
    // Los de equipos se abren todos a la vez: mientras falten, en una sola fila
    const teams = b.locked.filter((x) => x.group === "team")

    const level = levelFor(points)
    const f = split(SPECIAL_FRAMES)
    const asLevel = (l: (typeof LEVELS)[number], note?: string): StyleItem => ({ key: l.key, name: l.name, frame: l.key, note })
    const before = LEVELS.filter((l) => l.key !== level.key && hasLevel(points, l.key)).reverse()

    const t = split(PLAYER_TITLES)
    const asHeld = (x: HeldTitle): StyleItem => ({ key: x.key, name: x.name, rarity: x.rarity })

    return {
        background: {
            groups: filled([
                { title: "De nivel", items: [{ key: null, name: "Liso" }, ...mine((x) => !x.group && "level" in x.unlock)] },
                { title: "De logros", items: mine((x) => !x.group && !("level" in x.unlock)) },
                { title: "Países", items: mine((x) => x.group === "country") },
                { title: "Equipos", items: mine((x) => x.group === "team") },
            ]),
            locked: [
                ...b.locked.filter((x) => x.group !== "team").map((x) => asBackground(x, unlockHint(x.unlock, points))),
                ...teams.slice(0, 1).map((x) => ({ ...asBackground(x, unlockHint(x.unlock, points)), name: `Equipos (${teams.length} fondos)` })),
            ],
            secrets: b.secrets,
        },
        frame: {
            groups: filled([
                { title: "De nivel", items: [{ key: null, name: level.name, frame: level.key, note: "Cambia al subir" }, ...before.map((l) => asLevel(l))] },
                { title: "Especiales", items: f.mine.map((x) => ({ key: x.key, name: x.name, frame: x.key, note: whileNote(x.unlock) })) },
            ]),
            locked: [
                ...LEVELS.filter((l) => !l.secret && !hasLevel(points, l.key)).map((l) => asLevel(l, unlockHint({ level: l.key }, points))),
                ...f.locked.map((x) => ({ key: x.key, name: x.name, frame: x.key, note: unlockHint(x.unlock, points) })),
            ],
            secrets: f.secrets,
        },
        title: {
            groups: filled([
                { title: "En juego", hint: "Tuyos mientras vayas primero. Si te lo quitan, vuelves al de antes.", items: held.filter((x) => x.live).map(asHeld) },
                { title: "Ganados", hint: "Tuyos para siempre.", items: held.filter((x) => !x.live).map(asHeld) },
                {
                    title: "De logros",
                    items: t.mine.map((x) => ({ key: x.key, name: x.key === SUB_TITLE.key ? subTitleName(months) : x.name, rarity: x.rarity, note: whileNote(x.unlock) }))
                        .sort((x, y) => RARITY.indexOf(x.rarity) - RARITY.indexOf(y.rarity)),
                },
            ]),
            locked: t.locked.map((x) => ({ key: x.key, name: x.name, rarity: x.rarity, note: unlockHint(x.unlock, points) })),
            secrets: t.secrets,
        },
    }
}
