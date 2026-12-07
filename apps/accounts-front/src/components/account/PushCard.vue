<script setup lang="ts">
/**
 * Ajustes › Avisos en el móvil (notificaciones push): llegan aunque no tengas ninguna web abierta.
 * Se activan en cada dispositivo (el permiso se pide al pulsar), y se elige qué tipos se quieren
 * (vale para todos los dispositivos de la cuenta). Ver src/lib/push.ts.
 */
import { computed, onBeforeUnmount, onMounted, ref } from "vue"
import { PUSH_DEFAULTS, type IPushPrefs, type IPushState } from "@trueno-proclub-services/shared"
import { authApi, ApiError } from "@/lib/api"
import { currentSubscription, disableHere, enableHere, forgetHere, isStandalone, onInstallable, permission, promptInstall, pushSupport, thisDeviceId, type PushSupport } from "@/lib/push"
import { relativeTime } from "@/lib/format"
import { toast } from "@/lib/toast"

const TYPES: { key: keyof IPushPrefs; title: string; text: string }[] = [
    { key: "achievement", title: "Mis logros", text: "Cuando consigues un logro o un hito (los de un partido, juntos en uno)." },
    { key: "account", title: "Mi cuenta", text: "Cuando vinculan tu cuenta a tu jugador, rechazan la solicitud o te cambian la foto." },
]

const support = ref<PushSupport>("unsupported")
const state = ref<IPushState | null>(null)
const loadError = ref(false)
const perm = ref<NotificationPermission>("default")
/** Este navegador tiene el push activado (y la cuenta lo tiene en su lista) */
const here = ref(false)
const hereId = ref<string | null>(null)
const busy = ref<"" | "enable" | "disable" | "test" | "prefs" | `remove:${string}`>("")
const canInstall = ref(false)
const installed = ref(false)
let stopInstall: (() => void) | null = null

const prefs = computed<IPushPrefs>(() => state.value?.prefs ?? PUSH_DEFAULTS)
const otherDevices = computed(() => (state.value?.devices ?? []).filter((d) => d.id !== hereId.value))

async function load() {
    loadError.value = false
    try {
        state.value = await authApi.pushState()
    } catch {
        loadError.value = true
        return
    }
    perm.value = support.value === "ok" ? permission() : "default"
    const sub = support.value === "ok" ? await currentSubscription().catch(() => null) : null
    const id = thisDeviceId()
    const listed = !!id && state.value.devices.some((d) => d.id === id)
    // Quitado desde otro dispositivo (o caducado): aquí ya no vale, se olvida
    if (sub && !listed) await forgetHere().catch(() => {})
    here.value = !!sub && listed
    hereId.value = here.value ? id : null
}

onMounted(() => {
    support.value = pushSupport()
    installed.value = isStandalone()
    stopInstall = onInstallable((can) => { canInstall.value = can })
    void load()
})
onBeforeUnmount(() => stopInstall?.())

const errorText = (e: unknown) => {
    if (e instanceof ApiError && e.code === "PUSH_DISABLED") return "Los avisos no están disponibles ahora mismo"
    if (e instanceof DOMException && e.name === "NotAllowedError") return "El navegador no ha dejado activarlos"
    if (e instanceof DOMException && e.name === "AbortError") return "El servicio de avisos del navegador no responde: prueba otra vez"
    return "No se han podido activar"
}

async function enable() {
    if (!state.value?.publicKey || busy.value) return
    busy.value = "enable"
    try {
        perm.value = await enableHere(state.value.publicKey)
        if (perm.value === "granted") {
            await load()
            toast("Avisos activados en este dispositivo")
        } else if (perm.value === "denied") toast("Has bloqueado los avisos en este navegador", "error")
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
        await load()
        toast("Avisos desactivados en este dispositivo")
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
        if (r.removed) await load()
    } catch (e) {
        toast(e instanceof ApiError && e.code === "TOO_SOON" ? "Espera unos segundos antes de otra prueba" : "No se ha podido enviar la prueba", "error")
    } finally {
        busy.value = ""
    }
}

async function setPref(key: keyof IPushPrefs, value: boolean) {
    if (!state.value || busy.value) return
    busy.value = "prefs"
    const before = state.value.prefs
    state.value.prefs = { ...before, [key]: value }
    try {
        state.value.prefs = await authApi.pushSetPrefs({ [key]: value })
    } catch {
        state.value.prefs = before
        toast("No se ha podido guardar", "error")
    } finally {
        busy.value = ""
    }
}

async function removeDevice(id: string) {
    if (busy.value) return
    busy.value = `remove:${id}`
    try {
        await authApi.pushRemoveDevice(id)
        await load()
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
    <section class="rounded-box bg-base-200 shadow-md p-6" aria-labelledby="avisos-movil">
        <h2 id="avisos-movil" class="scroll-mt-24 text-xs font-black text-base-content/75 mb-2 uppercase tracking-widest">Avisos en el móvil</h2>
        <p class="text-xs text-base-content/75 mb-4 leading-relaxed">
            Notificaciones como las de cualquier app, aunque no tengas ninguna web abierta. Se activan en cada dispositivo.
        </p>

        <!-- iPhone / iPad sin instalar -->
        <div v-if="support === 'ios-install'" class="rounded-box bg-base-100 p-4 text-sm leading-relaxed">
            <p class="font-bold mb-1">En iPhone y iPad, primero instálala</p>
            <ol class="list-decimal ml-5 text-xs text-base-content/80 space-y-0.5">
                <li>Toca <span class="font-semibold">Compartir</span> (el cuadrado con la flecha) en Safari.</li>
                <li>Elige <span class="font-semibold">Añadir a pantalla de inicio</span>.</li>
                <li>Abre Casemuro desde ese icono y vuelve aquí para activarlos.</li>
            </ol>
            <p class="text-xs text-base-content/70 mt-2">Hace falta iOS 16.4 o más nuevo.</p>
        </div>
        <p v-else-if="support === 'unsupported'" class="rounded-box bg-base-100 p-4 text-sm text-base-content/80">
            Este navegador no admite notificaciones push. Prueba con Chrome, Edge, Firefox o Safari actualizados.
        </p>

        <template v-else>
            <div v-if="!state && !loadError" class="flex flex-col gap-2" aria-busy="true">
                <div class="skeleton h-14 w-full"></div>
                <div class="skeleton h-10 w-2/3"></div>
            </div>
            <div v-else-if="loadError" class="flex items-center justify-between gap-3 rounded-box bg-base-100 p-4 text-sm">
                <span>No se ha podido cargar.</span>
                <button class="btn btn-sm" @click="load()">Reintentar</button>
            </div>
            <p v-else-if="state && !state.enabled" class="rounded-box bg-base-100 p-4 text-sm text-base-content/80">
                Los avisos no están disponibles ahora mismo.
            </p>

            <template v-else-if="state">
                <!-- Este dispositivo -->
                <div class="rounded-box bg-base-100 p-4 flex flex-wrap items-center justify-between gap-3">
                    <div class="min-w-0">
                        <p class="text-sm font-bold flex items-center gap-2">
                            <span class="inline-block size-2 rounded-full" :class="here ? 'bg-success' : 'bg-base-content/30'" aria-hidden="true"></span>
                            {{ here ? "Activados en este dispositivo" : "Desactivados en este dispositivo" }}
                        </p>
                        <p v-if="perm === 'denied'" class="text-xs text-error mt-1">
                            Los has bloqueado en este navegador: permítelos en los ajustes del sitio (el candado de la barra de direcciones) y vuelve a intentarlo.
                        </p>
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

                <!-- Qué tipos -->
                <div class="flex flex-col gap-3 mt-4">
                    <label v-for="t in TYPES" :key="t.key" class="flex items-center justify-between gap-4 cursor-pointer">
                        <span>
                            <span class="block text-sm font-medium">{{ t.title }}</span>
                            <span class="block text-xs text-base-content/70">{{ t.text }}</span>
                        </span>
                        <input type="checkbox" class="toggle toggle-primary toggle-sm shrink-0" :checked="prefs[t.key]" :disabled="busy === 'prefs'"
                            @change="setPref(t.key, ($event.target as HTMLInputElement).checked)" />
                    </label>
                </div>

                <!-- Otros dispositivos -->
                <div v-if="otherDevices.length" class="mt-5">
                    <h3 class="text-xs font-bold text-base-content/75 mb-2">Otros dispositivos con avisos</h3>
                    <ul class="flex flex-col gap-2">
                        <li v-for="d in otherDevices" :key="d.id" class="flex items-center justify-between gap-3 rounded-box bg-base-100 px-3 py-2">
                            <span class="min-w-0">
                                <span class="block text-sm font-medium truncate">{{ d.label }}</span>
                                <span class="block text-xs text-base-content/70">
                                    Activado {{ relativeTime(d.createdAt) }}<template v-if="d.lastSentAt"> · último aviso {{ relativeTime(d.lastSentAt) }}</template>
                                </span>
                            </span>
                            <button class="btn btn-xs btn-ghost text-error" :disabled="!!busy" :aria-label="`Quitar ${d.label}`" @click="removeDevice(d.id)">
                                <span v-if="busy === `remove:${d.id}`" class="loading loading-spinner loading-xs"></span>
                                Quitar
                            </button>
                        </li>
                    </ul>
                </div>
            </template>
        </template>

        <!-- Instalar como app (Android / escritorio): el navegador decide si se puede -->
        <div v-if="canInstall && !installed" class="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-base-content/10 pt-4">
            <p class="text-xs text-base-content/75">Instálala como app: icono en el móvil y avisos más a mano.</p>
            <button class="btn btn-sm btn-outline" @click="install">Instalar app</button>
        </div>
    </section>
</template>
