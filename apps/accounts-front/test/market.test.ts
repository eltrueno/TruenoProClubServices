/** Mercado de fichajes (lib/market): filtros y textos de /mercado */
import { describe, expect, it } from "vitest"
import { ago, daysLabel, filterListings, isNew, listingTitle, marketQuery, positionLine, verifiedSummary, wasUpdated, type MarketFilter, type MarketListing } from "../src/lib/market"

const listing = (p: Partial<MarketListing>): MarketListing => ({
    id: "x", kind: "player", section: "casual", displayName: "Fulano", avatarUrl: "", positions: ["DC"], days: ["Lunes"],
    createdAt: "2026-12-01T00:00:00Z", renewedAt: "2026-12-01T00:00:00Z", reputation: { up: 0, down: 0 }, interested: 0,
    verified: null, discordUrl: null, ...p,
})
const F: MarketFilter = { kind: "player", positions: [], days: [], section: "all", verifiedOnly: false, mine: false, q: "", sort: "recent" }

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

describe("orden y mis anuncios", () => {
    const all = [
        listing({ id: "a", userId: "u1", renewedAt: "2026-12-03T00:00:00Z", reputation: { up: 1, down: 0 }, interested: 0 }),
        listing({ id: "b", userId: "u2", renewedAt: "2026-12-01T00:00:00Z", reputation: { up: 5, down: 1 }, interested: 2, verified: { playerId: "1", clubs: [] } }),
        listing({ id: "c", userId: "u1", renewedAt: "2026-12-02T00:00:00Z", reputation: { up: 3, down: 3 }, interested: 7 }),
    ]
    const ids = (f: Partial<MarketFilter>, me: string | null = null) => filterListings(all, { ...F, ...f }, me).map((l) => l.id)

    it("ordena por reciente, valoración (👍 − 👎), interesados o verificados primero", () => {
        expect(ids({ sort: "recent" })).toEqual(["a", "c", "b"])
        expect(ids({ sort: "rating" })).toEqual(["b", "a", "c"])
        expect(ids({ sort: "interest" })).toEqual(["c", "b", "a"])
        expect(ids({ sort: "verified" })).toEqual(["b", "a", "c"])
    })
    it("mis anuncios: los de tu Discord; sin Discord, ninguno", () => {
        expect(ids({ mine: true }, "u1")).toEqual(["a", "c"])
        expect(ids({ mine: true }, null)).toEqual([])
    })
})

describe("textos", () => {
    it("título, hace cuánto y verificado", () => {
        expect(listingTitle(listing({ eaId: "Delantero_9" }))).toBe("Delantero_9")
        expect(listingTitle(listing({ kind: "team", clubName: "Rival FC" }))).toBe("Rival FC")
        const now = new Date("2026-12-10T12:00:00Z").getTime()
        expect(ago("2026-12-10T11:59:40Z", now)).toBe("hace un momento")
        expect(ago("2026-12-10T11:40:00Z", now)).toBe("hace 20 min")
        expect(ago("2026-12-10T08:00:00Z", now)).toBe("hace 4 h")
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

describe("fechas, días y URL", () => {
    it("actualizado solo si se ha tocado después de publicarlo; nuevo, menos de dos días", () => {
        const now = new Date("2026-12-10T12:00:00Z").getTime()
        expect(wasUpdated({ createdAt: "2026-12-01T00:00:00Z", renewedAt: "2026-12-01T00:00:30Z" })).toBe(false)
        expect(wasUpdated({ createdAt: "2026-12-01T00:00:00Z", renewedAt: "2026-12-05T00:00:00Z" })).toBe(true)
        expect(isNew({ createdAt: "2026-12-09T00:00:00Z" }, now)).toBe(true)
        expect(isNew({ createdAt: "2026-12-08T00:00:00Z" }, now)).toBe(false)
    })
    it("últimos publicados y últimos actualizados son órdenes distintos", () => {
        const all = [
            listing({ id: "viejo", createdAt: "2026-11-20T00:00:00Z", renewedAt: "2026-12-09T00:00:00Z" }),
            listing({ id: "nuevo", createdAt: "2026-12-08T00:00:00Z", renewedAt: "2026-12-08T00:00:00Z" }),
        ]
        const ids = (sort: MarketFilter["sort"]) => filterListings(all, { ...F, sort }).map((l) => l.id)
        expect(ids("recent")).toEqual(["viejo", "nuevo"])
        expect(ids("created")).toEqual(["nuevo", "viejo"])
    })
    it("días en corto", () => {
        expect(daysLabel(["Cualquiera"])).toBe("Cualquier día")
        expect(daysLabel([])).toBe("Cualquier día")
        expect(daysLabel(["Jueves", "Lunes", "Martes", "Miércoles", "Viernes"])).toBe("Lunes a viernes")
        expect(daysLabel(["Domingo", "Sábado"])).toBe("Fines de semana")
        expect(daysLabel(["Viernes", "Lunes", "Miércoles"])).toBe("Lun, Mié y Vie")
        expect(daysLabel(["Lunes", "Martes"])).toBe("Lun y Mar")
        expect(daysLabel(["Sábado"])).toBe("Sábado")
    })
    it("la URL lleva los filtros y el anuncio abierto, sin lo que está por defecto", () => {
        expect(marketQuery({ ...F, sort: "verified" })).toBe("")
        expect(marketQuery({ ...F, sort: "verified" }, "abc")).toBe("?anuncio=abc")
        const q = new URLSearchParams(marketQuery({ ...F, kind: "team", positions: ["DC", "POR"], section: "casual", sort: "created", q: " x " }, "abc"))
        expect(Object.fromEntries(q)).toEqual({ tipo: "equipos", pos: "DC,POR", liga: "nocompeti", orden: "created", q: "x", anuncio: "abc" })
    })
})
