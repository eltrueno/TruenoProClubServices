/**
 * El menú de arriba (nav.navbar) va pegado arriba y, en móvil y tablet, se esconde al bajar y vuelve
 * al subir (Navbar.astro pone `data-nav-hidden` en <html>). Las barras pegadas debajo (pestañas de las
 * fichas, filtros de plantilla y partidos) usan en CSS `--nav-top`: el alto del menú, o 0 si está
 * escondido. Encima puede estar la franja de la votación (VoteStrip), que no se esconde y cuenta en los
 * dos casos. Estas funciones son lo mismo para los cálculos en JS.
 */

/** Hasta dónde se esconde el menú al bajar (por debajo de lg: ahí la pantalla es corta y cuenta cada px) */
export const NAV_HIDE_MQ = "(max-width: 1023.98px)"

const stripHeight = (): number => document.getElementById("vote-strip")?.offsetHeight ?? 0
export const navHeight = (): number => (document.querySelector<HTMLElement>("nav.navbar")?.offsetHeight ?? 64) + stripHeight()

export const navHidden = (): boolean => document.documentElement.hasAttribute("data-nav-hidden")

/** Lo que se tapa ahora por arriba (con el menú escondido, solo la franja) */
export const navTop = (): number => (navHidden() ? stripHeight() : navHeight())

/**
 * Lo que tapará el menú al llegar a `y` con un scroll programado: bajando, en móvil, se esconde; subiendo
 * vuelve. Para calcular a dónde ir sin que quede un hueco (o algo tapado) al terminar.
 */
export const navTopFor = (y: number): number => {
    if (y > scrollY + 4 && matchMedia(NAV_HIDE_MQ).matches) return stripHeight()
    if (y < scrollY - 4) return navHeight()
    return navTop()
}
