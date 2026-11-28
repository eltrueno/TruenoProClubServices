import cron from "node-cron"
import { calculateAndSaveTOTW, getWeekRangeFromKey } from "../services/totw.service.js"
import { runExclusive } from "../utils/exclusive.js"
import { TOTWModel, MemberTotwAppearancesModel, loadClubSettings } from "@trueno-proclub-services/shared/models"
import { getISOWeek, getISOWeekYear, subWeeks, isAfter, setHours, setMinutes, setSeconds, endOfISOWeek } from "date-fns"
import { toZonedTime } from "date-fns-tz"
import dotenv from "dotenv"
dotenv.config()

const FORCE_RECALCULATE = process.env.FORCE_RECALCULATE === "true"
const TIMEZONE = process.env.TZ || "Europe/Madrid"
const TOTW_CRON_SCHEDULE = process.env.TOTW_CRON_SCHEDULE || "0 21 * * 0"

const getLatestCompletedWeekKey = () => {
    const now = new Date()
    const tzNow = toZonedTime(now, TIMEZONE)
    
    // Determine this week's Sunday 21:00
    let thisSunday21 = endOfISOWeek(tzNow)
    thisSunday21 = setHours(thisSunday21, 21)
    thisSunday21 = setMinutes(thisSunday21, 0)
    thisSunday21 = setSeconds(thisSunday21, 0)

    // If we are currently past Sunday 21:00, the "completed" week is the one ending today
    // Otherwise, it's the week that ended last Sunday
    const targetDate = isAfter(tzNow, thisSunday21) ? tzNow : subWeeks(tzNow, 1)
    
    const week = getISOWeek(targetDate)
    const year = getISOWeekYear(targetDate)
    return `${year}-${String(week).padStart(2, "0")}`
}

const getCurrentWeekKey = () => {
    const now = new Date()
    const tzNow = toZonedTime(now, TIMEZONE)
    const week = getISOWeek(tzNow)
    const year = getISOWeekYear(tzNow)
    return `${year}-${String(week).padStart(2, "0")}`
}

export const checkMissedTOTW = async (force = false) => {
    const week = getLatestCompletedWeekKey()

    const existing = await TOTWModel.findOne({ weekIso: week })

    if (force || !existing) {
        if (force && existing) {
            console.info(`[TOTW] Forced recalculate: Cleaning up existing records for week ${week}...`)
            await regenerateTOTW(week, true)
            return
        }
        console.info(`[TOTW] Missed calculation detected for week ${week}, running now...`)
        await calculateAndSaveTOTW(week)
    } else {
        console.info(`[TOTW] Week ${week} already calculated, skipping startup check.`)
    }
}

/**
 * Rehace el TOTW de una semana (aaaa-ss): borra el que hubiera y sus apariciones y lo vuelve a
 * calcular con el mismo número de semana. `announce`: volver a anunciarlo en Discord. Quien llame lo
 * mete en runExclusive (escribe logros).
 */
export const regenerateTOTW = async (week: string, announce = false) => {
    const existing = await TOTWModel.findOne({ weekIso: week }).lean<{ weekNumber?: number }>()
    if (existing) {
        await TOTWModel.deleteOne({ weekIso: week })
        await MemberTotwAppearancesModel.deleteMany({ isoWeek: week })
    }
    const r = await calculateAndSaveTOTW(week, { weekNumber: existing?.weekNumber, announce })
    return { ...r, existed: !!existing }
}

/** Las últimas `n` semanas ya acabadas (la más reciente primero), con sus fechas y si tienen TOTW */
export const recentTOTWWeeks = async (n = 8) => {
    const latest = getLatestCompletedWeekKey()
    const [y, w] = latest.split("-").map(Number)
    // Un día de esa semana ISO (el jueves está siempre en ella) y hacia atrás de 7 en 7
    const thursday = new Date(Date.UTC(y, 0, 4 + (w - 1) * 7))
    const keys = Array.from({ length: n }, (_, i) => {
        const d = subWeeks(thursday, i)
        return `${getISOWeekYear(d)}-${String(getISOWeek(d)).padStart(2, "0")}`
    })
    const docs = await TOTWModel.find({ weekIso: { $in: keys } }, { weekIso: 1, weekNumber: 1 }).lean<{ weekIso: string; weekNumber: number }[]>()
    const byWeek = new Map(docs.map((d) => [d.weekIso, d.weekNumber]))
    return keys.map((week) => {
        const { start, end } = getWeekRangeFromKey(week)
        return { week, start: start.toISOString(), end: end.toISOString(), weekNumber: byWeek.get(week) ?? null }
    })
}

/** El TOTW del domingo está apagado desde el panel (ajustes del club). Rehacer uno a mano sigue funcionando */
const totwAutoOff = async () => {
    const settings = await loadClubSettings().catch(() => null)
    if (settings && !settings.worker.totwAuto) {
        console.info("[TOTW] Cálculo automático apagado (ajustes del club)")
        return true
    }
    return false
}

export const scheduleTOTWJob = async () => {
    console.log("[TOTW] TOTW job scheduled")
    if (await totwAutoOff()) console.info("[TOTW] Sin comprobación al arrancar")
    else if (FORCE_RECALCULATE) {
        console.info("[TOTW] Force recalculate enabled, checking latest finished week...")
        // Como la sincronización y el recálculo: escribe logros, así que va por la misma cola
        runExclusive(() => checkMissedTOTW(true), "totw").catch((err) => console.error("[TOTW] Error:", err))
    } else {
        console.log("[TOTW] Force recalculate disabled, running standard startup check...")
        runExclusive(() => checkMissedTOTW(false), "totw").catch((err) => console.error("[TOTW] Error:", err))
    }

    console.log(`[TOTW] Cron schedule set to: ${TOTW_CRON_SCHEDULE} in ${TIMEZONE}`);
    cron.schedule(TOTW_CRON_SCHEDULE, async () => {
        if (await totwAutoOff()) return
        console.info("[TOTW] Calculating team of the week...")
        const week = getCurrentWeekKey()
        await runExclusive(() => calculateAndSaveTOTW(week), "totw")
        console.info("[TOTW] Done")
    }, {
        timezone: TIMEZONE
    })
}