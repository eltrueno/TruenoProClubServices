<script setup lang="ts">
/**
 * Ajustes › Notificaciones: qué te avisa y dónde, todo en un sitio.
 * - La tabla: cada tipo (filas) en la web (la campana de las webs de los clubes) y por push (al móvil
 *   u ordenador aunque no tengas la web abierta). Todo en el auth (`INotifyPrefs`, /api/notify/prefs):
 *   cada interruptor se guarda al pulsarlo.
 * - Las tarjetas emergentes de la web (`notifyToasts`, en la cuenta).
 * - Push: en qué dispositivos llegan (PushDevices).
 * Todo vale para todos los clubes y todos tus dispositivos, salvo activar el push, que es de cada uno.
 */
import { computed, onMounted, ref, watch } from "vue"
import { notifySettingsOf, type INotifyPrefs, type INotifySettings, type IPushState, type NotifyChannel, type NotifyKind } from "@trueno-proclub-services/shared"
import { NOTIFIER_URL } from "@/config/site"
import { useAccount } from "@/composables/useAccount"
import { updateNotifySettings } from "@/lib/auth"
import { authApi } from "@/lib/api"
import { pushSupport, type PushSupport } from "@/lib/push"
import { toast } from "@/lib/toast"
import PushDevices from "./PushDevices.vue"

interface Row { kind: NotifyKind; title: string; text: string }

const ROWS: Row[] = [
    { kind: "achievement", title: "Mis logros", text: "Los que consigues y tus hitos." },
    { kind: "match", title: "Mis partidos", text: "Cada partido en el que juegas: resultado, tus goles y tu nota." },
    { kind: "streak", title: "Mis rachas", text: "Cuando crecen y cuándo se te cortan (por push, solo cuando crecen)." },
    { kind: "totm", title: "TOTM del derbi", text: "Cuando sales en el once del mes." },
    { kind: "teamStreak", title: "Rachas del equipo", text: "Victorias seguidas, sin perder… de tu club." },
    { kind: "stream", title: "Directos", text: "Cuando Mr Casemuro empieza directo en Twitch." },
    { kind: "account", title: "Mi cuenta", text: "Subes de nivel, ganas o pierdes un título, se vota al jugador del mes, te vinculan a tu jugador, rechazan la solicitud o te cambian la foto." },
    { kind: "market", title: "Mercado de fichajes", text: "Tus anuncios: alguien te escribe, se publica uno que encaja, caducan o los mueve un admin. Necesita tu Discord conectado." },
]
const ADMIN_ROW: Row = { kind: "admin", title: "Solicitudes (admins)", text: "Cuando alguien pide vincular su cuenta a un jugador." }

const { user } = useAccount()
const rows = computed(() => (user.value?.role === "admin" ? [...ROWS, ADMIN_ROW] : ROWS))

// ── Qué y dónde (en el auth) ──
const prefs = ref<INotifyPrefs | null>(null)
const prefsError = ref(false)
const saving = ref<`${NotifyChannel}:${NotifyKind}` | null>(null)

async function loadPrefs() {
    prefsError.value = false
    try {
        prefs.value = await authApi.notifyPrefs()
    } catch {
        prefsError.value = true
    }
}

async function setPref(channel: NotifyChannel, kind: NotifyKind, value: boolean) {
    if (!prefs.value || saving.value) return
    const before = prefs.value
    prefs.value = { ...before, [channel]: { ...before[channel], [kind]: value } }
    saving.value = `${channel}:${kind}`
    try {
        prefs.value = await authApi.setNotifyPref({ channel, kind, value })
    } catch {
        prefs.value = before
        toast("No se ha podido guardar", "error")
    } finally {
        saving.value = null
    }
}

// ── Tarjetas emergentes (en la cuenta) ──
const toasts = ref(notifySettingsOf(user.value as Partial<INotifySettings> | null).notifyToasts)
const savingToasts = ref(false)
// Si la sesión se refresca (otra pestaña, otro dispositivo), se pone al día; no mientras se guarda
watch(() => notifySettingsOf(user.value as Partial<INotifySettings> | null).notifyToasts, (v) => { if (!savingToasts.value) toasts.value = v })
async function setToasts(value: boolean) {
    if (savingToasts.value) return
    toasts.value = value
    savingToasts.value = true
    const { error } = await updateNotifySettings({ notifyToasts: value })
    if (error) {
        toasts.value = !value
        toast(error.status === 403 ? "El servicio de cuentas ha rechazado el cambio" : "No se ha podido guardar", "error")
    } else if (user.value) Object.assign(user.value, { notifyToasts: value })
    savingToasts.value = false
}

// ── Push (dispositivos) ──
const support = ref<PushSupport>("unsupported")
const pushState = ref<IPushState | null>(null)
const pushError = ref(false)
/** Se pueden elegir los tipos de push (aunque aún no esté activado en ningún dispositivo) */
const pushUsable = computed(() => support.value !== "unsupported" && !!pushState.value?.enabled)

async function loadPush() {
    pushError.value = false
    try {
        pushState.value = await authApi.pushState()
    } catch {
        pushError.value = true
    }
}
onMounted(() => {
    support.value = pushSupport()
    void loadPrefs()
    void loadPush()
})
</script>

<template>
    <section class="rounded-box bg-base-200 shadow-md p-4 sm:p-6" aria-labelledby="notificaciones">
        <h2 id="notificaciones" class="scroll-mt-24 text-xs font-black text-base-content/75 mb-2 uppercase tracking-widest">Notificaciones</h2>
        <p class="text-xs text-base-content/75 mb-4 leading-relaxed">
            Qué te avisa y dónde. Se guarda al momento y vale para todos los clubes.
            <a v-if="NOTIFIER_URL" href="/notificaciones" class="link font-semibold">Ver todas mis notificaciones</a>
        </p>

        <!-- Qué y dónde -->
        <div v-if="prefsError" class="flex items-center justify-between gap-3 rounded-box bg-base-100 p-3 sm:p-4 text-sm mb-3">
            <span>No se han podido cargar tus preferencias.</span>
            <button class="btn btn-sm" @click="loadPrefs()">Reintentar</button>
        </div>
        <table v-else class="w-full text-sm">
            <thead>
                <tr class="text-xs text-base-content/70">
                    <th scope="col" class="text-left font-bold pb-2"><span class="sr-only">Tipo</span></th>
                    <th scope="col" class="w-16 sm:w-24 pb-2 font-bold">
                        <span class="flex flex-col items-center gap-0.5">
                            <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M14.857 17.082a23.848 23.848 0 0 0 5.454-1.31A8.967 8.967 0 0 1 18 9.75V9A6 6 0 0 0 6 9v.75a8.967 8.967 0 0 1-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 0 1-5.714 0m5.714 0a3 3 0 1 1-5.714 0" /></svg>
                            En la web
                        </span>
                    </th>
                    <th scope="col" class="w-16 sm:w-24 pb-2 font-bold">
                        <span class="flex flex-col items-center gap-0.5">
                            <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M10.5 1.5H8.25A2.25 2.25 0 0 0 6 3.75v16.5a2.25 2.25 0 0 0 2.25 2.25h7.5A2.25 2.25 0 0 0 18 20.25V3.75a2.25 2.25 0 0 0-2.25-2.25H13.5m-3 0V3h3V1.5m-3 0h3m-3 18.75h3" /></svg>
                            Push
                        </span>
                    </th>
                </tr>
            </thead>
            <tbody class="divide-y divide-base-content/10">
                <tr v-for="r in rows" :key="r.kind">
                    <th scope="row" class="text-left font-normal py-2.5 pr-2">
                        <span class="block font-medium">{{ r.title }}</span>
                        <span class="block text-xs text-base-content/70">{{ r.text }}</span>
                    </th>
                    <td class="text-center">
                        <span v-if="!prefs" class="skeleton inline-block h-5 w-9 rounded-full align-middle" aria-hidden="true"></span>
                        <input v-else type="checkbox" class="toggle toggle-primary toggle-sm" :aria-label="`${r.title}: en la web`"
                            :checked="prefs.web[r.kind]" :disabled="!!saving" @change="setPref('web', r.kind, ($event.target as HTMLInputElement).checked)" />
                    </td>
                    <td class="text-center">
                        <span v-if="!prefs || (!pushState && !pushError && support !== 'unsupported')" class="skeleton inline-block h-5 w-9 rounded-full align-middle" aria-hidden="true"></span>
                        <input v-else type="checkbox" class="toggle toggle-primary toggle-sm" :aria-label="`${r.title}: push`"
                            :checked="prefs.push[r.kind]" :disabled="!pushUsable || !!saving"
                            @change="setPref('push', r.kind, ($event.target as HTMLInputElement).checked)" />
                    </td>
                </tr>
            </tbody>
        </table>
        <p class="text-xs text-base-content/70 mt-3 leading-relaxed">
            <b class="font-semibold">En la web</b>: en la campana de las webs de los clubes.
            <b class="font-semibold">Push</b>: notificación en el móvil u ordenador, aunque no tengas ninguna web abierta.
        </p>

        <!-- Tarjetas emergentes (solo web) -->
        <label class="flex items-center justify-between gap-4 cursor-pointer rounded-box bg-base-100 p-3 sm:p-4 mt-4">
            <span>
                <span class="block text-sm font-medium">Tarjetas emergentes en la web</span>
                <span class="block text-xs text-base-content/70">La que sale abajo con un partido nuevo, el TOTM del derbi o un logro tuyo. Los avisos que manda el club salen igual.</span>
            </span>
            <input type="checkbox" class="toggle toggle-primary toggle-sm shrink-0" :checked="toasts" :disabled="savingToasts"
                @change="setToasts(($event.target as HTMLInputElement).checked)" />
        </label>

        <!-- Push: en qué dispositivos -->
        <div class="mt-6">
            <h3 id="push" class="scroll-mt-24 text-xs font-black text-base-content/75 mb-2 uppercase tracking-widest">Push en tus dispositivos</h3>

            <div v-if="support === 'ios-install'" class="rounded-box bg-base-100 p-3 sm:p-4 text-sm leading-relaxed">
                <p class="font-bold mb-1">En iPhone y iPad, primero instálala</p>
                <ol class="list-decimal ml-5 text-xs text-base-content/80 space-y-0.5">
                    <li>Toca <span class="font-semibold">Compartir</span> (el cuadrado con la flecha) en Safari.</li>
                    <li>Elige <span class="font-semibold">Añadir a pantalla de inicio</span>.</li>
                    <li>Abre Casemuro desde ese icono y vuelve aquí para activarlas.</li>
                </ol>
                <p class="text-xs text-base-content/70 mt-2">Hace falta iOS 16.4 o más nuevo.</p>
            </div>
            <p v-else-if="support === 'unsupported'" class="rounded-box bg-base-100 p-3 sm:p-4 text-sm text-base-content/80">
                Este navegador no admite notificaciones push. Prueba con Chrome, Edge, Firefox o Safari actualizados.
            </p>
            <div v-else-if="pushError" class="flex items-center justify-between gap-3 rounded-box bg-base-100 p-3 sm:p-4 text-sm">
                <span>No se ha podido cargar.</span>
                <button class="btn btn-sm" @click="loadPush()">Reintentar</button>
            </div>
            <div v-else-if="!pushState" class="skeleton h-16 w-full" aria-busy="true"></div>
            <p v-else-if="!pushState.enabled" class="rounded-box bg-base-100 p-3 sm:p-4 text-sm text-base-content/80">
                Las notificaciones push no están disponibles ahora mismo.
            </p>
            <PushDevices v-else :support="support" :state="pushState" @changed="loadPush" />
        </div>
    </section>
</template>
