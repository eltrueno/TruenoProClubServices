<script setup lang="ts">
/**
 * No salir en las webs con el jugador vinculado: se pide y lo aprueba un admin, como la vinculación; volver a
 * salir es inmediato. Es global, así que vale el api de cualquier club en el que juegue.
 */
import { computed, ref, watch } from "vue"
import type { usePlayerLink } from "@/composables/usePlayerLink"
import { clubApi } from "@/lib/api"
import { toast } from "@/lib/toast"

const props = defineProps<{ link: ReturnType<typeof usePlayerLink> }>()
const { mine, linked, visibility: state } = props.link

const busy = ref(false)
const dialog = ref<HTMLDialogElement | null>(null)
const api = computed(() => (mine.value[0] ? clubApi(mine.value[0].club) : null))

// Si no contesta (o el api aún no lo tiene), no sale: mejor nada que un botón que no hace lo que dice
watch(api, async (a) => { state.value = a ? await a.visibility().catch(() => null) : null }, { immediate: true })

async function change(hidden: boolean, done: string) {
    dialog.value?.close()
    if (!api.value || busy.value) return
    busy.value = true
    try {
        state.value = await api.value.setVisibility(hidden)
        toast(done)
    } catch (e) {
        console.warn("[privacidad]", e)
        toast("No se ha podido cambiar. Inténtalo en un rato.", "error")
    } finally {
        busy.value = false
    }
}
</script>

<template>
    <div v-if="state && linked" class="mt-5 pt-5 border-t border-base-content/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-6">
        <div aria-live="polite">
            <p class="text-sm font-medium">
                {{ state.hidden ? "Tu jugador está oculto" : state.request ? "Has pedido ocultar tu jugador" : "Ocultar mi jugador" }}
            </p>
            <p class="text-xs text-base-content/75 mt-1 leading-relaxed">
                <template v-if="state.hidden">En las webs no salen ni {{ linked.playerName }} ni tu foto. En los partidos pone «Jugador oculto».</template>
                <template v-else-if="state.request">Lo tiene que aprobar un admin. Te avisaremos.</template>
                <template v-else>Para no salir en las webs de los clubes: sin ficha, sin nombre y sin foto.</template>
            </p>
        </div>
        <button v-if="state.hidden" type="button" class="btn btn-sm btn-outline font-bold shrink-0" :disabled="busy" @click="change(false, 'Tu jugador vuelve a salir en las webs')">Volver a salir</button>
        <button v-else-if="state.request" type="button" class="btn btn-sm btn-outline font-bold shrink-0" :disabled="busy" @click="change(false, 'Solicitud cancelada')">Cancelar solicitud</button>
        <button v-else type="button" class="btn btn-sm btn-outline font-bold shrink-0" :disabled="busy" @click="dialog?.showModal()">Pedir que se oculte</button>

        <dialog ref="dialog" class="modal modal-bottom sm:modal-middle" closedby="any" aria-labelledby="hide-title">
            <div class="modal-box bg-base-200">
                <h3 id="hide-title" class="font-bold text-lg">¿Ocultar a {{ linked.playerName }}?</h3>
                <ul class="mt-3 list-disc pl-5 space-y-1.5 text-sm text-base-content/80">
                    <li>Desaparecen tu ficha y tu carta, y sales de la plantilla, los rankings y la votación.</li>
                    <li>En los partidos se quedan tus números, pero pone «Jugador oculto».</li>
                    <li>Tus logros no se pierden. Puedes volver a salir cuando quieras.</li>
                </ul>
                <div class="modal-action">
                    <form method="dialog"><button class="btn btn-ghost">Cancelar</button></form>
                    <button type="button" class="btn btn-primary font-bold" @click="change(true, 'Solicitud enviada')">Pedirlo</button>
                </div>
            </div>
            <form method="dialog" class="modal-backdrop"><button tabindex="-1">Cerrar</button></form>
        </dialog>
    </div>
</template>
