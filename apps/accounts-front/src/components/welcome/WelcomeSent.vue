<script setup lang="ts">
/** Bienvenida, paso 3: la solicitud está enviada; mientras, activar los avisos en este dispositivo y conectar Discord (opcionales) */
import { computed, onMounted, ref } from "vue"
import type { ILinkRequest, IPushState } from "@trueno-proclub-services/shared"
import { useAccount } from "@/composables/useAccount"
import { authApi } from "@/lib/api"
import { currentSubscription, enableHere, permission, pushSupport, thisDeviceId, type PushSupport } from "@/lib/push"

const props = defineProps<{ request: ILinkRequest; busy: boolean; discordMessage: { ok: boolean; text: string } | null; back: string }>()
const emit = defineEmits<{ change: [] }>()

const { user, linkDiscord } = useAccount()

// ── Avisos en este dispositivo ──
const support = ref<PushSupport>("unsupported")
const push = ref<IPushState | null>(null)
const pushHere = ref(false)
const pushBusy = ref(false)
const pushText = ref("")
const canPush = computed(() => support.value === "ios-install" || (support.value === "ok" && !!push.value?.enabled && !!push.value.publicKey))

async function enablePush() {
    if (pushBusy.value || !push.value?.publicKey) return
    pushBusy.value = true
    pushText.value = ""
    try {
        const result = await enableHere(push.value.publicKey)
        pushHere.value = result === "granted"
        if (result === "denied") pushText.value = "Los has bloqueado en este navegador. Permítelos en los ajustes del sitio y vuelve a probar."
    } catch (e) {
        console.error("[push]", e)
        pushText.value = "No se han podido activar. Prueba otra vez."
    } finally {
        pushBusy.value = false
    }
}

// ── Discord ──
const discordEnabled = ref(false)
const discordBusy = ref(false)
const discordError = ref("")
async function connectDiscord() {
    discordBusy.value = true
    discordError.value = ""
    try {
        await linkDiscord(props.back) // navega a Discord
    } catch (e) {
        console.error("[bienvenida] Discord", e)
        discordError.value = "No se ha podido conectar con Discord. Inténtalo de nuevo."
        discordBusy.value = false
    }
}

onMounted(async () => {
    support.value = pushSupport()
    const [state, discord] = await Promise.allSettled([support.value === "ok" ? authApi.pushState() : null, authApi.discordStatus()])
    if (discord.status === "fulfilled") discordEnabled.value = discord.value.enabled
    if (state.status !== "fulfilled" || !state.value) return
    push.value = state.value
    const id = thisDeviceId()
    pushHere.value = permission() === "granted" && state.value.devices.some((d) => d.id === id) && !!(await currentSubscription().catch(() => null))
})
</script>

<template>
    <div>
        <ul class="space-y-3">
            <li v-if="canPush" class="rounded-box bg-base-200 p-4 ring-1 ring-base-content/10">
                <div class="flex items-center gap-3">
                    <span class="grid size-10 shrink-0 place-items-center rounded-full bg-base-300">
                        <svg class="size-5" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M14.857 17.082a23.848 23.848 0 0 0 5.454-1.31A8.967 8.967 0 0 1 18 9.75V9A6 6 0 0 0 6 9v.75a8.967 8.967 0 0 1-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 0 1-5.714 0m5.714 0a3 3 0 1 1-5.714 0" /></svg>
                    </span>
                    <div class="min-w-0 flex-1">
                        <p class="font-bold">Avisos en este dispositivo</p>
                        <p class="text-sm text-base-content/75">Cuando te aprueben, y tus logros.</p>
                    </div>
                    <span v-if="pushHere" class="badge badge-success badge-soft shrink-0" role="status">Activados</span>
                    <button v-else-if="support === 'ok'" type="button" class="btn btn-sm shrink-0 bg-base-300 border-base-content/20" :disabled="pushBusy" aria-label="Activar los avisos en este dispositivo" @click="enablePush">
                        <span v-if="pushBusy" class="loading loading-spinner loading-xs"></span>Activar
                    </button>
                </div>
                <p v-if="support === 'ios-install'" class="mt-3 text-sm text-base-content/80">
                    En iPhone hay que instalarla antes: toca <b>Compartir</b> en Safari, <b>Añadir a pantalla de inicio</b> y ábrela desde el icono.
                </p>
                <p v-if="pushText" class="mt-3 text-sm text-error" role="alert">{{ pushText }}</p>
            </li>
            <li v-if="discordEnabled || user?.discordId" class="rounded-box bg-base-200 p-4 ring-1 ring-base-content/10">
                <div class="flex items-center gap-3">
                    <span class="grid size-10 shrink-0 place-items-center rounded-full bg-[#5865F2]/15 text-[#5865F2]">
                        <svg class="size-5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.211.375-.445.865-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.74 19.74 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.1 13.1 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.291a.074.074 0 0 1 .078-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.3 12.3 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.029ZM8.02 15.331c-1.183 0-2.157-1.086-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.095 2.157 2.42 0 1.332-.956 2.418-2.157 2.418Zm7.975 0c-1.183 0-2.157-1.086-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.095 2.157 2.42 0 1.332-.946 2.418-2.157 2.418Z" /></svg>
                    </span>
                    <div class="min-w-0 flex-1">
                        <p class="font-bold">Discord</p>
                        <p class="text-sm text-base-content/75 break-words">{{ user?.discordId ? user.discordName ?? "Conectado" : "Así el admin sabe que eres tú." }}</p>
                    </div>
                    <span v-if="user?.discordId" class="badge badge-success badge-soft shrink-0">Conectado</span>
                    <button v-else type="button" class="btn btn-sm shrink-0 bg-base-300 border-base-content/20" :disabled="discordBusy" aria-label="Conectar Discord" @click="connectDiscord">
                        <span v-if="discordBusy" class="loading loading-spinner loading-xs"></span>Conectar
                    </button>
                </div>
                <p v-if="discordError || (discordMessage && !discordMessage.ok)" class="mt-3 text-sm text-error" role="alert">{{ discordError || discordMessage?.text }}</p>
            </li>
        </ul>
        <p class="mt-4 text-sm text-base-content/75">
            ¿No eres {{ request.playerName }}?
            <button type="button" class="link font-semibold" :disabled="busy" @click="emit('change')">Cambiar de jugador</button>
        </p>
    </div>
</template>
