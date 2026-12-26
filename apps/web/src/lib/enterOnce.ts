/**
 * Entradas al bajar con efectos equilibrados (móvil): los mismos bloques `.reveal*` que en PC se animan al
 * ritmo del scroll, aquí entran una sola vez, al asomar, y sueltan su capa al acabar. Lo que ya se ve al
 * cargar no se toca. Va con el atributo `data-enter` y no con una clase: Vue reescribe las clases.
 */
import { balancedEffects, FX_EVENT } from "./fx"

const TARGETS = ".reveal, .reveal-left, .reveal-right, .reveal-zoom, .reveal-stagger > *, .reveal-list > *, .reveal-sides > *, .story-step"

export function enableEnterOnce() {
    if (typeof IntersectionObserver === "undefined") return
    const seen = new WeakSet<Element>()
    const io = new IntersectionObserver((entries) => {
        for (const e of entries) {
            // También lo que se ha quedado por encima (un salto a un enlace): que no siga oculto
            if (!e.isIntersecting && e.boundingClientRect.top > 0) continue
            io.unobserve(e.target)
            e.target.setAttribute("data-enter", "in")
        }
    })
    const add = (el: Element) => {
        if (seen.has(el)) return
        seen.add(el)
        if (el.getBoundingClientRect().top < innerHeight) return
        el.setAttribute("data-enter", "wait")
        io.observe(el)
    }
    const scan = () => { if (balancedEffects()) document.querySelectorAll(TARGETS).forEach(add) }
    // Las islas de Vue pintan más tarde: se vuelve a mirar cuando cambia el contenido (una vez por frame)
    let queued = false
    const mo = new MutationObserver(() => {
        if (queued) return
        queued = true
        requestAnimationFrame(() => { queued = false; scan() })
    })
    const start = () => {
        const main = document.getElementById("contenido")
        mo.disconnect()
        if (main) mo.observe(main, { childList: true, subtree: true })
        scan()
    }
    document.addEventListener("animationend", (e) => {
        if (e.animationName === "enter-once") (e.target as Element).removeAttribute("data-enter")
    })
    addEventListener(FX_EVENT, () => {
        document.querySelectorAll("[data-enter]").forEach((el) => { io.unobserve(el); el.removeAttribute("data-enter") })
    })
    document.addEventListener("astro:after-swap", start)
    start()
}
