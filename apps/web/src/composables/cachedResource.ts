import { computed, ref, shallowRef, type Ref } from "vue"
import { ApiError } from "@/lib/api"

export interface CachedResource<T> {
    data: Ref<T>
    loading: Ref<boolean>
    /** HTTP status de la última carga (101 = aún no cargado) */
    status: Ref<number>
    error: Ref<string>
    hasError: Ref<boolean>
    loaded: Ref<boolean>
    /** Carga una vez y comparte; `force` vuelve a pedir; `silent` no pasa por `loading` (sin esqueleto) */
    load: (force?: boolean, silent?: boolean) => Promise<void>
}

// ── Recarga en directo ──
// Lo que ya se ha cargado en esta visita se apunta aquí; con un partido nuevo (LiveToasts) se vuelve a
// pedir en silencio y las islas que lo usan se actualizan solas. Lo que no se ha cargado no se pide.
const refreshers = new Set<() => Promise<void>>()

/** Apunta algo que sabe recargarse (en silencio, solo si ya estaba cargado) */
export function registerLiveRefresh(fn: () => Promise<void>): void {
    refreshers.add(fn)
}

/**
 * Lo que se pide por un evento en directo, repartido en el tiempo: el evento llega a todos los
 * navegadores a la vez y, si todos pidiesen en el mismo segundo, el api se llevaría el pico entero.
 * Cada uno espera un rato al azar (por defecto, hasta 15 s).
 */
export function spreadLoad(fn: () => unknown, maxMs = 15_000): void {
    setTimeout(() => { void fn() }, Math.random() * maxMs)
}

/** Vuelve a pedir en silencio todo lo que ya estaba cargado (partido nuevo, etc.) */
export async function refreshLiveData(): Promise<void> {
    await Promise.all([...refreshers].map((fn) => fn().catch((e) => console.error("[liveRefresh]", e))))
}

/**
 * Recurso remoto con caché de módulo: la primera isla que lo pide dispara el fetch y
 * las demás reutilizan la misma promesa / datos (también entre navegaciones con ClientRouter).
 */
export function createCachedResource<T>(initial: T, loader: () => Promise<T>, opts: { live?: boolean } = {}): CachedResource<T> {
    // shallowRef: los datos se sustituyen enteros al cargar (nunca se mutan por dentro). Con ref() Vue
    // convertiría cada partido (~17 KB de stats) en proxies anidados y todo lo que los recorre iría más lento
    const data = shallowRef(initial) as Ref<T>
    const loading = ref(false)
    const status = ref(101)
    const error = ref("")
    const loaded = ref(false)
    let pending: Promise<void> | null = null

    const load = async (force = false, silent = false) => {
        if (loaded.value && !force) return
        if (pending) return pending
        if (!silent) loading.value = true
        pending = loader()
            .then((value) => {
                data.value = value
                status.value = 200
                error.value = ""
                loaded.value = true
            })
            .catch((e) => {
                // En silencio, si falla se queda lo que había
                if (silent && loaded.value) {
                    console.warn("[cachedResource] recarga en directo fallida", e)
                    return
                }
                if (e instanceof ApiError) {
                    status.value = e.httpStatus || 503
                    error.value = e.code
                } else {
                    status.value = 500
                    error.value = e instanceof Error ? e.message : String(e)
                }
                console.error("[cachedResource]", e)
            })
            .finally(() => {
                loading.value = false
                pending = null
            })
        return pending
    }

    const hasError = computed(() => !loading.value && status.value !== 101 && status.value !== 200)
    // `live: false` para lo que no cambia con un partido nuevo (p. ej. un partido ya jugado)
    if (opts.live !== false) registerLiveRefresh(() => (loaded.value ? load(true, true) : Promise.resolve()))

    return { data, loading, status, error, hasError, loaded, load }
}

/** Caché de recursos parametrizados (p. ej. un partido por id) */
export function createCachedResourceMap<T>(initial: T, loader: (key: string) => Promise<T>, opts: { live?: boolean } = {}) {
    const cache = new Map<string, CachedResource<T>>()
    return (key: string): CachedResource<T> => {
        let r = cache.get(key)
        if (!r) {
            r = createCachedResource(initial, () => loader(key), opts)
            cache.set(key, r)
        }
        return r
    }
}
