<script setup lang="ts">
/**
 * Ajustes › Notificaciones: qué te avisa en las webs de los clubes (la campana de la pastilla de la
 * cuenta y los avisos emergentes). Se guarda en la cuenta, así que vale en todas las webs y en
 * cualquier dispositivo. Sin nada guardado, NOTIFY_DEFAULTS.
 */
import { computed, ref, watch } from "vue"
import { notifySettingsOf, type INotifySettings } from "@trueno-proclub-services/shared"
import { useAccount } from "@/composables/useAccount"
import { updateNotifySettings } from "@/lib/auth"
import { toast } from "@/lib/toast"

const { user } = useAccount()

const OPTIONS: { key: keyof INotifySettings; title: string; text: string }[] = [
    { key: "notifyAchievements", title: "Mis logros", text: "Los que consigues, en la campana." },
    { key: "notifyStreaks", title: "Mis rachas", text: "Las que llevas en marcha y cuándo se te cortan, en la campana." },
    { key: "notifyTeamStreaks", title: "Rachas del equipo", text: "Las del club (victorias seguidas, sin perder…), también en la campana." },
    { key: "notifyToasts", title: "Avisos emergentes", text: "La tarjeta que sale abajo con un partido nuevo, el TOTW o un logro tuyo. Los avisos que manda el club salen igual." },
]

const saved = computed(() => notifySettingsOf(user.value as Partial<INotifySettings> | null))
const draft = ref<INotifySettings>({ ...saved.value })
watch(saved, (s) => { draft.value = { ...s } }, { immediate: true })
const dirty = computed(() => OPTIONS.some((o) => draft.value[o.key] !== saved.value[o.key]))

const saving = ref(false)
const status = ref<"" | "saved" | "error">("")
const errorText = ref("")

async function save() {
    if (!dirty.value || saving.value) return
    saving.value = true
    status.value = ""
    const { error } = await updateNotifySettings({ ...draft.value })
    if (error) {
        status.value = "error"
        errorText.value = error.status === 403 ? "El servicio de cuentas ha rechazado el cambio" : "No se ha podido guardar"
        draft.value = { ...saved.value }
        toast(errorText.value, "error")
    } else {
        if (user.value) Object.assign(user.value, draft.value)
        status.value = "saved"
        toast("Notificaciones guardadas")
        setTimeout(() => { if (status.value === "saved") status.value = "" }, 2500)
    }
    saving.value = false
}
</script>

<template>
    <section class="rounded-box bg-base-200 shadow-md p-6" aria-labelledby="notificaciones">
        <h2 id="notificaciones" class="scroll-mt-24 text-xs font-black text-base-content/75 mb-2 uppercase tracking-widest">Notificaciones</h2>
        <p class="text-xs text-base-content/75 mb-4 leading-relaxed">
            Qué te avisa en la web de tu club: la campana que hay junto a tu cuenta y los avisos que salen abajo. Vale para todos los clubes y en cualquier dispositivo.
        </p>
        <div class="flex flex-col gap-3">
            <label v-for="o in OPTIONS" :key="o.key" class="flex items-center justify-between gap-4 cursor-pointer">
                <span>
                    <span class="block text-sm font-medium">{{ o.title }}</span>
                    <span class="block text-xs text-base-content/70">{{ o.text }}</span>
                </span>
                <input v-model="draft[o.key]" type="checkbox" class="toggle toggle-primary toggle-sm shrink-0" />
            </label>
        </div>
        <div class="flex items-center justify-end gap-3 mt-4">
            <span v-if="saving" class="text-xs text-base-content/75">Guardando…</span>
            <span v-else-if="status === 'saved'" class="text-xs font-bold text-success">Guardado</span>
            <span v-else-if="status === 'error'" class="text-xs font-bold text-error">{{ errorText }}</span>
            <button class="btn btn-sm btn-primary font-bold" :disabled="!dirty || saving" @click="save">
                <span v-if="saving" class="loading loading-spinner loading-xs"></span>
                Guardar
            </button>
        </div>
    </section>
</template>
