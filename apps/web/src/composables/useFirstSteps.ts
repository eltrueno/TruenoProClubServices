import { computed, ref } from "vue"
import { FIRST_STEPS, FIRST_STEPS_ACHIEVEMENT, rewardsLabel, type IFirstSteps, type VisitStep } from "@trueno-proclub-services/shared"
import { useAuth } from "@/composables/useAuth"
import { editProfileUrl, firstStepsUrl, linkPlayerUrl } from "@/lib/accounts"
import { tpcsApi } from "@/lib/api"

/**
 * Los primeros pasos de la cuenta en la web del club (la lista está en accounts): cuántos lleva (menú de la cuenta),
 * un aviso emergente una sola vez y apuntar los que se hacen aquí (ver tu química y compararte). Quien aún no tiene
 * jugador ve el aviso para vincularlo. Compartido entre islas; al completarlos no se vuelve a pedir nada.
 */
export interface StepsToast { tone: "info" | "gold"; title: string; text: string; href: string }

const steps = ref<IFirstSteps | null>(null)
/** Lo que toca enseñar; lo pinta LiveToasts */
const toast = ref<StepsToast | null>(null)
/** El puntito de la cuenta, hasta que se abra el menú */
const dot = ref(false)
let loading: Promise<void> | null = null

const total = FIRST_STEPS.length
/** Deja que la página acabe de pintarse antes de avisar */
const TOAST_DELAY_MS = 3000

// Lo ya visto, por cuenta y en este navegador. Sin almacenamiento cuenta como visto: mejor callar que repetirse
const key = (what: string) => `first-steps:${what}:${useAuth().user.value?.id}`
const seen = (what: string) => { try { return !!localStorage.getItem(key(what)) } catch { return true } }
const see = (what: string) => { try { localStorage.setItem(key(what), "1") } catch { /* nada */ } }

const progress = () => `${steps.value?.done.length ?? 0} de ${total}`

/** Una vez por visita, con la sesión y el jugador ya sabidos (lo llama el menú de la cuenta) */
function load(): Promise<void> {
    return (loading ??= (async () => {
        const { myPlayerId } = useAuth()
        const linked = !!myPlayerId.value
        if (linked && seen("done")) return
        try {
            if (linked) {
                steps.value = await tpcsApi.members.getSteps()
                if (steps.value.completedAt) return see("done")
            } else if ((seen("toast-link") && seen("menu-link")) || (await tpcsApi.members.getMyLinkRequest())) return // Ya lo sabe, o está a la espera de un admin
        } catch (e) {
            return console.warn("[first steps]", e)
        }
        const stage = linked ? "steps" : "link"
        dot.value = !seen(`menu-${stage}`)
        if (seen(`toast-${stage}`)) return
        setTimeout(() => {
            // En este rato puede haber hecho uno, que ya avisa
            if (seen(`toast-${stage}`)) return
            see(`toast-${stage}`)
            toast.value = linked
                ? { tone: "info", title: `Primeros pasos: ${progress()}`, text: "Complétalos y gana un fondo y un título para tu carta.", href: firstStepsUrl() }
                : { tone: "info", title: "¿Juegas en el club?", text: "Vincula tu jugador: es el primer paso para ganar un fondo y un título.", href: linkPlayerUrl() }
        }, TOAST_DELAY_MS)
    })())
}

/** Ha abierto el menú: fuera el puntito */
function seeMenu() {
    if (!dot.value) return
    dot.value = false
    see(`menu-${useAuth().myPlayerId.value ? "steps" : "link"}`)
}

/** Apunta un paso si `playerIds` lleva a tu jugador y aún no estaba; avisa de cuántos van, o de lo que se ha ganado */
export async function markFirstStep(step: VisitStep, playerIds: string[]) {
    const me = useAuth().myPlayerId.value
    if (!me || !playerIds.includes(me)) return
    await load()
    if (!steps.value || steps.value.completedAt || steps.value.done.includes(step)) return
    try {
        steps.value = await tpcsApi.members.markStep(step)
    } catch (e) {
        return console.warn("[first steps]", e)
    }
    see("toast-steps")
    if (steps.value.completedAt) {
        see("done")
        dot.value = false
        toast.value = { tone: "gold", title: "¡Primeros pasos completados!", text: `Has ganado ${rewardsLabel(FIRST_STEPS_ACHIEVEMENT)}. Póntelos.`, href: editProfileUrl() }
    } else toast.value = { tone: "info", title: `Paso hecho: ${progress()}`, text: "Mira qué te falta para ganar el fondo y el título.", href: firstStepsUrl() }
}

export function useFirstSteps() {
    return {
        /** cuántos lleva, mientras le falte alguno (null: sin jugador, completados o sin saberse) */
        pending: computed(() => (steps.value && !steps.value.completedAt ? { done: steps.value.done.length, total } : null)),
        dot, toast, load, seeMenu,
    }
}
