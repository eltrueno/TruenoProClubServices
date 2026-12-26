import { reducedMotion } from "@/lib/fx"
/**
 * Vuelo dentro de la misma página (View Transition de documento, sin cambiar de URL): un elemento
 * "se convierte" en otro, p. ej. la carta del TOTW en la cabecera del modal. `update` hace el cambio
 * (abrir el modal…) y devuelve el elemento de destino; se le pone el mismo nombre que tenía el de
 * origen solo durante la transición. Sin soporte o con movimiento reducido, solo se hace el cambio.
 */
export async function flyWithin(source: HTMLElement | null | undefined, name: string, update: () => Promise<HTMLElement | null | undefined>) {
    const reduce = reducedMotion()
    if (!source || reduce || !document.startViewTransition) {
        await update()
        return
    }
    source.style.viewTransitionName = name
    let target: HTMLElement | null | undefined = null
    const vt = document.startViewTransition(async () => {
        source.style.viewTransitionName = ""
        target = await update()
        if (target) target.style.viewTransitionName = name
    })
    vt.finished.finally(() => {
        source.style.viewTransitionName = ""
        if (target) target.style.viewTransitionName = ""
    })
}
