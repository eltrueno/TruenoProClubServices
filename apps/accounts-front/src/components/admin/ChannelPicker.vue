<script setup lang="ts">
/**
 * Canales de Discord de un tipo de aviso (pestaña «Bot y avisos»): los elegidos, como fichas con
 * «Probar» (mensaje de prueba) y quitar, y un desplegable para añadir con los canales de texto del
 * bot, por servidor y categoría. Si el bot no contesta no hay lista: se puede pegar el ID a mano.
 */
import { computed, ref } from "vue"
import type { IDiscordChannel } from "@trueno-proclub-services/shared"

const props = defineProps<{
    /** canales del bot (null si no contesta) */
    available: IDiscordChannel[] | null
    max: number
    disabled?: boolean
    /** sin canales, qué pasa (p. ej. "usa los de config.js") */
    emptyHint?: string
    testing?: string | null
}>()
const model = defineModel<string[]>({ required: true })
const emit = defineEmits<{ test: [channelId: string] }>()

const byId = computed(() => new Map((props.available ?? []).map((c) => [c.id, c])))
/** Para el desplegable: los que quedan, por "Servidor · Categoría" */
const groups = computed(() => {
    const out = new Map<string, IDiscordChannel[]>()
    for (const c of props.available ?? []) {
        if (model.value.includes(c.id)) continue
        const key = `${c.guildName}${c.category ? ` · ${c.category}` : ""}`
        out.set(key, [...(out.get(key) ?? []), c])
    }
    return [...out.entries()]
})
const full = computed(() => model.value.length >= props.max)

function add(id: string) {
    if (!id || model.value.includes(id) || full.value) return
    model.value = [...model.value, id]
}
const remove = (id: string) => { model.value = model.value.filter((x) => x !== id) }

// A mano (bot sin contestar)
const manual = ref("")
const manualOk = computed(() => /^\d{15,22}$/.test(manual.value.trim()))
function addManual() {
    if (!manualOk.value) return
    add(manual.value.trim())
    manual.value = ""
}
const onSelect = (e: Event) => {
    const el = e.target as HTMLSelectElement
    add(el.value)
    el.value = ""
}
</script>

<template>
    <div class="flex flex-col gap-2" :class="disabled && 'opacity-60'">
        <ul v-if="model.length" class="flex flex-wrap gap-1.5" aria-label="Canales elegidos">
            <li v-for="id in model" :key="id" class="flex items-center gap-1 rounded-full bg-base-100 ring-1 ring-base-content/10 pl-3 pr-1 py-0.5 text-sm">
                <template v-if="byId.get(id)">
                    <span class="font-bold">#{{ byId.get(id)!.name }}</span>
                    <span class="text-xs text-base-content/60 hidden sm:inline">{{ byId.get(id)!.guildName }}</span>
                    <span v-if="!byId.get(id)!.canSend" class="badge badge-warning badge-xs" title="El bot no tiene permisos para escribir ahí">sin permisos</span>
                </template>
                <template v-else>
                    <span class="font-mono text-xs">{{ id }}</span>
                    <span v-if="available" class="badge badge-warning badge-xs" title="El bot no ve ese canal: ¿lo han borrado o no está en ese servidor?">no lo ve</span>
                </template>
                <button type="button" class="btn btn-ghost btn-xs rounded-full" :disabled="disabled || testing === id" title="Mandar un mensaje de prueba" @click="emit('test', id)">
                    <span v-if="testing === id" class="loading loading-spinner loading-xs"></span>
                    Probar
                </button>
                <button type="button" class="btn btn-ghost btn-xs btn-circle" :disabled="disabled" :aria-label="`Quitar el canal ${byId.get(id)?.name ?? id}`" @click="remove(id)">✕</button>
            </li>
        </ul>
        <p v-else class="text-xs text-base-content/60">{{ emptyHint ?? "Sin canales: no se manda a ningún sitio." }}</p>

        <select v-if="available && !full" class="select select-sm w-full max-w-sm" :disabled="disabled" aria-label="Añadir un canal" @change="onSelect">
            <option value="">Añadir canal…</option>
            <optgroup v-for="[label, list] in groups" :key="label" :label="label">
                <option v-for="c in list" :key="c.id" :value="c.id" :disabled="!c.canSend">#{{ c.name }}{{ c.canSend ? "" : " (sin permisos)" }}</option>
            </optgroup>
        </select>
        <form v-else-if="!available && !full" class="join w-full max-w-sm" @submit.prevent="addManual">
            <input v-model="manual" class="input input-sm join-item flex-1 font-mono" :disabled="disabled" placeholder="ID del canal" aria-label="ID del canal de Discord" inputmode="numeric" />
            <button type="submit" class="btn btn-sm join-item" :disabled="disabled || !manualOk">Añadir</button>
        </form>
        <p v-if="full" class="text-xs text-base-content/60">Como mucho {{ max }} canales.</p>
    </div>
</template>
