import type { IPlayerIdentity } from "./types/playerIdentity.js"

/**
 * Primeros pasos: lo que enseña a usar las webs a quien acaba de llegar. Salen en su cuenta y cada uno lleva a su
 * sitio; al completarlos se gana un logro de cuenta, con su fondo y su título. Se guardan con el jugador, en la base
 * compartida, así que valen en todos los clubes.
 */
export const FIRST_STEPS = [
    { key: "link", name: "Vincula tu jugador", text: "Un admin comprueba que eres tú." },
    { key: "card", name: "Personaliza tu carta", text: "Ponte un marco, un fondo o un título." },
    { key: "chemistry", name: "Mira tu química", text: "Con quién ganas más y a quién asistes." },
    { key: "compare", name: "Compárate con alguien", text: "Stat a stat, en el comparador de tu ficha." },
    { key: "month", name: "Pásate por el jugador del mes", text: "Se vota del 1 al 5. El resto del mes, mira quién lo es." },
] as const
export type FirstStepKey = (typeof FIRST_STEPS)[number]["key"]
export const FIRST_STEPS_ACHIEVEMENT = "account_firstSteps"

/** Los que dice la web al llegar a su sitio; los demás los sabe el api */
export const VISIT_STEPS = ["chemistry", "compare", "month"] as const
export type VisitStep = (typeof VISIT_STEPS)[number]
export const isVisitStep = (v: unknown): v is VisitStep => VISIT_STEPS.includes(v as VisitStep)

/** `GET` y `POST /members/me/steps` */
export interface IFirstSteps {
    /** los hechos, en su orden */
    done: FirstStepKey[]
    /** ISO; cuándo se consiguió el logro (null: aún no) */
    completedAt: string | null
}

/** Los hechos por la cuenta vinculada: los apuntados y, si ya llevaba algo puesto, el de la carta. Lo de otra cuenta no vale */
export function firstStepsDone(identity: Pick<IPlayerIdentity, "userId" | "style" | "steps"> | null | undefined): FirstStepKey[] {
    const userId = identity?.userId
    if (!userId) return []
    const marked = identity.steps?.userId === userId ? identity.steps.done : []
    const style = identity.style?.userId === userId ? identity.style : null
    const styled = !!(style?.frame || style?.background || style?.title)
    return FIRST_STEPS.map((s) => s.key).filter((k) => k === "link" || marked.includes(k) || (k === "card" && styled))
}
