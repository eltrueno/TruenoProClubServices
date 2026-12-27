import { describe, expect, it } from "vitest"
import { assignSlugs, oldSlugs, slugify } from "../src/lib/playerSlug"

describe("direcciones de los jugadores", () => {
    it("el gamertag se queda casi igual, sin nada que rompa una URL", () => {
        expect(slugify("ehl_trueno")).toBe("ehl_trueno")
        expect(slugify("Claped you6232")).toBe("claped-you6232")
        expect(slugify("Ñoño Pérez!")).toBe("nono-perez")
        expect(slugify("¡¡!!")).toBe("")
    })

    it("dos con el mismo nombre no comparten dirección", () => {
        const slugs = assignSlugs([
            { playerId: "1", name: "JMOHAA" },
            { playerId: "2", name: "jmohaa" },
            { playerId: "3", name: "¡!" },
        ])
        expect([...slugs.values()]).toEqual(["jmohaa", "jmohaa-2", "3"])
    })

    it("un nombre de antes lleva al de ahora, salvo que ya sea de otro", () => {
        const old = oldSlugs([
            { slug: "nuevo", nameHistory: ["Viejo", "Nuevo", "Compartido"] },
            { slug: "compartido", nameHistory: ["Compartido"] },
        ])
        expect([...old]).toEqual([["viejo", "nuevo"]])
    })
})
