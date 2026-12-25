/** Historial de notificaciones (lib/notifications): agrupar por días */
import { describe, expect, it } from "vitest"
import type { INotification } from "@trueno-proclub-services/shared"
import { groupByDay } from "../src/lib/notifications"

const at = (id: string, d: Date) => ({ id, createdAt: d.toISOString() }) as INotification

describe("groupByDay", () => {
    it("hoy, ayer y el resto con su fecha (el año, solo si es otro)", () => {
        const now = new Date(2027, 0, 2, 0, 30)
        const days = groupByDay([
            at("a", new Date(2027, 0, 2, 0, 10)), at("b", new Date(2027, 0, 1, 23, 50)), at("c", new Date(2027, 0, 1, 9, 0)), at("d", new Date(2026, 11, 21, 18, 0)),
        ], now)
        expect(days.map((d) => [d.label, d.items.map((i) => i.id)])).toEqual([["Hoy", ["a"]], ["Ayer", ["b", "c"]], ["Lunes, 21 de diciembre de 2026", ["d"]]])
        expect(groupByDay([], now)).toEqual([])
    })
})
