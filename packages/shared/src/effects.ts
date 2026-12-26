/**
 * Efectos visuales de las webs (clubes y accounts): cuánto se anima, según el aparato o lo que elija la
 * persona. La elección es del navegador, no de la cuenta: va en una cookie de .casemuro.stream (con
 * elegirla una vez vale para todas las webs). El nivel que toca se pone en <html data-fx="…"> antes de
 * pintar (EFFECTS_BOOT, en el <head>) y el CSS decide con él:
 * - `full`: todo (3D, bordes que giran, animaciones con el scroll, cristal).
 * - `balanced`: animaciones pequeñas y de una en una; nada que se mueva por debajo del contenido.
 * - `lite`: casi sin animaciones, como con «reducir movimiento» en el sistema.
 */
export type EffectsLevel = "full" | "balanced" | "lite"
/** Lo que se elige: automático, según el aparato */
export type EffectsChoice = "auto" | "full" | "lite"

export const EFFECTS_COOKIE = "efectos"
const ONE_YEAR = 60 * 60 * 24 * 365

export function parseEffectsChoice(cookies: string): EffectsChoice {
    const value = /(?:^|;\s*)efectos=(\w+)/.exec(cookies)?.[1]
    return value === "full" || value === "lite" ? value : "auto"
}

export interface DeviceHints {
    /** se maneja con el dedo */
    touch: boolean
    /** GB de memoria (solo lo dicen Chrome y derivados, y como mucho 8) */
    memory?: number
    /** núcleos del procesador */
    cores?: number
}

/**
 * El navegador no dice qué gráfica hay: en automático, los táctiles van equilibrados, y un PC con poca
 * memoria o pocos núcleos, también. Un móvil muy justo, ligero.
 */
export function effectsLevel(choice: EffectsChoice, { touch, memory = 8, cores = 8 }: DeviceHints): EffectsLevel {
    if (choice !== "auto") return choice
    if (touch) return memory <= 2 ? "lite" : "balanced"
    return memory <= 4 || cores <= 2 ? "balanced" : "full"
}

/** Cookie que guarda la elección (automático la borra) */
export function effectsCookie(choice: EffectsChoice, host: string, secure: boolean): string {
    const domain = host.endsWith(".casemuro.stream") ? "; Domain=.casemuro.stream" : ""
    const age = choice === "auto" ? 0 : ONE_YEAR
    return `${EFFECTS_COOKIE}=${choice === "auto" ? "" : choice}; Path=/; Max-Age=${age}; SameSite=Lax${domain}${secure ? "; Secure" : ""}`
}

/**
 * Script para el <head> (en línea, antes de pintar). Los mismos cálculos que las funciones de arriba, que
 * van dentro tal cual. Se repite al cambiar de página con transición (el <html> nuevo viene sin el nivel).
 */
export const EFFECTS_BOOT = `(() => {
const parse = ${parseEffectsChoice.toString()};
const level = ${effectsLevel.toString()};
window.__applyEffects = () => {
  const touch = matchMedia("(hover: none), (pointer: coarse)").matches;
  document.documentElement.dataset.fx = level(parse(document.cookie), { touch, memory: navigator.deviceMemory, cores: navigator.hardwareConcurrency });
};
window.__applyEffects();
document.addEventListener("astro:after-swap", window.__applyEffects);
})()`
