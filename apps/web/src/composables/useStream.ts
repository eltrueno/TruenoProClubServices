import { shallowRef } from "vue"
import type { IStreamInfo } from "@trueno-proclub-services/shared"
import { onLiveEvent } from "./useLiveEvents"

/**
 * El directo de Twitch del canal, el mismo para toda la web: lo manda el notifier al conectar y cuando
 * cambia algo (evento `stream`). `null`: no hay, o no se sabe (sin notifier no se sabe nunca).
 * Lo último visto se guarda un par de minutos en la pestaña: al recargar sale ya, sin dar el salto.
 */
const KEY = "tpcs:stream"
const KEEP_MS = 2 * 60_000
/** Solo es «acaba de empezar» si lo es de verdad (no al volver a la pestaña horas después) */
const FRESH_MS = 20 * 60_000

const stream = shallowRef<IStreamInfo | null>(null)
const startHandlers = new Set<(s: IStreamInfo) => void>()
let listening = false
/** El notifier ya ha dicho en esta visita si hay directo o no */
let known = false

function remember(s: IStreamInfo | null) {
    try {
        if (s) sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), stream: s }))
        else sessionStorage.removeItem(KEY)
    } catch { /* sin almacenamiento, sin memoria */ }
}

function recall(): IStreamInfo | null {
    try {
        const saved = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as { at: number; stream: IStreamInfo } | null
        return saved && Date.now() - saved.at < KEEP_MS ? saved.stream : null
    } catch {
        return null
    }
}

export function useStream() {
    if (!listening && typeof window !== "undefined") {
        listening = true
        stream.value = recall()
        onLiveEvent((e) => {
            if (e.type !== "stream") return
            const started = known && !stream.value && !!e.stream && Date.now() - new Date(e.stream.startedAt).getTime() < FRESH_MS
            known = true
            stream.value = e.stream
            remember(e.stream)
            if (started) for (const fn of startHandlers) fn(e.stream!)
        })
    }
    return {
        stream,
        /** Ha empezado mientras se estaba en la web. Devuelve cómo dejar de escuchar */
        onStart(fn: (s: IStreamInfo) => void): () => void {
            startHandlers.add(fn)
            return () => { startHandlers.delete(fn) }
        },
    }
}
