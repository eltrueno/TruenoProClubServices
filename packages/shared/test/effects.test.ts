import { describe, expect, it } from "vitest"
import { EFFECTS_BOOT, effectsCookie, effectsLevel, parseEffectsChoice } from "../src/effects"

describe("efectos visuales", () => {
    it("lee la elección de la cookie y, si no vale, automático", () => {
        expect(parseEffectsChoice("a=1; efectos=lite; b=2")).toBe("lite")
        expect(parseEffectsChoice("efectos=full")).toBe("full")
        expect(parseEffectsChoice("misefectos=full")).toBe("auto")
        expect(parseEffectsChoice("efectos=otra")).toBe("auto")
        expect(parseEffectsChoice("")).toBe("auto")
    })
    it("en automático depende del aparato; lo elegido manda", () => {
        expect(effectsLevel("auto", { touch: false, memory: 8, cores: 8 })).toBe("full")
        expect(effectsLevel("auto", { touch: false })).toBe("full")
        expect(effectsLevel("auto", { touch: false, memory: 4, cores: 8 })).toBe("balanced")
        expect(effectsLevel("auto", { touch: true, memory: 8, cores: 8 })).toBe("balanced")
        expect(effectsLevel("auto", { touch: true, memory: 2 })).toBe("lite")
        expect(effectsLevel("full", { touch: true, memory: 1 })).toBe("full")
        expect(effectsLevel("lite", { touch: false })).toBe("lite")
    })
    it("la cookie vale para todas las webs y automático la borra", () => {
        expect(effectsCookie("lite", "city.casemuro.stream", true)).toBe("efectos=lite; Path=/; Max-Age=31536000; SameSite=Lax; Domain=.casemuro.stream; Secure")
        expect(effectsCookie("full", "localhost", false)).not.toContain("Domain")
        expect(effectsCookie("auto", "localhost", false)).toContain("Max-Age=0")
    })
    it("el script del <head> pone el nivel", () => {
        const html = { dataset: {} as Record<string, string> }
        const run = new Function("window", "document", "navigator", "matchMedia", EFFECTS_BOOT)
        run({}, { cookie: "efectos=lite", documentElement: html, addEventListener() {} }, {}, () => ({ matches: false }))
        expect(html.dataset.fx).toBe("lite")
    })
})
