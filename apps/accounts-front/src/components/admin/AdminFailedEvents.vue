<script setup lang="ts">
/**
 * Lo que el worker o el notifier no han podido hacer ni tras reintentarlo (`<cola>.failed` de RabbitMQ):
 * qué es, por qué ha fallado, y volver a mandarlo o descartarlo. Solo sale si hay alguno.
 */
import { ref, watch } from "vue"
import type { IFailedEvent } from "@trueno-proclub-services/shared"
import { ApiError, clubApi } from "@/lib/api"
import type { ClubLink } from "@/config/site"
import { relativeTime } from "@/lib/format"
import { toast } from "@/lib/toast"

const props = defineProps<{ club: ClubLink; count: number }>()
const emit = defineEmits<{ changed: [] }>()

const open = ref(false)
const items = ref<IFailedEvent[] | null>(null)
const failed = ref(false)
const busy = ref(false)
/** El que espera el segundo toque para descartarse */
const sure = ref<string | null>(null)

async function load() {
    failed.value = false
    try {
        items.value = await clubApi(props.club).admin.failedEvents()
    } catch {
        failed.value = true
    }
}
function onToggle(e: Event) {
    open.value = (e.target as HTMLDetailsElement).open
    if (open.value) void load()
}
watch(() => props.count, () => { if (open.value) void load() })

const many = (n: number) => `${n} ${n === 1 ? "tarea" : "tareas"}`
async function settle(what: "retry" | "discard", ids: string[] | null) {
    busy.value = true
    sure.value = null
    try {
        const { count } = await clubApi(props.club).admin.settleFailedEvents(what, ids)
        toast(`${props.club.name}: ${count ? `${many(count)} ${what === "retry" ? "en marcha otra vez" : count === 1 ? "descartada" : "descartadas"}` : "ya no estaba"}`, "success")
        await load()
        emit("changed")
    } catch (e) {
        toast(`${props.club.name}: no se ha podido (${e instanceof ApiError && e.code === "EVENTS_UNAVAILABLE" ? "el api no tiene conexión con RabbitMQ" : "error inesperado"})`, "error")
    } finally {
        busy.value = false
    }
}
const SERVICE = { worker: "Worker", notifier: "Notifier" } as const
</script>

<template>
    <details class="group rounded-xl bg-warning/10 text-sm" @toggle="onToggle">
        <summary class="flex cursor-pointer list-none items-center gap-2.5 px-3 py-2.5 select-none">
            <span class="size-2.5 shrink-0 rounded-full bg-warning" aria-hidden="true"></span>
            <span class="min-w-0 flex-1">
                <b class="block">{{ many(count) }} sin hacer</b>
                <span class="text-xs text-base-content/70">Han fallado todas las veces. Míralos y reinténtalos.</span>
            </span>
            <svg class="size-4 shrink-0 transition-transform group-open:rotate-90" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="m9 5 7 7-7 7" /></svg>
        </summary>
        <div class="px-3 pb-3">
            <p v-if="failed" class="text-error">No se han podido cargar.</p>
            <div v-else-if="!items" class="skeleton h-16" aria-busy="true"></div>
            <p v-else-if="!items.length" class="text-base-content/70">Ya no queda ninguno.</p>
            <template v-else>
                <ul class="divide-y divide-base-content/10">
                    <li v-for="e in items" :key="e.id" class="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2.5">
                        <div class="min-w-0 flex-1 basis-56">
                            <p class="font-bold">{{ e.label }}<span v-if="e.detail" class="font-normal text-base-content/70"> · {{ e.detail }}</span></p>
                            <p class="wrap-anywhere text-xs text-base-content/70">{{ SERVICE[e.service] }} · {{ relativeTime(e.failedAt) ?? "—" }} · {{ e.error || "sin detalle" }}</p>
                        </div>
                        <div class="flex gap-1.5">
                            <button type="button" class="btn btn-sm btn-ghost" :class="{ 'text-error': sure === e.id }" :disabled="busy" @click="sure === e.id ? settle('discard', [e.id]) : (sure = e.id)">{{ sure === e.id ? "¿Seguro?" : "Descartar" }}</button>
                            <button type="button" class="btn btn-sm btn-outline" :disabled="busy" @click="settle('retry', [e.id])">Reintentar</button>
                        </div>
                    </li>
                </ul>
                <button v-if="items.length > 1" type="button" class="btn btn-sm btn-neutral mt-1" :disabled="busy" @click="settle('retry', null)">
                    <span v-if="busy" class="loading loading-spinner loading-xs"></span>Reintentar todos
                </button>
            </template>
        </div>
    </details>
</template>
