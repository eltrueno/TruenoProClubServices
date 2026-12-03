/** Mercado de fichajes (lib/market): filtros y textos de /mercado */
import { describe, expect, it } from "vitest"
import { ago, filterListings, listingTitle, positionLine, verifiedSummary, type MarketFilter, type MarketListing } from "../src/lib/market"

const listing = (p: Partial<MarketListing>): MarketListing => ({
    id: "x", kind: "player", section: "casual", displayName: "Fulano", avatarUrl: "", positions: ["DC"], days: ["Lunes"],
    createdAt: "2026-12-01T00:00:00Z", renewedAt: "2026-12-01T00:00:00Z", reputation: { up: 0, down: 0 }, interested: 0,
    verified: null, discordUrl: null, ...p,
})
const F: MarketFilter = { kind: "player", positions: [], days: [], section: "all", verifiedOnly: false, q: "" }

describe("filterListings", () => {
    const all = [
        listing({ id: "a", eaId: "Delantero_9", positions: ["DC"], renewedAt: "2026-12-01T00:00:00Z" }),
        listing({ id: "b", eaId: "Comodín", positions: ["Cualquiera"], days: ["Cualquiera"], renewedAt: "2026-12-03T00:00:00Z", section: "competitive" }),
        listing({ id: "c", eaId: "Portero", positions: ["POR"], days: ["Sábado"], verified: { playerId: "1", clubs: [] }, lookingFor: "busco equipo serio" }),
        listing({ id: "t", kind: "team", clubName: "Rival FC", positions: ["DC"] }),
    ]
    const ids = (f: Partial<MarketFilter>) => filterListings(all, { ...F, ...f }).map((l) => l.id)

    it("por tipo, del renovado más reciente al más viejo", () => {
        expect(ids({})).toEqual(["b", "a", "c"])
        expect(ids({ kind: "team" })).toEqual(["t"])
    })
    it("posiciones y días: «Cualquiera» encaja con todo", () => {
        expect(ids({ positions: ["DC"] })).toEqual(["b", "a"])
        expect(ids({ positions: ["POR", "MCD"] })).toEqual(["b", "c"])
        expect(ids({ days: ["Sábado"] })).toEqual(["b", "c"])
    })
    it("competi / no competi y solo verificados", () => {
        expect(ids({ section: "competitive" })).toEqual(["b"])
        expect(ids({ section: "casual" })).toEqual(["a", "c"])
        expect(ids({ verifiedOnly: true })).toEqual(["c"])
    })
    it("texto: nombre, EA ID o lo que pone, sin tildes ni mayúsculas", () => {
        expect(ids({ q: "comodin" })).toEqual(["b"])
        expect(ids({ q: "SERIO" })).toEqual(["c"])
    })
})

describe("textos", () => {
    it("título, hace cuánto y verificado", () => {
        expect(listingTitle(listing({ eaId: "Delantero_9" }))).toBe("Delantero_9")
        expect(listingTitle(listing({ kind: "team", clubName: "Rival FC" }))).toBe("Rival FC")
        const now = new Date("2026-12-10T12:00:00Z").getTime()
        expect(ago("2026-12-10T08:00:00Z", now)).toBe("hoy")
        expect(ago("2026-12-09T08:00:00Z", now)).toBe("ayer")
        expect(ago("2026-12-05T08:00:00Z", now)).toBe("hace 5 días")
        expect(ago("2026-11-12T08:00:00Z", now)).toBe("hace 4 semanas")
        expect(verifiedSummary({ playerId: "1", clubs: [{ name: "Casemuro City", webUrl: "https://city.x", games: 85, rating: 7.24 }] }))
            .toEqual({ text: "Casemuro City · 85 PJ · 7,2", href: "https://city.x/jugador?id=1" })
        expect(verifiedSummary({ playerId: "1", clubs: [] })).toEqual({ text: "Jugador de la comunidad", href: null })
    })
})

describe("positionLine", () => {
    it("cada posición en su línea; lo que no conoce, ninguna", () => {
        expect(["POR", "DFC", "MCO/CAM", "MD/ED", "DC", "Cualquiera"].map(positionLine)).toEqual(["gk", "def", "mid", "mid", "att", null])
    })
})
