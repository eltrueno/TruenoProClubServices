import type { INotification } from "@trueno-proclub-services/shared"

/** Lo puro del historial de notificaciones (/notificaciones): tiene tests */

export interface NotificationDay {
    /** «Hoy», «Ayer», «Lunes, 21 de diciembre» */
    label: string
    items: INotification[]
}

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`

/** Por días (los de quien mira), en el orden en que vienen */
export function groupByDay(items: INotification[], now = new Date()): NotificationDay[] {
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
    const days: (NotificationDay & { key: string })[] = []
    for (const i of items) {
        const d = new Date(i.createdAt)
        const key = dayKey(d)
        const last = days[days.length - 1]
        if (last?.key === key) { last.items.push(i); continue }
        const text = d.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long", ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" as const } : {}) })
        days.push({ key, label: key === dayKey(now) ? "Hoy" : key === dayKey(yesterday) ? "Ayer" : text[0]!.toUpperCase() + text.slice(1), items: [i] })
    }
    return days.map(({ label, items }) => ({ label, items }))
}
