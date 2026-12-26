/**
 * Nivel de efectos (shared/effects.ts) desde JS: contadores, gráficas, Atropos, scrolls… El CSS mira
 * <html data-fx>. «Ligeros» cuenta como «reducir movimiento» del sistema.
 */
import { effectsCookie, parseEffectsChoice, type EffectsChoice } from "@trueno-proclub-services/shared"

export const FX_EVENT = "fx:change"
const inBrowser = typeof document !== "undefined"
const level = () => (inBrowser ? document.documentElement.dataset.fx : undefined)

export const reducedMotion = () => inBrowser && (level() === "lite" || matchMedia("(prefers-reduced-motion: reduce)").matches)
export const fullEffects = () => level() === "full" && !reducedMotion()
export const balancedEffects = () => level() === "balanced" && !reducedMotion()

export const getEffects = (): EffectsChoice => (inBrowser ? parseEffectsChoice(document.cookie) : "auto")
export function setEffects(choice: EffectsChoice) {
    document.cookie = effectsCookie(choice, location.hostname, location.protocol === "https:")
    ;(window as unknown as { __applyEffects?: () => void }).__applyEffects?.()
    dispatchEvent(new Event(FX_EVENT))
}
