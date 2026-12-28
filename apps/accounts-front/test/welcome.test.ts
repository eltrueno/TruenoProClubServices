/** Bienvenida (lib/welcome): a dónde se va al entrar, encontrar tu jugador y las cifras */
import { describe, expect, it } from "vitest"
import { afterLogin, guessPlayers, searchPlayers, totalsOf, unlockedCounts, welcomePath } from "../src/lib/welcome"
import { safeRedirect } from "../src/lib/redirect"

const p = (playerName: string, nameHistory: string[] = []) => ({ member: { playerName, nameHistory } })
const names = (list: { member: { playerName: string } }[]) => list.map((x) => x.member.playerName)

describe("a dónde se va al entrar", () => {
    const city = "https://city.casemuro.stream/jugador?id=1&tab=form"
    it("cuenta nueva: a la bienvenida, que luego sigue a donde iba", () => {
        const to = afterLogin({ welcomePending: true }, city)
        expect(to.startsWith("/bienvenida?")).toBe(true)
        expect(new URL(to, "https://x.test").searchParams.get("redirect")).toBe(city)
        expect(afterLogin({ welcomePending: true }, "/")).toBe("/bienvenida")
    })
    it("las de antes y las que ya la han visto, no", () => {
        for (const u of [null, {}, { welcomePending: null }, { welcomePending: false }]) expect(afterLogin(u, city)).toBe(city)
    })
    it("si ya iba a la bienvenida, tal cual (con su jugador)", () => {
        const to = welcomePath({ player: "a b", redirect: city })
        expect(afterLogin({ welcomePending: true }, to)).toBe(to)
        expect(safeRedirect(to)).toBe(to)
        expect(new URL(to, "https://x.test").searchParams.get("jugador")).toBe("a b")
        expect(afterLogin({ welcomePending: true }, "/bienvenidazo")).not.toBe("/bienvenidazo")
    })
})

describe("encontrar tu jugador", () => {
    const list = [p("El_Muro"), p("Ángel-9"), p("xMuroRojo", ["MuroViejo"]), p("Otro", ["Pepe_Gol"])]
    it("sin tildes, guiones ni mayúsculas; por nombres de antes; los que empiezan así, primero", () => {
        expect(names(searchPlayers(list, "angel 9"))).toEqual(["Ángel-9"])
        expect(names(searchPlayers(list, "pepegol"))).toEqual(["Otro"])
        expect(names(searchPlayers(list, "muro"))).toEqual(["xMuroRojo", "El_Muro"])
        expect(searchPlayers(list, "nadie")).toEqual([])
        expect(searchPlayers(list, " ")).toHaveLength(4)
    })
    it("propone los que se llaman como en Twitch o Discord", () => {
        expect(names(guessPlayers(list, ["PEPEGOL", null]))).toEqual(["Otro"])
        expect(names(guessPlayers(list, ["elmuro", "murorojo"]))).toEqual(["El_Muro", "xMuroRojo"])
        expect(guessPlayers(list, ["ang", undefined, ""])).toEqual([])
    })
})

describe("cifras", () => {
    it("suma sus clubes y dice dónde juega más", () => {
        const s = (position: string, gamesPlayed: number, goals = 0) => ({ position, gamesPlayed, goals, assists: 1 })
        const profiles = [
            { stats: { official: [s("forward", 5, 4)], friendly: [s("defender", 4)] }, achievements: [{}, {}] },
            { stats: { official: [s("defender", 3, 1)], friendly: [] }, achievements: [{}] },
        ] as unknown as Parameters<typeof totalsOf>[0]
        expect(totalsOf(profiles)).toEqual({ games: 12, goals: 5, assists: 3, achievements: 3, position: "Defensa" })
        expect(totalsOf([])).toMatchObject({ games: 0, position: null })
    })
    it("lo que tiene para su carta crece con los puntos", () => {
        const none = unlockedCounts([{ points: 0, unlocked: [] }]), lots = unlockedCounts([{ points: 100_000, unlocked: [] }])
        expect(none.frames).toBeGreaterThan(0)
        expect(lots.frames).toBeGreaterThan(none.frames)
        expect(lots.backgrounds).toBeGreaterThan(none.backgrounds)
    })
})
