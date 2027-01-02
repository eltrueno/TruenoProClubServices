<script setup lang="ts">
/**
 * Sistema › «En directo ahora» (notifier): cuánta gente hay ahora mismo en la web de cada club y
 * qué está mirando (fichas de partido, de jugador y el TOTM, con su nombre), y un **aviso puntual**:
 * un mensaje que sale una vez como aviso emergente a quien esté en la web en ese momento.
 *
 * **Conexiones**: una a una, con su cuenta, IP, navegador y sistema. Oculto por defecto: solo se piden al
 * notifier (`GET /clients`, admins) al pulsar «Ver conexiones», y al ocultarlas se olvidan.
 *
 * Los datos llegan por la conexión de admin de AdminSystem (`live.stats`, cada vez que cambian; como
 * mucho cada 5 s). El aviso va directo al notifier (`POST /broadcast`, con la sesión de admin): no se
 * guarda en ningún sitio ni le llega a quien entre después.
 */
import { computed, ref, watch } from "vue"
import { MAX_BROADCAST_LENGTH, type ILiveClient, type ILiveClubStats } from "@trueno-proclub-services/shared"
import { CLUBS, NOTIFIER_URL } from "@/config/site"
import { relativeTime } from "@/lib/format"
import { toast } from "@/lib/toast"
import ClubCrest from "./ClubCrest.vue"

const props = defineProps<{
    /** lo último que ha llegado (null: aún nada) */
    stats: { clubs: Record<string, ILiveClubStats>; admins: number; at: string } | null
    /** conectado al notifier */
    connected: boolean
}>()
/** `sent`: aviso mandado (el panel refresca el registro de acciones) */
const emit = defineEmits<{ sent: [] }>()

const rows = computed(() => CLUBS.map((c) => {
    const s = props.stats?.clubs[c.id]
    return { club: c, clients: s?.clients ?? 0, background: s?.background ?? 0, bots: s?.bots ?? 0, watching: s?.watching ?? [] }
}))
const total = computed(() => rows.value.reduce((n, r) => n + r.clients, 0))

/** Dónde lleva cada cosa que se está mirando, en la web de su club */
function topicLink(webUrl: string, topic: string): string {
    const [kind, id] = topic.split(":")
    if (kind === "match") return `${webUrl}/partido?id=${encodeURIComponent(id)}`
    if (kind === "player") return `${webUrl}/jugador?id=${encodeURIComponent(id)}`
    return `${webUrl}/totm`
}
const TOPIC_KIND: Record<string, string> = { match: "Partido", player: "Jugador", totm: "TOTM" }
const topicKind = (topic: string) => TOPIC_KIND[topic.split(":")[0]] ?? "Página"

// ── Conexiones (oculto por defecto) ──
const showClients = ref(false)
const clients = ref<ILiveClient[] | null>(null)
const clientsError = ref("")
const clubOf = (id: string) => CLUBS.find((c) => c.id === id)
async function loadClients() {
    try {
        const r = await fetch(`${NOTIFIER_URL}/clients`, { credentials: "include", cache: "no-store" })
        if (!r.ok) throw new Error(r.status === 404 ? "el notifier desplegado aún no lo tiene" : r.status === 401 ? "la sesión ha caducado" : `HTTP ${r.status}`)
        const body = (await r.json()) as { response: ILiveClient[] }
        if (!showClients.value) return // se han ocultado mientras llegaban
        clients.value = body.response
        clientsError.value = ""
    } catch (e) {
        clientsError.value = `No se han podido cargar las conexiones (${e instanceof Error ? e.message : "error"})`
    }
}
function toggleClients() {
    showClients.value = !showClients.value
    clients.value = null
    clientsError.value = ""
    if (showClients.value) void loadClients()
}
// Abiertas, se ponen al día cuando cambia quién hay
watch(() => props.stats?.at, () => { if (showClients.value) void loadClients() })

// ── Aviso puntual ──
const text = ref("")
const url = ref("")
const targets = ref<string[]>(CLUBS.map((c) => c.id))
const sending = ref(false)
const urlOk = computed(() => !url.value.trim() || /^https:\/\/\S+$/.test(url.value.trim()))
const canSend = computed(() => !!NOTIFIER_URL && props.connected && !!text.value.trim() && urlOk.value && targets.value.length > 0 && !sending.value)

const ERRORS: Record<string, string> = {
    TOO_SOON: "espera unos segundos entre aviso y aviso",
    BAD_URL: "el enlace tiene que empezar por https://",
    EMPTY_TEXT: "falta el texto",
    UNAUTHORIZED: "la sesión ha caducado",
    FORBIDDEN: "hace falta ser admin",
}
async function send() {
    if (!canSend.value) return
    sending.value = true
    try {
        const r = await fetch(`${NOTIFIER_URL}/broadcast`, {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ clubs: targets.value, text: text.value.trim(), url: url.value.trim() || null }),
        })
        const body = (await r.json().catch(() => null)) as { status?: { message?: string }; response?: { reached: number } } | null
        if (!r.ok) throw new Error(body?.status?.message ?? `HTTP ${r.status}`)
        const n = body?.response?.reached ?? 0
        toast(n ? `Aviso enviado: le ha llegado a ${n} ${n === 1 ? "persona" : "personas"}` : "Aviso enviado, pero ahora mismo no hay nadie en la web", n ? "success" : "info")
        text.value = ""
        url.value = ""
        emit("sent")
    } catch (e) {
        const code = e instanceof Error ? e.message : ""
        toast(`No se ha podido mandar el aviso (${ERRORS[code] ?? code ?? "error"})`, "error")
    } finally {
        sending.value = false
    }
}
</script>

<template>
    <section class="flex flex-col gap-3" aria-labelledby="livenow-title">
        <div class="flex flex-wrap items-center justify-between gap-3">
            <h2 id="livenow-title" class="text-lg font-black flex items-center gap-2">
                En directo ahora
                <span v-if="connected && stats" class="badge badge-ghost badge-sm font-bold tabular-nums">{{ total }} en las webs</span>
            </h2>
            <span v-if="stats" class="text-xs text-base-content/65">Actualizado {{ relativeTime(stats.at) }}</span>
        </div>

        <p v-if="!NOTIFIER_URL" class="rounded-box bg-base-200 p-4 sm:p-5 text-sm text-base-content/70">Sin notifier (falta <code>PUBLIC_NOTIFIER_URL</code>): no se sabe quién hay en las webs.</p>
        <p v-else-if="!connected || !stats" class="rounded-box bg-base-200 p-4 sm:p-5 text-sm text-base-content/70">Conectando con el notifier…</p>

        <div v-else class="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <article v-for="r in rows" :key="r.club.id" class="rounded-box bg-base-200 p-4 sm:p-5 flex flex-col gap-3">
                <header class="flex items-center gap-3">
                    <ClubCrest :club="r.club" class="size-8" />
                    <div class="flex-1 min-w-0">
                        <p class="font-black truncate">{{ r.club.name }}</p>
                        <p class="text-xs text-base-content/65">{{ r.watching.reduce((n, w) => n + w.count, 0) }} mirando una ficha o el TOTM<template v-if="r.background"> · {{ r.background }} en segundo plano</template><template v-if="r.bots"> · {{ r.bots }} {{ r.bots === 1 ? "robot" : "robots" }} aparte</template></p>
                    </div>
                    <span class="text-3xl font-black tabular-nums" :class="r.clients ? 'text-success' : 'text-base-content/65'">{{ r.clients }}</span>
                </header>
                <p v-if="!r.watching.length" class="text-sm text-base-content/65">{{ r.clients ? "Nadie en una ficha ahora mismo: andan por la portada o las listas." : "Nadie en la web ahora mismo." }}</p>
                <ol v-else class="flex flex-col divide-y divide-base-content/10 text-sm">
                    <li v-for="w in r.watching.slice(0, 8)" :key="w.topic">
                        <a :href="topicLink(r.club.webUrl, w.topic)" target="_blank" rel="noopener" class="flex items-center gap-3 py-1.5 hover:text-primary">
                            <span class="text-[0.6875rem] uppercase tracking-widest font-black text-base-content/65 w-14 shrink-0">{{ topicKind(w.topic) }}</span>
                            <span class="flex-1 min-w-0 truncate font-semibold">{{ w.label ?? w.topic }}</span>
                            <span class="tabular-nums font-black">{{ w.count }}</span>
                        </a>
                    </li>
                </ol>
            </article>
        </div>

        <!-- Conexiones, una a una: oculto por defecto (lleva cuentas e IP) -->
        <div v-if="connected && stats" class="rounded-box bg-base-200 p-4 sm:p-5 flex flex-col gap-3">
            <div class="flex flex-wrap items-center justify-between gap-3">
                <div class="min-w-0">
                    <p class="font-black">Conexiones</p>
                    <p class="text-sm text-base-content/70">Cuenta, IP y navegador de cada una. Cada pestaña abierta es una conexión. No se guarda.</p>
                </div>
                <button type="button" class="btn btn-sm btn-outline" :aria-expanded="showClients" aria-controls="live-clients" @click="toggleClients">{{ showClients ? "Ocultar" : "Ver conexiones" }}</button>
            </div>
            <div v-if="showClients" id="live-clients">
                <p v-if="clientsError" class="text-sm text-error" role="alert">{{ clientsError }}</p>
                <p v-else-if="!clients" class="text-sm text-base-content/65">Cargando…</p>
                <p v-else-if="!clients.length" class="text-sm text-base-content/65">Nadie conectado ahora mismo.</p>
                <ul v-else class="flex flex-col divide-y divide-base-content/10 text-sm max-h-96 overflow-y-auto">
                    <li v-for="c in clients" :key="c.id" class="flex items-start gap-3 py-2">
                        <ClubCrest v-if="clubOf(c.club)" :club="clubOf(c.club)!" class="size-5 mt-0.5 shrink-0" />
                        <div class="flex-1 min-w-0">
                            <p class="flex flex-wrap items-center gap-x-2">
                                <span class="font-semibold truncate" :class="{ 'text-base-content/65': !c.account }">{{ c.account?.name ?? "Sin sesión" }}</span>
                                <span v-if="c.hidden" class="badge badge-ghost badge-xs font-bold">En segundo plano</span>
                                <span v-if="c.bot" class="badge badge-warning badge-xs font-bold">Robot</span>
                                <span class="font-mono text-xs text-base-content/70 break-all">{{ c.ip ?? "IP desconocida" }}</span>
                            </p>
                            <p class="text-xs text-base-content/65 break-words">{{ c.browser ?? "Navegador desconocido" }}<template v-if="c.os"> · {{ c.os }}</template><template v-if="c.topic"> · {{ topicKind(c.topic) }}<template v-if="c.label">: {{ c.label }}</template></template></p>
                        </div>
                        <span class="text-xs text-base-content/65 shrink-0">{{ relativeTime(c.since) }}</span>
                    </li>
                </ul>
            </div>
        </div>

        <!-- Aviso puntual -->
        <form class="rounded-box bg-base-200 p-4 sm:p-5 flex flex-col gap-3" @submit.prevent="send">
            <div>
                <p class="font-black">Mandar un aviso ahora</p>
                <p class="text-sm text-base-content/70">Sale una vez, como aviso emergente, a quien esté en la web en este momento (no a quien entre después). Por ejemplo, «¡Empieza el directo en Twitch!».</p>
            </div>
            <textarea v-model="text" class="textarea w-full" rows="2" :maxlength="MAX_BROADCAST_LENGTH" placeholder="Texto del aviso" aria-label="Texto del aviso"></textarea>
            <input v-model="url" type="url" inputmode="url" class="input w-full" :class="{ 'input-error': !urlOk }" placeholder="Enlace (opcional): https://…" aria-label="Enlace del aviso (opcional)" />
            <p v-if="!urlOk" class="text-xs text-error -mt-2">El enlace tiene que empezar por https://</p>
            <div class="flex flex-wrap items-center justify-between gap-3">
                <div class="flex flex-wrap gap-3" role="group" aria-label="A qué webs">
                    <label v-for="c in CLUBS" :key="c.id" class="label cursor-pointer gap-2">
                        <input v-model="targets" type="checkbox" class="checkbox checkbox-sm" :value="c.id" />
                        <ClubCrest :club="c" class="size-5" />{{ c.name }}
                    </label>
                </div>
                <div class="flex items-center gap-3">
                    <span class="text-xs text-base-content/65 tabular-nums">{{ text.length }}/{{ MAX_BROADCAST_LENGTH }}</span>
                    <button type="submit" class="btn btn-primary btn-sm" :disabled="!canSend">
                        <span v-if="sending" class="loading loading-spinner loading-xs"></span>
                        Mandar aviso
                    </button>
                </div>
            </div>
        </form>
    </section>
</template>
