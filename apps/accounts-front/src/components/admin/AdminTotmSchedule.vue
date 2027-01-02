<script setup lang="ts">
/** Cuándo sale el TOTM del derbi. Es uno para todos los clubes: vale el api de cualquiera. Un cambio vale desde el mes en juego */
import { computed, onMounted, ref } from "vue"
import { TOTM_MAX_DAYS, TOTM_NOTICE_MINUTES, parseTotmSchedule, totmClosesAt, totmName, withTotmSchedule, type ITotmScheduleInfo } from "@trueno-proclub-services/shared"
import { ApiError, clubApi } from "@/lib/api"
import type { ClubLink } from "@/config/site"
import { toast } from "@/lib/toast"

const props = defineProps<{ clubs: ClubLink[] }>()
const emit = defineEmits<{ saved: [] }>()

const DAY_LABEL: Record<number, string> = { [-1]: "El penúltimo día del mes", 0: "El último día del mes", 1: "El día 1 del mes siguiente" }
const DAYS = Array.from({ length: TOTM_MAX_DAYS * 2 + 1 }, (_, i) => i - TOTM_MAX_DAYS)
    .map((value) => ({ value, label: DAY_LABEL[value] ?? (value < 0 ? `${-value} días antes del último` : `El día ${value} del mes siguiente`) }))

/** undefined: cargando; null: no contesta nadie */
const info = ref<ITotmScheduleInfo | null | undefined>(undefined)
const day = ref(0)
const time = ref("21:00")
const saving = ref(false)
const pad = (n: number) => String(n).padStart(2, "0")
function show(i: ITotmScheduleInfo) {
    info.value = i
    day.value = i.schedule.day
    time.value = `${pad(i.schedule.hour)}:${pad(i.schedule.minute)}`
}
async function load() {
    for (const c of props.clubs) {
        try { return show(await clubApi(c).admin.totmSchedule()) } catch { /* al siguiente */ }
    }
    info.value = null
}
onMounted(load)

const wanted = computed(() => { const [hour, minute] = time.value.split(":").map(Number); return parseTotmSchedule({ day: day.value, hour, minute }) })
const changed = computed(() => !!info.value && JSON.stringify(wanted.value) !== JSON.stringify(info.value.schedule))
/** Cuándo saldría con lo elegido; null si ya ha pasado o está al caer */
const closesAt = computed(() => {
    if (!info.value || !wanted.value) return null
    if (!changed.value) return info.value.closesAt
    const changes = withTotmSchedule(wanted.value, info.value.changes)
    return changes && totmClosesAt(info.value.period, changes)
})
const when = (at: string | number) => new Date(at).toLocaleString("es-ES", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Madrid" })

async function save() {
    if (!wanted.value) return
    saving.value = true
    try {
        show(await clubApi(props.clubs[0]!).admin.saveTotmSchedule(wanted.value))
        toast(`El ${totmName(info.value!.period)} sale el ${when(info.value!.closesAt)}`, "success")
        emit("saved")
    } catch (e) {
        toast(`No se ha podido guardar (${e instanceof ApiError ? e.message : "error inesperado"})`, "error")
    } finally {
        saving.value = false
    }
}
</script>

<template>
    <section>
        <h3 class="font-black mb-1">Cuándo sale el TOTM del derbi</h3>
        <p class="text-sm text-base-content/70 mb-3">Hora de Madrid, para todos los clubes. El cambio vale desde el mes que se está jugando; lo que se juegue después de publicarlo cuenta para el siguiente.</p>
        <div class="rounded-box bg-base-200 p-3 sm:p-4 max-w-2xl">
            <div v-if="info === undefined" class="skeleton h-8"></div>
            <p v-else-if="info === null" class="text-sm text-error">El api no contesta.</p>
            <form v-else class="flex flex-col gap-2" @submit.prevent="save">
                <div class="flex flex-wrap items-center gap-2">
                    <select v-model.number="day" class="select select-sm flex-1 min-w-52" aria-label="Día en el que sale">
                        <option v-for="d in DAYS" :key="d.value" :value="d.value">{{ d.label }}</option>
                    </select>
                    <input v-model="time" type="time" required class="input input-sm w-28" aria-label="Hora a la que sale" />
                    <button type="submit" class="btn btn-sm btn-primary" :disabled="!changed || !closesAt || saving">
                        <span v-if="saving" class="loading loading-spinner loading-xs"></span>
                        Guardar
                    </button>
                </div>
                <p class="text-sm" :class="wanted && !closesAt ? 'text-error' : 'text-base-content/75'" aria-live="polite">
                    <template v-if="closesAt">El {{ totmName(info.period) }} {{ changed ? "saldría" : "sale" }} el {{ when(closesAt) }}.</template>
                    <template v-else-if="wanted">Así el {{ totmName(info.period) }} ya tendría que haber salido. Tiene que ser dentro de {{ TOTM_NOTICE_MINUTES }} minutos o más.</template>
                    <template v-else>Pon una hora.</template>
                </p>
            </form>
        </div>
    </section>
</template>
