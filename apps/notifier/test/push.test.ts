import { describe, expect, it } from "vitest"
import type { IPushSendRequest } from "@trueno-proclub-services/shared"
import { mergeJobs, PushQueue, type PushJob } from "../src/push.js"
import { draftsFor, type PushUrls } from "../src/notifications.js"

const urls: PushUrls = { accounts: "https://accounts.test", clubWeb: (c) => `https://${c}.test` }
const ach = { playerId: "p1", playerName: "Fulano", achievementId: "a1", name: "Secreto", rarity: "epic", points: 40, hidden: true, userId: "u1" }

/** El push de la primera notificación de un evento, como lo encola index.ts */
const jobOf = (club: string, key: string, content: unknown, i = 0): PushJob => {
    const d = draftsFor(club, key, content, urls)[i]!
    return { userId: d.userId, kind: d.notification.kind, ...d.push! }
}

describe("PushQueue", () => {
    it("junta los logros de una cuenta que llegan a la vez; lo de cuenta sale al momento", async () => {
        const sent: IPushSendRequest[] = []
        const timers: (() => void)[] = []
        const q = new PushQueue(async (r) => { sent.push(r) }, 1000, (fn) => { timers.push(fn) })
        for (const id of ["a1", "a2", "a3", "a4"]) q.add(jobOf("city", "player.achievement.unlock.onetime", { ...ach, achievementId: id, name: id }))
        q.add(jobOf("city", "player.achievement.unlock.onetime", { ...ach, userId: "u2" }))
        q.add(jobOf("city", "account.update", { kind: "photo", userId: "u1", playerId: "p1", playerName: "F", at: "" }))
        await Promise.resolve()
        expect(sent.map((s) => s.kind)).toEqual(["account"])
        for (const t of timers) t()
        await new Promise((r) => setTimeout(r, 0))
        expect(sent).toHaveLength(3)
        expect(sent[1]).toMatchObject({ userIds: ["u1"], title: "🏆 4 logros nuevos" })
        expect(sent[1]!.body).toContain("a1, a2, a3 y 1 más")
        expect(sent[2]).toMatchObject({ userIds: ["u2"], title: "🏆 ¡Logro conseguido!" })
    })

    it("de todo a la vez: manda el partido y lo demás va detrás", () => {
        const match = { kind: "match", userId: "u1", title: "✅ Victoria 3-1 contra Rival", body: "2 goles", url: "m", tag: "t", merge: { club: "city", label: "2 goles" } } as PushJob
        const logro = { kind: "achievement", userId: "u1", title: "🏆 ¡Logro conseguido!", body: "x", url: "a", tag: "t", merge: { club: "city", label: "Doblete", achievement: true } } as PushJob
        const racha = { kind: "streak", userId: "u1", title: "🔥 4 victorias seguidas", body: "x", url: "s", tag: "t", merge: { club: "city", label: "🔥 4 victorias seguidas" } } as PushJob
        const merged = mergeJobs([racha, logro, match])
        expect(merged).toMatchObject({ kind: "match", title: "✅ Victoria 3-1 contra Rival", url: "m" })
        expect(merged.body).toBe("2 goles · 🏆 Doblete · 🔥 4 victorias seguidas")
    })
})
