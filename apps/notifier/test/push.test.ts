import { describe, expect, it } from "vitest"
import type { IPushSendRequest } from "@trueno-proclub-services/shared"
import { pushFor, PushQueue, type PushUrls } from "../src/push.js"
import { mapEvent } from "../src/mapEvent.js"

const urls: PushUrls = { accounts: "https://accounts.test", clubWeb: (c) => `https://${c}.test` }
const ach = { playerId: "p1", playerName: "Fulano", achievementId: "a1", name: "Secreto", rarity: "epic", points: 40, hidden: true, userId: "u1" }

describe("pushFor", () => {
    it("logro: al dueño, con el nombre aunque sea oculto, y a la ficha del jugador", () => {
        const job = pushFor("city", "player.achievement.unlock.onetime", ach, urls)
        expect(job).toMatchObject({ userId: "u1", kind: "achievement", title: "🏆 ¡Logro conseguido!", url: "https://city.test/jugador?id=p1" })
        expect(job!.body).toContain("Secreto")
    })

    it("hito: con su escalón", () => {
        expect(pushFor("city", "player.achievement.unlock.milestone", { ...ach, reached: 50 }, urls)!.body).toContain("Secreto (50)")
    })

    it("sin cuenta vinculada no hay push", () => {
        expect(pushFor("city", "player.achievement.unlock.onetime", { ...ach, userId: null }, urls)).toBeNull()
    })

    it("cuenta: vinculada, rechazada y foto", () => {
        const base = { userId: "u1", playerId: "p1", playerName: "Fulano", at: "" }
        expect(pushFor("city", "account.update", { ...base, kind: "linked" }, urls)).toMatchObject({ kind: "account", url: "https://accounts.test/#mi-jugador" })
        expect(pushFor("city", "account.update", { ...base, kind: "linkRejected" }, urls)!.title).toContain("rechazada")
        expect(pushFor("united", "account.update", { ...base, kind: "photo" }, urls)!.url).toBe("https://united.test/jugador?id=p1")
        expect(pushFor("city", "account.update", { ...base, kind: "otro" }, urls)).toBeNull()
    })

    it("el userId no sale a las webs", () => {
        expect(JSON.stringify(mapEvent("city", "player.achievement.unlock.onetime", ach))).not.toContain("u1")
        expect(mapEvent("city", "account.update", { kind: "linked", userId: "u1", playerId: "p1" })).toBeNull()
    })
})

describe("PushQueue", () => {
    it("junta los logros de una cuenta que llegan a la vez; lo de cuenta sale al momento", async () => {
        const sent: IPushSendRequest[] = []
        const timers: (() => void)[] = []
        const q = new PushQueue(async (r) => { sent.push(r) }, 1000, (fn) => { timers.push(fn) })
        for (const id of ["a1", "a2", "a3", "a4"]) q.add(pushFor("city", "player.achievement.unlock.onetime", { ...ach, achievementId: id, name: id }, urls)!)
        q.add(pushFor("city", "player.achievement.unlock.onetime", { ...ach, userId: "u2" }, urls)!)
        q.add(pushFor("city", "account.update", { kind: "photo", userId: "u1", playerId: "p1", playerName: "F", at: "" }, urls)!)
        await Promise.resolve()
        expect(sent.map((s) => s.kind)).toEqual(["account"])
        for (const t of timers) t()
        await new Promise((r) => setTimeout(r, 0))
        expect(sent).toHaveLength(3)
        expect(sent[1]).toMatchObject({ userIds: ["u1"], title: "🏆 4 logros nuevos" })
        expect(sent[1]!.body).toContain("a1, a2, a3 y 1 más")
        expect(sent[2]).toMatchObject({ userIds: ["u2"], title: "🏆 ¡Logro conseguido!" })
    })
})
