import { describe, expect, it } from "vitest"
import { BACKGROUNDS, LEVELS, PLAYER_TITLES, SPECIAL_FRAMES, isSecretUnlock, type HeldTitle } from "@trueno-proclub-services/shared"
import { styleShelves, type Owned } from "../src/lib/profileStyle"

const owned = (o: Partial<Owned> = {}): Owned => ({ points: 0, unlocked: new Set(), months: 0, held: [], ...o })
const keys = (s: { groups: { items: { key: string | null }[] }[] }) => s.groups.flatMap((g) => g.items.map((i) => i.key))

describe("lo que se puede elegir en el perfil", () => {
    it("todo está una vez: o lo tienes, o te falta, o es secreto", () => {
        for (const o of [owned(), owned({ points: 1155, months: 7, unlocked: new Set(["haramball_achievement", "20redCard_achievement", "account_sub"]) }), owned({ points: 5000, unlocked: new Set(PLAYER_TITLES.map((t) => t.key)) })]) {
            const s = styleShelves(o)
            const teams = s.background.locked.find((i) => i.name.startsWith("Equipos"))
            const hidden = teams ? BACKGROUNDS.filter((b) => b.group === "team").length - 1 : 0
            expect(keys(s.background).length - 1 + s.background.locked.length + hidden + s.background.secrets).toBe(BACKGROUNDS.length)
            expect(keys(s.title).length + s.title.locked.length + s.title.secrets).toBe(PLAYER_TITLES.length)
            const levels = LEVELS.filter((l) => !l.secret || o.points >= l.min).length
            expect(keys(s.frame).length + s.frame.locked.length + s.frame.secrets).toBe(levels + SPECIAL_FRAMES.length)
            for (const f of [s.background, s.frame, s.title]) expect(new Set([...keys(f), ...f.locked.map((i) => i.key)]).size).toBe(keys(f).length + f.locked.length)
        }
    })

    it("de lo secreto no se dice el nombre", () => {
        const s = styleShelves(owned())
        const shown = new Set([...s.background.locked, ...s.title.locked, ...s.frame.locked].map((i) => i.key))
        for (const x of [...BACKGROUNDS, ...PLAYER_TITLES, ...SPECIAL_FRAMES].filter((x) => isSecretUnlock(x.unlock))) expect(shown.has(x.key)).toBe(false)
        expect(s.frame.locked.some((i) => i.key === "myth")).toBe(false)
    })

    it("el marco del nivel va primero y se guarda como automático", () => {
        const [level] = styleShelves(owned({ points: 800 })).frame.groups
        expect(level!.items.map((i) => [i.key, i.name])).toEqual([[null, "Élite"], ["gold", "Oro"], ["silver", "Plata"], ["bronze", "Bronce"]])
    })

    it("los títulos en juego y los ganados van aparte", () => {
        const title = (key: string, live: boolean): HeldTitle => ({ key, name: key, rarity: "epic", race: "goals", period: "2026-12", live, clubId: 1, value: 3 })
        const s = styleShelves(owned({ held: [title("a", true), title("b", false)], months: 2 }))
        expect(s.title.groups.map((g) => [g.title, g.items.map((i) => i.name)])).toEqual([["En juego", ["a"]], ["Ganados", ["b"]], ["De logros", ["Sub · 2 meses"]]])
    })
})
