import { FIRST_STEPS, type FirstStepKey, type IFirstSteps } from "@trueno-proclub-services/shared"

/** La tarjeta de los primeros pasos (FirstStepsCard). Las llamadas al api, en firstStepsApi */
export type LinkStage = "none" | "pending" | "linked"
/** Tras completarlos, la tarjeta sigue unos días para que se ponga lo que ha ganado */
const CELEBRATE_MS = 14 * 86_400_000

/** En qué momento está la tarjeta: sin jugador, haciéndolos, recién terminados, o null si ya no pinta nada */
export function stepsPhase(stage: LinkStage, steps: IFirstSteps | null, now = Date.now()): "link" | "doing" | "done" | null {
    if (stage !== "linked") return "link"
    if (!steps) return null
    if (!steps.completedAt) return "doing"
    return now - new Date(steps.completedAt).getTime() < CELEBRATE_MS ? "done" : null
}

export interface StepRow { key: FirstStepKey; name: string; text: string; state: "done" | "next" | "wait" | "todo"; href: string | null }
/** Las filas de la lista: el primero sin hacer es el siguiente; hasta tener jugador no se puede con los demás */
export function stepRows(stage: LinkStage, done: readonly FirstStepKey[], href: (key: FirstStepKey) => string | null): StepRow[] {
    const next = stage === "pending" ? null : FIRST_STEPS.find((s) => !done.includes(s.key))?.key
    return FIRST_STEPS.map((s) => ({
        key: s.key,
        name: s.name,
        text: s.key === "link" && stage === "pending" ? "Solicitud enviada: falta que un admin la apruebe." : s.text,
        state: done.includes(s.key) ? "done" : s.key === "link" && stage === "pending" ? "wait" : s.key === next ? "next" : "todo",
        href: done.includes(s.key) || (stage !== "linked" && s.key !== "link") || (stage === "pending") ? null : href(s.key),
    }))
}
