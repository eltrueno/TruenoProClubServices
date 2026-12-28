import type { IFirstSteps, VisitStep } from "@trueno-proclub-services/shared"
import { anyClub } from "./monthAward"

/** Primeros pasos: van en la base compartida, así que vale el api de cualquier club */
export const getFirstSteps = (): Promise<IFirstSteps> => anyClub((api) => api.firstSteps())
export const markFirstStep = (step: VisitStep): Promise<IFirstSteps> => anyClub((api) => api.markStep(step))
