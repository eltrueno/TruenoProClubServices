<script setup lang="ts">
/**
 * Formulario del mercado (crear o editar un anuncio desde la web): los mismos campos y límites que los
 * de Discord. Al anunciarte como jugador, el EA ID sale puesto si tu cuenta tiene jugador. Al guardar, el bot publica o actualiza la tarjeta en el canal que toca.
 */
import { computed, ref } from "vue"
import { ANY, DAYS, LINE_DOT, POSITIONS, positionLine, type MarketKind, type MarketListing } from "../lib/market"
import { linkedPlayerName } from "@/lib/api"
import { MARKET_LIMITS, MarketApiError, marketApi, type MarketInput } from "../lib/marketApi"

const emit = defineEmits<{ saved: [listing: MarketListing, created: boolean] }>()

const dialog = ref<HTMLDialogElement | null>(null)
const editing = ref<MarketListing | null>(null)
const form = ref<MarketInput>(blank("player"))
const saving = ref(false)
const error = ref<{ message: string; field: string | null } | null>(null)

function blank(kind: MarketKind): MarketInput {
    return { kind, positions: [], days: [], eaId: "", experience: "", lookingFor: "", clubName: "", league: "competitive", requirements: "" }
}
/** El EA ID de tu jugador vinculado (null: no hay, o no se ha podido saber) */
const linkedName = ref<string | null>(null)
async function fillEaId() {
    const target = form.value
    linkedName.value ??= await linkedPlayerName()
    // Solo si sigue vacío y es el mismo formulario
    if (linkedName.value && form.value === target && !editing.value && !target.eaId) target.eaId = linkedName.value
}
const pick = (list: string[]) => (list.includes(ANY) ? [] : [...list])

/** Abre el formulario: nuevo (de jugador o de equipo) o para editar uno tuyo */
function open(kindOrListing: MarketKind | MarketListing) {
    error.value = null
    if (typeof kindOrListing === "string") {
        editing.value = null
        form.value = blank(kindOrListing)
    } else {
        const l = kindOrListing
        editing.value = l
        form.value = {
            kind: l.kind, positions: pick(l.positions), days: pick(l.days),
            eaId: l.eaId ?? "", experience: l.experience ?? "", lookingFor: l.lookingFor ?? "",
            clubName: l.clubName ?? "", league: l.league ?? l.section, requirements: l.requirements ?? "",
        }
    }
    dialog.value?.showModal()
    if (isPlayer.value) void fillEaId()
}
defineExpose({ open })

const isPlayer = computed(() => form.value.kind === "player")
const toggle = (arr: string[], v: string) => { const i = arr.indexOf(v); if (i >= 0) arr.splice(i, 1); else arr.push(v) }
const fieldError = (f: string) => (error.value?.field === f ? error.value.message : null)

async function save() {
    saving.value = true
    error.value = null
    try {
        const input = { ...form.value }
        const saved = editing.value ? await marketApi.update(editing.value.id, input) : await marketApi.create(input)
        emit("saved", saved, !editing.value)
        dialog.value?.close()
    } catch (e) {
        error.value = e instanceof MarketApiError ? { message: e.message, field: e.field } : { message: "Algo ha fallado, prueba otra vez.", field: null }
    } finally {
        saving.value = false
    }
}
</script>

<template>
    <dialog ref="dialog" class="modal" aria-labelledby="market-form-title">
        <form class="modal-box max-w-xl flex flex-col gap-4" @submit.prevent="save">
            <div>
                <h3 id="market-form-title" class="text-xl font-black">
                    {{ editing ? "Editar anuncio" : isPlayer ? "Anunciarme como jugador" : "Anunciar mi equipo" }}
                </h3>
                <p class="text-xs text-base-content/70 mt-1">
                    {{ editing ? "Al guardar, la tarjeta del Discord se actualiza y cuenta como «sigo buscando»." : "Se publica en el Discord de la comunidad con tu usuario, igual que desde allí." }}
                </p>
            </div>

            <template v-if="isPlayer">
                <label class="flex flex-col gap-1">
                    <span class="text-sm font-semibold">Tu ID de EA</span>
                    <input v-model="form.eaId" class="input w-full" :class="{ 'input-error': fieldError('eaId') }" :maxlength="MARKET_LIMITS.eaId" required autocomplete="off" />
                    <span v-if="fieldError('eaId')" class="text-xs text-error">{{ fieldError("eaId") }}</span>
                    <span v-else-if="linkedName && form.eaId === linkedName" class="text-xs text-success">El de tu jugador vinculado</span>
                    <span v-else-if="linkedName" class="text-xs text-base-content/70">Tu jugador vinculado es <button type="button" class="link font-semibold" @click="form.eaId = linkedName">{{ linkedName }}</button></span>
                </label>
                <label class="flex flex-col gap-1">
                    <span class="text-sm font-semibold">Experiencia</span>
                    <textarea v-model="form.experience" class="textarea w-full" rows="3" :class="{ 'textarea-error': fieldError('experience') }" :maxlength="MARKET_LIMITS.experience" required placeholder="Dónde has jugado, en qué liga, cuánto tiempo…"></textarea>
                    <span class="text-xs text-base-content/65 text-right tabular-nums">{{ form.experience?.length ?? 0 }}/{{ MARKET_LIMITS.experience }}</span>
                </label>
                <label class="flex flex-col gap-1">
                    <span class="text-sm font-semibold">Qué buscas, horario y contacto</span>
                    <textarea v-model="form.lookingFor" class="textarea w-full" rows="3" :class="{ 'textarea-error': fieldError('lookingFor') }" :maxlength="MARKET_LIMITS.lookingFor" required></textarea>
                    <span class="text-xs text-base-content/65 text-right tabular-nums">{{ form.lookingFor?.length ?? 0 }}/{{ MARKET_LIMITS.lookingFor }}</span>
                </label>
            </template>
            <template v-else>
                <label class="flex flex-col gap-1">
                    <span class="text-sm font-semibold">Nombre del club</span>
                    <input v-model="form.clubName" class="input w-full" :class="{ 'input-error': fieldError('clubName') }" :maxlength="MARKET_LIMITS.clubName" required autocomplete="off" />
                    <span v-if="fieldError('clubName')" class="text-xs text-error">{{ fieldError("clubName") }}</span>
                </label>
                <div class="flex flex-col gap-1">
                    <span class="text-sm font-semibold">Categoría</span>
                    <div class="join" role="radiogroup" aria-label="Categoría">
                        <button v-for="s in ([['competitive', 'Competitivo'], ['casual', 'No competitivo']] as const)" :key="s[0]" type="button" role="radio" :aria-checked="form.league === s[0]"
                            class="btn btn-sm join-item" :class="form.league === s[0] ? 'btn-neutral' : 'btn-ghost bg-base-200'" @click="form.league = s[0]">{{ s[1] }}</button>
                    </div>
                    <span class="text-xs text-base-content/65">Decide en qué canal sale.</span>
                </div>
                <label class="flex flex-col gap-1">
                    <span class="text-sm font-semibold">Requisitos, liga, horario y contacto</span>
                    <textarea v-model="form.requirements" class="textarea w-full" rows="4" :class="{ 'textarea-error': fieldError('requirements') }" :maxlength="MARKET_LIMITS.requirements" required></textarea>
                    <span class="text-xs text-base-content/65 text-right tabular-nums">{{ form.requirements?.length ?? 0 }}/{{ MARKET_LIMITS.requirements }}</span>
                </label>
            </template>

            <div class="flex flex-col gap-1.5">
                <span class="text-sm font-semibold">{{ isPlayer ? "Posiciones" : "Posiciones que necesitáis" }} <span class="font-normal text-xs text-base-content/65">(ninguna = cualquiera)</span></span>
                <div class="flex flex-wrap gap-1.5" role="group" aria-label="Posiciones">
                    <button v-for="p in POSITIONS" :key="p" type="button" class="btn btn-xs rounded-full" :aria-pressed="form.positions.includes(p)"
                        :class="form.positions.includes(p) ? 'btn-primary' : 'btn-ghost bg-base-200'" @click="toggle(form.positions, p)"><span class="size-2 rounded-full shrink-0" :class="LINE_DOT[positionLine(p)!]" aria-hidden="true"></span>{{ p }}</button>
                </div>
            </div>
            <div class="flex flex-col gap-1.5">
                <span class="text-sm font-semibold">Días disponibles <span class="font-normal text-xs text-base-content/65">(ninguno = cualquiera)</span></span>
                <div class="flex flex-wrap gap-1.5" role="group" aria-label="Días">
                    <button v-for="d in DAYS" :key="d" type="button" class="btn btn-xs rounded-full" :aria-pressed="form.days.includes(d)"
                        :class="form.days.includes(d) ? 'btn-primary' : 'btn-ghost bg-base-200'" @click="toggle(form.days, d)">{{ d }}</button>
                </div>
            </div>

            <p v-if="error && !['eaId', 'clubName'].includes(error.field ?? '')" role="alert" class="alert alert-error alert-soft text-sm">{{ error.message }}</p>

            <div class="modal-action mt-0">
                <button type="button" class="btn btn-ghost" @click="dialog?.close()">Cancelar</button>
                <button type="submit" class="btn btn-primary" :disabled="saving">
                    <span v-if="saving" class="loading loading-spinner loading-xs"></span>
                    {{ editing ? "Guardar" : "Publicar" }}
                </button>
            </div>
        </form>
        <form method="dialog" class="modal-backdrop"><button tabindex="-1">Cerrar</button></form>
    </dialog>
</template>
