<script setup lang="ts">
/**
 * Ajustes › Notificaciones › Push: en qué dispositivos llegan. Se activan en cada uno (el permiso se
 * pide al pulsar); qué tipos se quieren se elige arriba, en la tabla (vale para todos). El estado
 * (`IPushState`) lo carga NotificationsCard y se lo pasa; al cambiar algo aquí, `changed` para que
 * lo vuelva a pedir. Ver src/lib/push.ts.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue"
import type { IPushState } from "@trueno-proclub-services/shared"
import { authApi, ApiError } from "@/lib/api"
import { currentSubscription, disableHere, enableHere, forgetHere, isStandalone, onInstallable, permission, promptInstall, thisDeviceId, type PushSupport } from "@/lib/push"
import { relativeTime } from "@/lib/format"
import { toast } from "@/lib/toast"

const props = defineProps<{ support: PushSupport; state: IPushState }>()
const emit = defineEmits<{ changed: [] }>()

const perm = ref<NotificationPermission>("default")
/** Este navegador tiene el push activado (y la cuenta lo tiene en su lista) */
const here = ref(false)
const hereId = ref<string | null>(null)
const busy = ref<"" | "enable" | "disable" | "test" | `remove:${string}`>("")
const canInstall = ref(false)
const installed = ref(false)
let stopInstall: (() => void) | null = null

const otherDevices = computed(() => props.state.devices.filter((d) => d.id !== hereId.value))

/** Con cada estado nuevo: ¿sigue activado aquí? (si lo quitaron desde otro dispositivo, se olvida) */
async function syncHere() {
    perm.value = props.support === "ok" ? permission() : "default"
    const sub = props.support === "ok" ? await currentSubscription().catch(() => null) : null
    const id = thisDeviceId()
    const listed = !!id && props.state.devices.some((d) => d.id === id)
    if (sub && !listed) await forgetHere().catch(() => {})
    here.value = !!sub && listed
    hereId.value = here.value ? id : null
}
watch(() => props.state, () => void syncHere(), { immediate: true })

onMounted(() => {
    installed.value = isStandalone()
    stopInstall = onInstallable((can) => { canInstall.value = can })
})
onBeforeUnmount(() => stopInstall?.())

const errorText = (e: unknown) => {
    if (e instanceof ApiError && e.code === "PUSH_DISABLED") return "Las notificaciones push no están disponibles ahora mismo"
    if (e instanceof DOMException && e.name === "NotAllowedError") return "El navegador no ha dejado activarlas"
    if (e instanceof DOMException && e.name === "AbortError") return "El servicio de notificaciones del navegador no responde: prueba otra vez"
    return "No se han podido activar"
}

async function enable() {
    if (!props.state.publicKey || busy.value) return
    busy.value = "enable"
    try {
        perm.value = await enableHere(props.state.publicKey)
        if (perm.value === "granted") {
            emit("changed")
            toast("Push activadas en este dispositivo")
        } else if (perm.value === "denied") toast("Has bloqueado las notificaciones en este navegador", "error")
    } catch (e) {
        console.error("[push]", e)
        toast(errorText(e), "error")
    } finally {
        busy.value = ""
    }
}

async function disable() {
    if (busy.value) return
    busy.value = "disable"
    try {
        await disableHere()
        emit("changed")
        toast("Push desactivadas en este dispositivo")
    } catch {
        toast("No se han podido desactivar", "error")
    } finally {
        busy.value = ""
    }
}

async function test() {
    if (busy.value) return
    busy.value = "test"
    try {
        const r = await authApi.pushTest()
        if (r.sent) toast(r.sent === 1 ? "Prueba enviada: debería llegarte en unos segundos" : `Prueba enviada a ${r.sent} dispositivos`)
        else toast("No hay ningún dispositivo al que mandarla", "error")
        if (r.removed) emit("changed")
    } catch (e) {
        toast(e instanceof ApiError && e.code === "TOO_SOON" ? "Espera unos segundos antes de otra prueba" : "No se ha podido enviar la prueba", "error")
    } finally {
        busy.value = ""
    }
}

async function removeDevice(id: string) {
    if (busy.value) return
    busy.value = `remove:${id}`
    try {
        await authApi.pushRemoveDevice(id)
        emit("changed")
        toast("Dispositivo quitado")
    } catch {
        toast("No se ha podido quitar", "error")
    } finally {
        busy.value = ""
    }
}

async function install() {
    if (await promptInstall()) installed.value = true
}
</script>

<template>
    <div>
        <!-- Este dispositivo -->
        <div class="rounded-box bg-base-100 p-3 sm:p-4 flex flex-wrap items-center justify-between gap-3">
            <div class="min-w-0">
                <p class="text-sm font-bold flex items-center gap-2">
                    <span class="inline-block size-2 rounded-full" :class="here ? 'bg-success' : 'bg-base-content/30'" aria-hidden="true"></span>
                    {{ here ? "Push activadas en este dispositivo" : "Push desactivadas en este dispositivo" }}
                </p>
                <p v-if="perm === 'denied'" class="text-xs text-error mt-1">
                    Las has bloqueado en este navegador: permítelas en los ajustes del sitio (el candado de la barra de direcciones) y vuelve a intentarlo.
                </p>
                <p v-else-if="!here" class="text-xs text-base-content/70 mt-1">Hasta que no las actives, aquí no te llega ninguna.</p>
            </div>
            <div class="flex flex-wrap gap-2">
                <button v-if="here" class="btn btn-sm" :disabled="!!busy" @click="disable">
                    <span v-if="busy === 'disable'" class="loading loading-spinner loading-xs"></span>
                    Desactivar
                </button>
                <button v-else class="btn btn-sm btn-primary font-bold" :disabled="!!busy || perm === 'denied'" @click="enable">
                    <span v-if="busy === 'enable'" class="loading loading-spinner loading-xs"></span>
                    Activar aquí
                </button>
                <button v-if="state.devices.length" class="btn btn-sm btn-ghost" :disabled="!!busy" @click="test">
                    <span v-if="busy === 'test'" class="loading loading-spinner loading-xs"></span>
                    Enviar prueba
                </button>
            </div>
        </div>

        <!-- Otros dispositivos -->
        <div v-if="otherDevices.length" class="mt-4">
            <h4 class="text-xs font-bold text-base-content/75 mb-2">Otros dispositivos con push</h4>
            <ul class="flex flex-col gap-2">
                <li v-for="d in otherDevices" :key="d.id" class="flex items-center justify-between gap-3 rounded-box bg-base-100 px-3 py-2">
                    <span class="min-w-0">
                        <span class="block text-sm font-medium truncate">{{ d.label }}</span>
                        <span class="block text-xs text-base-content/70">
                            Activado {{ relativeTime(d.createdAt) }}<template v-if="d.lastSentAt"> · última {{ relativeTime(d.lastSentAt) }}</template>
                        </span>
                    </span>
                    <button class="btn btn-xs btn-ghost text-error" :disabled="!!busy" :aria-label="`Quitar ${d.label}`" @click="removeDevice(d.id)">
                        <span v-if="busy === `remove:${d.id}`" class="loading loading-spinner loading-xs"></span>
                        Quitar
                    </button>
                </li>
            </ul>
        </div>

        <!-- Instalar como app (Android / escritorio): el navegador decide si se puede -->
        <div v-if="canInstall && !installed" class="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p class="text-xs text-base-content/75">Instálala como app: icono en el móvil y las notificaciones más a mano.</p>
            <button class="btn btn-sm btn-outline" @click="install">Instalar app</button>
        </div>
    </div>
</template>
