import { describe, expect, it } from "vitest"
import { DEFAULT_CLUB_SETTINGS, normalizeSettings, isCommunityClub } from "../src/index"

describe("normalizeSettings", () => {
    it("sin nada guardado: los de por defecto (solo el TOTW, como antes)", () => {
        const s = normalizeSettings(undefined)
        expect(s.bot).toEqual(DEFAULT_CLUB_SETTINGS.bot)
        expect(s.bot.totwBest.enabled).toBe(true)
        expect(s.bot.matches.enabled).toBe(false)
        expect(s.worker).toEqual({ syncPaused: false, totwAuto: true })
    })

    it("lo que no vale se queda por defecto; lo que vale, tal cual", () => {
        const s = normalizeSettings({
            bot: {
                enabled: "sí", mentions: false,
                matches: { enabled: true, scope: "derby", channels: ["123456789012345678"] },
                achievements: { minRarity: "mítico", unique: false },
            },
            worker: { syncPaused: true, totwAuto: 0 },
        })
        expect(s.bot.enabled).toBe(true)
        expect(s.bot.mentions).toBe(false)
        expect(s.bot.matches).toEqual({ enabled: true, scope: "derby", channels: ["123456789012345678"] })
        expect(s.bot.achievements.minRarity).toBe("epic")
        expect(s.bot.achievements.unique).toBe(false)
        expect(s.worker).toEqual({ syncPaused: true, totwAuto: true })
    })

    it("canales: solo IDs de Discord, sin repetir, como mucho 5", () => {
        const ids = ["111111111111111111", "222222222222222222", "333333333333333333", "444444444444444444", "555555555555555555", "666666666666666666"]
        const s = normalizeSettings({ bot: { moments: { enabled: true, channels: ["#general", ids[0], ids[0], 42, ...ids] } } })
        expect(s.bot.moments.channels).toEqual(ids.slice(0, 5))
    })

    it("el aviso de la web: recortado y con tono válido", () => {
        const s = normalizeSettings({ web: { notice: { enabled: true, text: "  " + "x".repeat(400) + "  ", tone: "rojo" } } })
        expect(s.web.notice.text).toHaveLength(280)
        expect(s.web.notice.tone).toBe("info")
    })

    it("el directo de la web: encendido por defecto (también en ajustes guardados antes de existir)", () => {
        expect(normalizeSettings({}).web.live).toEqual({ enabled: true, viewers: true, matchToasts: true })
        expect(normalizeSettings({ web: { notice: { enabled: true, text: "x" } } }).web.live.enabled).toBe(true)
        expect(normalizeSettings({ web: { live: { enabled: false, viewers: "no" } } }).web.live).toEqual({ enabled: false, viewers: true, matchToasts: true })
    })

    it("derbi: otro club de la comunidad, sin importar mayúsculas", () => {
        expect(isCommunityClub("casemuro united ")).toBe(true)
        expect(isCommunityClub("Rival FC")).toBe(false)
        expect(isCommunityClub(undefined)).toBe(false)
    })
})
