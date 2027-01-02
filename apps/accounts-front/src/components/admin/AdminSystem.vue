<script setup lang="ts">
/**
 * Sistema: cómo está cada club (api, worker en directo, último partido, RabbitMQ), botones para
 * sincronizar ya con EA o recalcular stats (trabajos que se siguen hasta que acaban), los
 * mantenimientos (arreglos de partidos guardados y borrados, con vista previa antes de aplicar), el TOTM del derbi y el registro
 * de acciones de admin (lo de los clubes y lo del servicio de cuentas, juntos y por fecha).
 */
import { computed, onBeforeUnmount, onMounted, ref } from "vue"
import { totmName, type LiveEvent } from "@trueno-proclub-services/shared"
import AdminLiveNow from "./AdminLiveNow.vue"
import AdminFailedEvents from "./AdminFailedEvents.vue"
import AdminTotmSchedule from "./AdminTotmSchedule.vue"
import type { IAdminAuditEntry, IAdminIngestHealth, IAdminStatus, IAdminWorkerHealth, IMaintenancePreview, IMaintenanceTask, IAdminTotm, IWorkerJob } from "@trueno-proclub-services/shared"
import { ApiError, authApi, clubApi } from "@/lib/api"
import { CLUBS, NOTIFIER_URL, type ClubLink } from "@/config/site"
import { relativeTime, roleLabel } from "@/lib/format"
import { toast } from "@/lib/toast"
import ClubCrest from "./ClubCrest.vue"

/** El club elegido arriba en el panel: se enseña solo ese (lo global del registro, siempre) */
const props = defineProps<{ clubFilter: "all" | ClubLink["id"] }>()
const shownClubs = computed(() => CLUBS.filter((c) => props.clubFilter === "all" || c.id === props.clubFilter))

const statuses = ref<Record<string, IAdminStatus | null>>({})
const statusError = ref<Record<string, string>>({})
const loadingStatus = ref(true)

async function loadStatus() {
    loadingStatus.value = true
    await Promise.all(CLUBS.map(async (c) => {
        try {
            statuses.value[c.id] = await clubApi(c).admin.status()
            delete statusError.value[c.id]
        } catch (e) {
            statuses.value[c.id] = null
            statusError.value[c.id] = e instanceof ApiError ? e.code : "ERROR"
        }
    }))
    loadingStatus.value = false
}

// ── Worker e ingest en directo: ping por RPC cada 10 s mientras la pestaña se ve ──
const workers = ref<Record<string, IAdminWorkerHealth | null>>({})
const ingests = ref<Record<string, IAdminIngestHealth | null>>({})
async function loadWorkers() {
    await Promise.all(CLUBS.flatMap((c) => [
        (async () => {
            try {
                const h = await clubApi(c).admin.worker()
                workers.value[c.id] = h
                if (h.alive) for (const j of h.jobs ?? []) if (isLiveJob(j) && !tracked.value[jobKey(c, j)]) track(c, j)
            } catch {
                // El api no responde: eso ya lo dice el estado del club
                workers.value[c.id] = null
            }
        })(),
        (async () => {
            try {
                const h = await clubApi(c).admin.ingest()
                ingests.value[c.id] = h
                if (h.alive) for (const j of h.jobs ?? []) if (isLiveJob(j) && !tracked.value[jobKey(c, j)]) track(c, j)
            } catch {
                ingests.value[c.id] = null
            }
        })(),
    ]))
}
let workerTimer: ReturnType<typeof setInterval> | null = null
const tick = () => { if (document.visibilityState === "visible") void loadWorkers() }
onMounted(() => { void loadWorkers(); workerTimer = setInterval(tick, 10_000) })
onBeforeUnmount(() => {
    if (workerTimer) clearInterval(workerTimer)
    if (pollTimer) clearInterval(pollTimer)
})

const TASK_LABEL: Record<string, string> = { process: "procesando partidos nuevos", periodic: "revisando pendientes y logros de cuenta", recalculate: "recalculando stats", totm: "calculando el TOTM", startup: "arrancando", maintenance: "aplicando un mantenimiento" }
/** "sincronizando con EA (12 s) · 1 esperando" o "Libre" */
function queueText(h: WorkerUp): string {
    const q = h.queue
    const secs = q.runningSince ? Math.max(0, Math.round((Date.now() - new Date(q.runningSince).getTime()) / 1000)) : 0
    const running = q.running ? `${TASK_LABEL[q.running] ?? q.running} (${secs < 90 ? `${secs} s` : `${Math.round(secs / 60)} min`})` : "Libre"
    return q.waiting ? `${running} · ${q.waiting} esperando` : running
}
type WorkerUp = Extract<IAdminWorkerHealth, { alive: true }>
type WorkerDown = Extract<IAdminWorkerHealth, { alive: false }>
/** Las dos filas «en directo» de cada club: el ingest (EA) y el worker (lo demás) */
interface ServiceRow { key: string; alive: boolean; title: string; detail: string; message?: string }
function serviceRows(id: string): ServiceRow[] {
    const rows: ServiceRow[] = []
    const ing = ingests.value[id]
    if (ing) rows.push(ing.alive
        ? { key: "ingest", alive: true, title: "Ingest activo", detail: `v${ing.version} · ${ing.instance} · ${ing.latencyMs} ms · ${ing.syncing ? "preguntando a EA ahora" : `pregunta a EA cada ${Math.round(ing.intervalSec / 60)} min`}` }
        : { key: "ingest", alive: false, title: "El ingest no responde", detail: `${WORKER_DOWN[ing.reason]}: no llegan partidos nuevos`, message: ing.message })
    const w = workers.value[id]
    if (w) rows.push(w.alive
        ? { key: "worker", alive: true, title: "Worker activo", detail: `v${w.version} · arrancó ${relativeTime(w.startedAt)} · ${w.latencyMs} ms · Ahora: ${queueText(w)}` }
        : { key: "worker", alive: false, title: "El worker no responde", detail: `${WORKER_DOWN[w.reason]}: los partidos se quedan sin procesar`, message: w.message })
    return rows
}
const WORKER_DOWN: Record<WorkerDown["reason"], string> = {
    disabled: "Sin RabbitMQ en el api: no se le puede preguntar",
    unavailable: "No está escuchando (parado o sin conexión con RabbitMQ)",
    timeout: "No contesta (puede estar colgado)",
    error: "Error al preguntarle",
}

// ── Sincronizar / recalcular ──
const busy = ref<Record<string, boolean>>({})
const confirmRecalc = ref<ClubLink | null>(null)
const recalcDialog = ref<HTMLDialogElement | null>(null)

// ── Trabajos (sincronizar: el ingest; recalcular, mantenimientos, TOTM: el worker): se aceptan al
//    momento, llegan en directo por el notifier y, por si acaso, se consultan cada 2 s hasta que acaban ──
type Tracked = { club: ClubLink; job: IWorkerJob; lost?: boolean }
const tracked = ref<Record<string, Tracked>>({})
const jobKey = (c: ClubLink, j: Pick<IWorkerJob, "kind" | "label">) => `${c.id}:${j.kind}:${j.label}`
const trackedFor = (c: ClubLink, kind: IWorkerJob["kind"], label: string): Tracked | undefined => tracked.value[`${c.id}:${kind}:${label}`]
const isLiveJob = (j: IWorkerJob) => j.state === "queued" || j.state === "running"
const isLive = (t?: Tracked) => !!t && !t.lost && isLiveJob(t.job)
/** Para el "lleva 12 s" (se refresca con cada consulta) */
const now = ref(Date.now())
let pollTimer: ReturnType<typeof setInterval> | null = null

/** Quién lleva el trabajo: la sincronización, el ingest; lo demás, el worker */
const whoRuns = (j: IWorkerJob) => (j.kind === "sync" ? "el ingest" : "el worker")
function track(c: ClubLink, job: IWorkerJob) {
    tracked.value[jobKey(c, job)] = { club: c, job }
    if (isLiveJob(job) && !pollTimer) pollTimer = setInterval(pollJobs, 2000)
    refreshAuditSoon()
}
async function pollJobs() {
    now.value = Date.now()
    const live = Object.entries(tracked.value).filter(([, t]) => isLive(t))
    if (!live.length) {
        if (pollTimer) clearInterval(pollTimer)
        pollTimer = null
        return
    }
    await Promise.all(live.map(async ([key, t]) => {
        try {
            const job = await clubApi(t.club).admin.job(t.job.id)
            tracked.value[key] = { ...t, job }
            if (!isLiveJob(job)) finished(t.club, job)
        } catch (e) {
            if (e instanceof ApiError && e.httpStatus === 404) {
                tracked.value[key] = { ...t, lost: true }
                toast(`${t.club.name}: ${whoRuns(t.job)} se ha reiniciado y no se sabe cómo acabó «${t.job.label}»`, "error")
            }
            // Otros errores (red, api): se vuelve a probar en la siguiente vuelta
        }
    }))
}
function finished(c: ClubLink, job: IWorkerJob) {
    if (job.state === "done") toast(`${c.name} · ${job.label}: ${job.result?.summary ?? "hecho"}`, "success")
    else toast(`${c.name} · ${job.label} ha fallado: ${job.error ?? "sin detalle"}`, "error")
    void loadStatus()
    void loadWorkers()
    if (job.kind === "totm") void loadTotms()
    refreshAuditSoon()
}
const secs = (from?: string | null, to?: string | null) => {
    if (!from) return ""
    const n = Math.max(0, Math.round(((to ? new Date(to).getTime() : now.value) - new Date(from).getTime()) / 1000))
    return n < 90 ? `${n} s` : `${Math.round(n / 60)} min`
}
/** Una línea con cómo va: en cola, en marcha (y cuánto lleva), hecho (resumen y duración) o fallido */
function jobLine(t: Tracked): { tone: string; text: string; live: boolean } {
    const j = t.job
    if (t.lost) return { tone: "text-warning", text: `${whoRuns(j) === "el ingest" ? "El ingest" : "El worker"} se reinició: no se sabe cómo acabó`, live: false }
    if (j.state === "queued") return { tone: "text-base-content/70", text: "En cola, detrás de otra tarea…", live: true }
    if (j.state === "running") return { tone: "text-base-content/70", text: `En marcha · ${secs(j.startedAt)}`, live: true }
    if (j.state === "done") return { tone: "text-success", text: `${j.result?.summary ?? "Hecho"} · ${secs(j.startedAt ?? j.queuedAt, j.finishedAt)} · ${relativeTime(j.finishedAt) ?? ""}`, live: false }
    return { tone: "text-error", text: `Falló: ${j.error ?? "sin detalle"}`, live: false }
}
/** Errores del api al hablar con el worker, en cristiano */
function errText(e: unknown): string {
    if (!(e instanceof ApiError)) return "error inesperado"
    if (e.code === "WORKER_UNAVAILABLE") return "el worker no está escuchando (parado o sin RabbitMQ)"
    if (e.code === "WORKER_TIMEOUT") return "el worker no contesta"
    if (e.code === "WORKER_OUTDATED") return "el worker es de una versión anterior (sin esta función)"
    if (e.code === "INGEST_UNAVAILABLE") return "el ingest no está escuchando (parado o sin RabbitMQ)"
    if (e.code === "INGEST_TIMEOUT") return "el ingest no contesta"
    if (e.code === "INGEST_OUTDATED") return "el api espera un ingest más nuevo"
    return e.message && e.message !== e.code ? e.message : e.code
}

const JOB_LABEL = { sync: "Sincronizar con EA", recalculate: "Recalcular stats" } as const
const JOB_KINDS = ["sync", "recalculate"] as const
async function run(c: ClubLink, what: "sync" | "recalculate") {
    busy.value[`${c.id}-${what}`] = true
    try {
        track(c, await (what === "sync" ? clubApi(c).admin.syncNow() : clubApi(c).admin.recalculate()))
        setTimeout(loadWorkers, 1000)
    } catch (e) {
        toast(`${c.name}: no se ha podido (${errText(e)})`, "error")
    } finally {
        busy.value[`${c.id}-${what}`] = false
    }
}

// ── Mantenimientos ──
const tasks = ref<IMaintenanceTask[]>([])
const tasksError = ref<string | null>(null)
const tasksLoading = ref(true)
/** La lista es la misma en todos los workers (mismo código): se pide al primero que conteste */
async function loadTasks() {
    tasksLoading.value = true
    for (const c of CLUBS) {
        try {
            tasks.value = await clubApi(c).admin.maintenance()
            tasksError.value = null
            break
        } catch (e) {
            tasksError.value = errText(e)
        }
    }
    tasksLoading.value = false
}
const preview = ref<{ club: ClubLink; task: IMaintenanceTask; data: IMaintenancePreview } | null>(null)
const previewLoading = ref<string | null>(null)
const previewDialog = ref<HTMLDialogElement | null>(null)
const applying = ref(false)
async function openPreview(c: ClubLink, t: IMaintenanceTask) {
    previewLoading.value = `${c.id}:${t.name}`
    try {
        preview.value = { club: c, task: t, data: await clubApi(c).admin.previewMaintenance(t.name) }
        if (!previewDialog.value?.open) previewDialog.value?.showModal()
    } catch (e) {
        toast(`${c.name}: no se ha podido revisar (${errText(e)})`, "error")
    } finally {
        previewLoading.value = null
    }
}
async function applyPreview() {
    const p = preview.value
    if (!p) return
    applying.value = true
    try {
        track(p.club, await clubApi(p.club).admin.applyMaintenance(p.task.name, p.data.affected))
        previewDialog.value?.close()
    } catch (e) {
        toast(`${p.club.name}: ${errText(e)}`, "error")
        // Ha cambiado desde la vista previa: se vuelve a mirar
        if (e instanceof ApiError && e.httpStatus === 409) await openPreview(p.club, p.task)
    } finally {
        applying.value = false
    }
}
// ── Herramientas (desplegable al final): TOTM y mantenimientos. Se cargan al abrirlo ──
const toolsLoaded = ref(false)
function onToolsToggle(e: Event) {
    if (!(e.target as HTMLDetailsElement).open || toolsLoaded.value) return
    toolsLoaded.value = true
    void loadTasks()
    void loadTotms()
}
/** El TOTM del derbi es uno para todos los clubes: vale con preguntar al primero que conteste */
const totms = ref<IAdminTotm[] | null | undefined>(undefined)
const totmPick = ref("")
const totmAnnounce = ref(false)
async function loadTotms() {
    for (const c of shownClubs.value) {
        try {
            totms.value = await clubApi(c).admin.totms()
            if (!totms.value.some((t) => t.period === totmPick.value)) totmPick.value = totms.value[0]?.period ?? ""
            return
        } catch { /* al siguiente */ }
    }
    totms.value = null
}
const totmOption = (t: IAdminTotm) => `${totmName(t.period)} · ${!t.closedAt ? "sin publicar" : t.players ? `${t.matches} derbis, estrella ${t.star ?? "sin decidir"}` : "sin once"}`
const totmJobs = computed(() => shownClubs.value.map((c) => trackedFor(c, "totm", totmName(totmPick.value))).filter((t) => !!t))
/** Lo rehace un worker; para anunciarlo otra vez, el de cada club en su Discord */
async function redoTotm() {
    const period = totmPick.value
    if (!period) return
    busy.value.totm = true
    for (const c of totmAnnounce.value ? shownClubs.value : shownClubs.value.slice(0, 1)) {
        try {
            track(c, await clubApi(c).admin.redoTotm(period, totmAnnounce.value))
        } catch (e) {
            toast(`${c.name}: no se ha podido (${errText(e)})`, "error")
        }
    }
    busy.value.totm = false
}
const fmtDay = (ts: number) => new Date(ts * 1000).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "2-digit" })

function askRecalc(c: ClubLink) {
    confirmRecalc.value = c
    recalcDialog.value?.showModal()
}

/** El worker sincroniza cada `intervalSec`: si lleva más del triple sin hacerlo, algo pasa */
function syncHealth(s: IAdminStatus | null): { tone: string; text: string } {
    const w = s?.worker
    if (!w?.lastSyncAt) return { tone: "badge-ghost", text: "Sin datos" }
    if (w.lastSyncOk === false) return { tone: "badge-error", text: "Falló" }
    const age = (Date.now() - new Date(w.lastSyncAt).getTime()) / 1000
    if (age > (w.intervalSec ?? 300) * 3) return { tone: "badge-warning", text: "Parado" }
    return { tone: "badge-success", text: "Al día" }
}
const fmtDate = (v?: string | Date | null) => (v ? new Date(v).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—")

// ── Registro de acciones ──
const audit = ref<IAdminAuditEntry[]>([])
const auditLoading = ref(true)
/** `silent`: al refrescar no se vuelve al esqueleto (la lista se queda y se cambia al llegar) */
async function loadAudit(silent = false) {
    if (!silent) auditLoading.value = true
    const lists = await Promise.all([
        authApi.adminAudit(200).catch(() => []),
        ...CLUBS.map((c) => clubApi(c).admin.audit(200).catch(() => [])),
    ])
    // Lo global (vínculos, fotos) está en la base compartida: llega de cada api, se queda una vez
    const byId = new Map<string, IAdminAuditEntry>()
    for (const list of lists) for (const e of list) byId.set(e.id, e)
    audit.value = [...byId.values()].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
    auditLoading.value = false
}
/*
 * El registro se refresca solo: al lanzar o acabar algo desde aquí, con cada evento del notifier
 * (también lo que hace otro admin), al volver a la pestaña del navegador y cada 30 s mientras se ve.
 */
let auditTimer: ReturnType<typeof setTimeout> | null = null
function refreshAuditSoon(delay = 800) {
    if (auditTimer) clearTimeout(auditTimer)
    auditTimer = setTimeout(() => { auditTimer = null; void loadAudit(true) }, delay)
}
const AUDIT_EVERY_MS = 30_000
let auditPoll: ReturnType<typeof setInterval> | null = null
function onVisibility() {
    if (document.visibilityState === "visible") { refreshAuditSoon(0); checkLive() }
}

const clubByEaId = computed(() => new Map(CLUBS.map((c) => [statuses.value[c.id]?.clubId, c] as const).filter(([id]) => !!id)))

const ACTION_TEXT: Record<string, string> = {
    "member.link": "vinculó una cuenta a",
    "member.unlink": "desvinculó la cuenta de",
    "member.photo": "cambió la foto de",
    "member.photo.upload": "subió una foto de",
    "linkRequest.approve": "aprobó la solicitud de",
    "linkRequest.reject": "rechazó la solicitud de",
    "player.hide": "ocultó en las webs a",
    "player.show": "volvió a mostrar a",
    "match.void": "marcó como nulo",
    "match.unvoid": "quitó el nulo a",
    "match.voidAuto": "devolvió al automático",
    "worker.sync": "pidió sincronizar con EA",
    "worker.recalculate": "pidió recalcular stats",
    "worker.maintenance": "aplicó el mantenimiento",
    "worker.totm": "rehízo el",
    "totm.schedule": "cambió cuándo sale el",
    "events.retry": "reintentó tareas fallidas",
    "events.discard": "descartó tareas fallidas",
    "user.role": "cambió el rol de",
    "token.create": "creó el token",
    "token.revoke": "revocó un token",
    "settings.update": "cambió los ajustes",
    "bot.test": "probó el bot en",
    "market.move": "movió el anuncio",
    "market.delete": "borró el anuncio",
    "notice.broadcast": "mandó el aviso",
}
type Kind = "all" | "players" | "matches" | "accounts" | "market" | "system"
const KIND_OF = (a: string): Kind =>
    a.startsWith("member") || a.startsWith("linkRequest") || a.startsWith("player") ? "players"
        : a.startsWith("match") ? "matches"
            : a.startsWith("user") || a.startsWith("token") ? "accounts"
                : a.startsWith("market") ? "market" : "system"
const KINDS: { id: Kind; label: string }[] = [
    { id: "all", label: "Todo" }, { id: "players", label: "Jugadores" }, { id: "matches", label: "Partidos" },
    { id: "accounts", label: "Cuentas" }, { id: "market", label: "Mercado" }, { id: "system", label: "Sistema" },
]
/** Rutas cambiadas (bot.matches.channels…) → lo que se ve en la pestaña de ajustes, sin repetir */
const SETTING_GROUPS: [string, string][] = [
    ["bot.matches", "partidos"], ["bot.moments", "momentos"], ["bot.totm", "TOTM"],
    ["bot.achievements", "logros"], ["bot", "bot"], ["worker.syncPaused", "sincronización"],
    ["web.notice", "aviso de la web"], ["web.live", "directo"],
]
const settingGroups = (paths: unknown[]) =>
    [...new Set(paths.map((p) => SETTING_GROUPS.find(([pre]) => String(p) === pre || String(p).startsWith(`${pre}.`))?.[1] ?? String(p)))].join(", ")
const kind = ref<Kind>("all")
const inShownClub = (e: IAdminAuditEntry) => props.clubFilter === "all" || !e.clubId || clubByEaId.value.get(e.clubId)?.id === props.clubFilter
const visibleAudit = computed(() => audit.value.filter((e) => inShownClub(e) && (kind.value === "all" || KIND_OF(e.action) === kind.value)).slice(0, 150))
function extra(e: IAdminAuditEntry): string {
    const d = (e.details ?? {}) as Record<string, unknown>
    if (e.action === "user.role") return `${roleLabel(String(d.from))} → ${roleLabel(String(d.to))}`
    if (e.action === "linkRequest.reject" && d.kind === "hide") return `(ocultarse${d.userName ? `, cuenta ${d.userName}` : ""})`
    if (["linkRequest.approve", "linkRequest.reject", "player.hide"].includes(e.action)) return d.userName ? `(cuenta ${d.userName})` : ""
    if (e.action === "member.photo" || e.action === "member.photo.upload") return d.scope === "club" ? "(solo en este club)" : ""
    if (e.action === "totm.schedule" && d.closesAt) return `(${new Date(String(d.closesAt)).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Madrid" })})`
    if (e.action.startsWith("events.")) return `(${d.count})`
    if (e.action === "settings.update" && Array.isArray(d.changed)) return `(${settingGroups(d.changed)})`
    const via = d.via === "discord" ? "desde Discord" : d.via === "web" ? "desde la web" : ""
    if (e.action === "market.move") return [d.author ? `de ${d.author}` : "", `a ${d.to === "competitive" ? "Competitivo" : "No competitivo"}`, via].filter(Boolean).join(" · ")
    if (e.action === "market.delete") return [d.author ? `de ${d.author}` : "", via].filter(Boolean).join(" · ")
    if (e.action === "notice.broadcast") return `(a ${d.clubs || "todos"}${typeof d.reached === "number" ? ` · lo recibieron ${d.reached}` : ""})`
    return ""
}

// ── En directo (notifier, canal de admin): los trabajos y las sincronizaciones, al momento ──
// (también los que lanza otro admin). Sin notifier, sigue la consulta cada 2 s de los trabajos
const live = ref(false)
let liveSource: EventSource | null = null
/** «En directo ahora»: quién hay en cada web (llega al conectar y cada vez que cambia) */
const liveStats = ref<Extract<LiveEvent, { type: "live.stats" }> | null>(null)
let statusTimer: ReturnType<typeof setTimeout> | null = null
const refreshStatusSoon = () => {
    if (statusTimer) clearTimeout(statusTimer)
    statusTimer = setTimeout(() => { void loadStatus(); void loadWorkers() }, 500)
}
function onLive(e: LiveEvent) {
    const c = CLUBS.find((x) => x.id === e.club)
    if (!c) return
    if (e.type === "worker.job") {
        const key = jobKey(c, e.job)
        const prev = tracked.value[key]
        // Uno nuevo (de otro admin) o el siguiente del mismo tipo: se sigue igual
        if (!prev || prev.job.id !== e.job.id) {
            if (isLiveJob(e.job)) track(c, e.job)
            return
        }
        const wasLive = isLive(prev)
        tracked.value[key] = { ...prev, job: e.job, lost: false }
        if (wasLive && !isLiveJob(e.job)) finished(c, e.job)
    } else if (e.type === "worker.sync") {
        refreshStatusSoon()
    }
    refreshAuditSoon()
}
/**
 * Vigilante (como useLiveEvents en las webs): el notifier manda un `ping` cada 25 s. Si pasan 70 s sin
 * nada (pestaña en segundo plano, Cloudflare que corta sin avisar…), la conexión se da por muerta: se
 * reconecta y se vuelve a pedir el estado, por lo que se haya perdido mientras tanto.
 */
const STALE_MS = 70_000
let lastSeen = 0
let watchdog: ReturnType<typeof setInterval> | null = null
const seen = () => { lastSeen = Date.now() }
function connectLive() {
    if (!NOTIFIER_URL || typeof EventSource === "undefined") return
    liveSource?.close()
    seen()
    liveSource = new EventSource(`${NOTIFIER_URL}/events/admin`, { withCredentials: true })
    liveSource.addEventListener("ready", (m) => {
        live.value = true
        seen()
        // El notifier no ha podido reponer lo perdido (se ha reiniciado…): se pide el estado otra vez
        try { if ((JSON.parse((m as MessageEvent<string>).data) as { missed?: boolean }).missed) { void loadStatus(); void loadWorkers(); refreshAuditSoon(0) } } catch { /* nada */ }
    })
    liveSource.addEventListener("ping", seen)
    liveSource.addEventListener("error", () => { live.value = false })
    liveSource.addEventListener("live.stats", (m) => {
        seen()
        try { liveStats.value = JSON.parse((m as MessageEvent<string>).data) } catch { /* nada */ }
    })
    for (const type of ["worker.job", "worker.sync"]) {
        liveSource.addEventListener(type, (m) => {
            seen()
            try { onLive(JSON.parse((m as MessageEvent<string>).data) as LiveEvent) } catch { /* nada */ }
        })
    }
}
function checkLive() {
    if (!liveSource) return
    if (liveSource.readyState !== EventSource.CLOSED && Date.now() - lastSeen <= STALE_MS) return
    live.value = false
    connectLive()
    void loadStatus(); void loadWorkers(); refreshAuditSoon(0)
}
onBeforeUnmount(() => {
    liveSource?.close()
    if (watchdog) clearInterval(watchdog)
    window.removeEventListener("online", checkLive)
    if (statusTimer) clearTimeout(statusTimer)
    if (auditTimer) clearTimeout(auditTimer)
    if (auditPoll) clearInterval(auditPoll)
    document.removeEventListener("visibilitychange", onVisibility)
})

onMounted(() => {
    loadStatus(); loadAudit(); connectLive()
    watchdog = setInterval(checkLive, 15_000)
    window.addEventListener("online", checkLive)
    auditPoll = setInterval(() => { if (document.visibilityState === "visible") void loadAudit(true) }, AUDIT_EVERY_MS)
    document.addEventListener("visibilitychange", onVisibility)
})
</script>

<template>
    <div class="flex flex-col gap-8">
        <!-- Estado por club -->
        <section>
            <div class="flex items-center justify-between gap-3 mb-3">
                <h2 class="text-lg font-black flex items-center gap-2">Estado de los clubes
                    <span v-if="live" class="badge badge-success badge-sm gap-1 font-bold" title="Conectado al notifier: los trabajos y sincronizaciones se ven al momento"><span class="size-1.5 rounded-full bg-current motion-safe:animate-pulse"></span>En directo</span>
                </h2>
                <button type="button" class="btn btn-sm btn-ghost" :disabled="loadingStatus" @click="loadStatus">Actualizar</button>
            </div>
            <div class="grid grid-cols-1 gap-4" :class="{ 'xl:grid-cols-2': shownClubs.length > 1 }">
                <article v-for="c in shownClubs" :key="c.id" class="rounded-box bg-base-200 p-4 sm:p-5 flex flex-col gap-4">
                    <header class="flex items-center gap-3">
                        <ClubCrest :club="c" class="size-8" />
                        <h3 class="font-black text-lg flex-1">{{ c.name }}</h3>
                        <span v-if="loadingStatus && !statuses[c.id]" class="loading loading-spinner loading-sm"></span>
                        <span v-else-if="statusError[c.id]" class="badge badge-error">Api caído</span>
                        <span v-else class="badge" :class="syncHealth(statuses[c.id] ?? null).tone">{{ syncHealth(statuses[c.id] ?? null).text }}</span>
                    </header>

                    <!-- Ingest y worker en directo (ping por RPC) -->
                    <div v-for="r in statusError[c.id] ? [] : serviceRows(c.id)" :key="r.key" class="flex items-start gap-2.5 rounded-xl px-3 py-2.5 text-sm -mb-2"
                        :class="r.alive ? 'bg-success/10' : 'bg-error/10'" aria-live="polite">
                        <span class="relative mt-1.5 flex size-2.5 shrink-0" aria-hidden="true">
                            <span v-if="r.alive" class="absolute inline-flex size-full rounded-full bg-success opacity-60 motion-safe:animate-ping"></span>
                            <span class="relative inline-flex size-2.5 rounded-full" :class="r.alive ? 'bg-success' : 'bg-error'"></span>
                        </span>
                        <div class="min-w-0">
                            <p class="font-bold" :class="{ 'text-error': !r.alive }">{{ r.title }}</p>
                            <p class="text-xs text-base-content/70" :title="r.message">{{ r.detail }}</p>
                        </div>
                    </div>

                    <p v-if="statusError[c.id]" class="text-sm text-error">El api no responde ({{ statusError[c.id] }}).</p>
                    <dl v-else-if="statuses[c.id]" class="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                        <div>
                            <dt class="text-xs uppercase font-black tracking-wider text-base-content/65">Última sincronización</dt>
                            <dd class="font-bold">{{ relativeTime(statuses[c.id]!.worker?.lastSyncAt) ?? "—" }}</dd>
                            <dd class="text-xs text-base-content/70">
                                <template v-if="statuses[c.id]!.worker?.lastSyncOk === false">Error: {{ statuses[c.id]!.worker?.lastSyncError }}</template>
                                <template v-else-if="statuses[c.id]!.worker?.lastSyncAt">{{ statuses[c.id]!.worker?.lastSyncInserted ?? 0 }} partidos nuevos · cada {{ Math.round((statuses[c.id]!.worker?.intervalSec ?? 300) / 60) }} min</template>
                            </dd>
                        </div>
                        <div>
                            <dt class="text-xs uppercase font-black tracking-wider text-base-content/65">Último partido</dt>
                            <dd class="font-bold">{{ statuses[c.id]!.lastMatch ? relativeTime(new Date(statuses[c.id]!.lastMatch!.timestamp * 1000)) : "—" }}</dd>
                            <dd class="text-xs text-base-content/70">{{ statuses[c.id]!.lastMatch ? fmtDate(new Date(statuses[c.id]!.lastMatch!.timestamp * 1000)) : "" }}</dd>
                        </div>
                        <div>
                            <dt class="text-xs uppercase font-black tracking-wider text-base-content/65">Último recálculo</dt>
                            <dd class="font-bold">{{ relativeTime(statuses[c.id]!.worker?.lastRecalcAt) ?? "—" }}</dd>
                            <dd class="text-xs text-base-content/70">Worker arrancado {{ relativeTime(statuses[c.id]!.worker?.startedAt) ?? "—" }}</dd>
                        </div>
                        <div>
                            <dt class="text-xs uppercase font-black tracking-wider text-base-content/65">En la base</dt>
                            <dd class="font-bold tabular-nums">{{ statuses[c.id]!.matches }} partidos · {{ statuses[c.id]!.members }} jugadores</dd>
                            <dd class="text-xs" :class="statuses[c.id]!.events ? 'text-base-content/70' : 'text-warning'">{{ statuses[c.id]!.events ? "RabbitMQ conectado" : "Sin RabbitMQ: los botones no llegan al ingest ni al worker" }}</dd>
                        </div>
                    </dl>

                    <AdminFailedEvents v-if="!statusError[c.id] && statuses[c.id]?.failedEvents" :club="c" :count="statuses[c.id]!.failedEvents!" @changed="loadStatus(); refreshAuditSoon()" />

                    <div class="flex flex-wrap gap-2 mt-auto">
                        <button type="button" class="btn btn-sm btn-primary" :disabled="!!statusError[c.id] || busy[`${c.id}-sync`] || isLive(trackedFor(c, 'sync', JOB_LABEL.sync))" @click="run(c, 'sync')">
                            <span v-if="busy[`${c.id}-sync`] || isLive(trackedFor(c, 'sync', JOB_LABEL.sync))" class="loading loading-spinner loading-xs"></span>
                            Sincronizar ahora
                        </button>
                        <button type="button" class="btn btn-sm btn-outline" :disabled="!!statusError[c.id] || busy[`${c.id}-recalculate`] || isLive(trackedFor(c, 'recalculate', JOB_LABEL.recalculate))" @click="askRecalc(c)">
                            <span v-if="busy[`${c.id}-recalculate`] || isLive(trackedFor(c, 'recalculate', JOB_LABEL.recalculate))" class="loading loading-spinner loading-xs"></span>
                            Recalcular stats
                        </button>
                    </div>
                    <!-- Cómo van (o cómo acabaron) los trabajos pedidos desde aquí -->
                    <ul v-if="JOB_KINDS.some((k) => trackedFor(c, k, JOB_LABEL[k]))" class="flex flex-col gap-1 text-xs -mt-1" aria-live="polite">
                        <template v-for="kind in JOB_KINDS" :key="kind">
                            <li v-if="trackedFor(c, kind, JOB_LABEL[kind])" class="flex items-center gap-1.5" :class="jobLine(trackedFor(c, kind, JOB_LABEL[kind])!).tone">
                                <span v-if="jobLine(trackedFor(c, kind, JOB_LABEL[kind])!).live" class="loading loading-spinner loading-xs"></span>
                                <b class="font-bold text-base-content">{{ JOB_LABEL[kind] }}:</b> {{ jobLine(trackedFor(c, kind, JOB_LABEL[kind])!).text }}
                            </li>
                        </template>
                    </ul>
                </article>
            </div>
        </section>

        <!-- En directo ahora (quién hay en las webs) y aviso puntual -->
        <AdminLiveNow :stats="liveStats" :connected="live" @sent="refreshAuditSoon(1500)" />

        <!-- Registro de acciones -->
        <section>
            <div class="flex flex-wrap items-center justify-between gap-3 mb-3">
                <h2 class="text-lg font-black">Registro de acciones</h2>
                <div class="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar acciones">
                    <button v-for="k in KINDS" :key="k.id" type="button" :aria-pressed="kind === k.id" class="btn btn-xs rounded-full"
                        :class="kind === k.id ? 'btn-neutral' : 'btn-ghost'" @click="kind = k.id">{{ k.label }}</button>
                </div>
            </div>
            <div v-if="auditLoading" class="flex flex-col gap-2" aria-busy="true"><div v-for="n in 5" :key="n" class="skeleton on-page h-10 w-full"></div></div>
            <p v-else-if="!visibleAudit.length" class="rounded-box bg-base-200 p-8 text-center text-base-content/75">Nada todavía. Las acciones se apuntan desde ahora y se guardan 180 días.</p>
            <ol v-else class="rounded-box bg-base-200 divide-y divide-base-content/10 overflow-hidden text-sm">
                <li v-for="e in visibleAudit" :key="e.id" class="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3 px-4 py-2.5">
                    <time class="text-xs text-base-content/65 tabular-nums sm:w-32 shrink-0" :datetime="String(e.createdAt)" :title="new Date(e.createdAt).toLocaleString('es-ES')">{{ fmtDate(e.createdAt) }}</time>
                    <p class="min-w-0 flex-1">
                        <b>{{ e.actorName ?? "Alguien" }}</b>
                        {{ ACTION_TEXT[e.action] ?? e.action }}
                        <b v-if="e.targetName">{{ e.targetName }}</b>
                        <span v-if="extra(e)" class="text-base-content/70 ml-1">{{ extra(e) }}</span>
                    </p>
                    <span v-if="e.clubId && clubByEaId.get(e.clubId)" class="flex items-center gap-1.5 text-xs text-base-content/70 shrink-0">
                        <ClubCrest :club="clubByEaId.get(e.clubId)!" class="size-4" />{{ clubByEaId.get(e.clubId)!.name }}
                    </span>
                </li>
            </ol>
        </section>

        <!-- Confirmación del recálculo (tarda y deja las stats a medias mientras dura) -->
        <!-- Herramientas: lo que se usa poco (cuándo sale el TOTM y rehacerlo, arreglos de datos), plegado al final -->
        <details class="group rounded-box bg-base-200/60" @toggle="onToolsToggle">
            <summary class="cursor-pointer list-none flex items-center gap-2 px-4 sm:px-5 py-4 font-black select-none">
                <svg class="size-4 transition-transform group-open:rotate-90" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="m9 5 7 7-7 7" /></svg>
                Herramientas
                <span class="font-normal text-sm text-base-content/65">TOTM y arreglos de datos</span>
            </summary>
            <div class="flex flex-col gap-8 px-3 pb-3 sm:px-5 sm:pb-5">
                <AdminTotmSchedule v-if="toolsLoaded" :key="clubFilter" :clubs="shownClubs" @saved="refreshAuditSoon()" />

                <!-- Rehacer un TOTM -->
                <section>
                    <h3 class="font-black mb-1">Rehacer un TOTM del derbi</h3>
                    <p class="text-sm text-base-content/70 mb-3">Vuelve a calcular el once de un mes ya publicado, por ejemplo tras marcar un derbi como nulo. Cambia en las webs de todos los clubes y solo se avisa a quien entre nuevo.</p>
                    <div class="rounded-box bg-base-200 p-3 sm:p-4 flex flex-col gap-2 max-w-2xl">
                        <div v-if="totms === undefined" class="skeleton h-8"></div>
                        <p v-else-if="totms === null" class="text-sm text-error">El worker no contesta.</p>
                        <p v-else-if="!totms.length" class="text-sm text-base-content/70">Aún no se ha publicado ninguno.</p>
                        <template v-else>
                            <div class="flex flex-wrap items-center gap-2">
                                <select v-model="totmPick" class="select select-sm flex-1 min-w-52" aria-label="Mes del TOTM del derbi">
                                    <option v-for="t in totms" :key="t.period" :value="t.period">{{ totmOption(t) }}</option>
                                </select>
                                <button type="button" class="btn btn-sm btn-outline" :disabled="!totmPick || busy.totm || totmJobs.some(isLive)" @click="redoTotm">
                                    <span v-if="busy.totm || totmJobs.some(isLive)" class="loading loading-spinner loading-xs"></span>
                                    Rehacer
                                </button>
                            </div>
                            <label class="label cursor-pointer justify-start gap-2 text-sm">
                                <input v-model="totmAnnounce" type="checkbox" class="checkbox checkbox-sm" />
                                Volver a anunciarlo en Discord
                            </label>
                            <p v-for="t in totmJobs" :key="t.club.id" class="text-xs" :class="jobLine(t).tone" aria-live="polite">{{ t.club.name }}: {{ jobLine(t).text }}</p>
                        </template>
                    </div>
                </section>

                <!-- Mantenimientos -->
                <section>
                    <h3 class="font-black mb-1">Mantenimientos</h3>
                    <p class="text-sm text-base-content/70 mb-3">Arreglos de partidos ya guardados y borrado de lo que ya no se usa. Primero se revisa qué cambiaría (no toca nada) y luego se aplica.</p>
                    <div v-if="tasksLoading && !tasks.length" class="skeleton h-28 rounded-box"></div>
                    <p v-else-if="!tasks.length" class="text-sm text-error">No se han podido cargar ({{ tasksError ?? "ningún worker contesta" }}).</p>
                    <div v-else class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <article v-for="t in tasks" :key="t.name" class="rounded-box bg-base-200 p-4 sm:p-5 flex flex-col gap-3">
                            <div>
                                <h4 class="font-black">{{ t.title }}</h4>
                                <p class="text-sm text-base-content/70 mt-1">{{ t.description }}</p>
                                <p v-if="t.recalculates" class="text-xs text-base-content/65 mt-1">Si arregla algo, recalcula stats, logros y medias del club.</p>
                            </div>
                            <ul class="flex flex-col gap-2 mt-auto">
                                <li v-for="c in shownClubs" :key="c.id" class="flex flex-wrap items-center gap-x-3 gap-y-1">
                                    <span class="flex items-center gap-2 font-bold text-sm flex-1 min-w-0"><ClubCrest :club="c" class="size-5" />{{ c.name }}</span>
                                    <button type="button" class="btn btn-xs btn-outline"
                                        :disabled="!!previewLoading || isLive(trackedFor(c, 'maintenance', t.title))" @click="openPreview(c, t)">
                                        <span v-if="previewLoading === `${c.id}:${t.name}` || isLive(trackedFor(c, 'maintenance', t.title))" class="loading loading-spinner loading-xs"></span>
                                        Revisar
                                    </button>
                                    <p v-if="trackedFor(c, 'maintenance', t.title)" class="basis-full text-xs" :class="jobLine(trackedFor(c, 'maintenance', t.title)!).tone" aria-live="polite">
                                        {{ jobLine(trackedFor(c, 'maintenance', t.title)!).text }}
                                    </p>
                                </li>
                            </ul>
                        </article>
                    </div>
                </section>
            </div>
        </details>

        <dialog ref="recalcDialog" class="modal" closedby="any" aria-labelledby="recalc-title">
            <div class="modal-box text-left">
                <h3 id="recalc-title" class="font-black text-lg">¿Recalcular {{ confirmRecalc?.name }}?</h3>
                <p class="text-sm text-base-content/80 mt-2">
                    El worker borra y rehace desde cero las stats, los logros y las medias con todos los partidos. Tarda un poco y, mientras
                    dura, las webs pueden enseñar números a medias. Los logros no se vuelven a anunciar en Discord.
                </p>
                <div class="modal-action">
                    <form method="dialog"><button class="btn btn-ghost">Cancelar</button></form>
                    <form method="dialog"><button class="btn btn-primary" @click="confirmRecalc && run(confirmRecalc, 'recalculate')">Recalcular</button></form>
                </div>
            </div>
            <form method="dialog" class="modal-backdrop"><button tabindex="-1">Cerrar</button></form>
        </dialog>

        <!-- Vista previa de un mantenimiento: qué partidos cambiarían, y aplicar -->
        <dialog ref="previewDialog" class="modal" closedby="any" aria-labelledby="preview-title">
            <div v-if="preview" class="modal-box max-w-2xl text-left">
                <h3 id="preview-title" class="font-black text-lg flex items-center gap-2"><ClubCrest :club="preview.club" class="size-6" />{{ preview.task.title }}</h3>
                <template v-if="preview.task.deletes">
                    <p class="text-sm text-base-content/80 mt-2">{{ preview.data.affected ? `Se borraría esto de ${preview.club.name}:` : `No queda nada que borrar en ${preview.club.name}.` }}</p>
                    <ul v-if="preview.data.items?.length" class="mt-3 rounded-box bg-base-200 p-4 flex flex-col gap-1 font-bold"><li v-for="x in preview.data.items" :key="x">{{ x }}</li></ul>
                    <p v-if="preview.data.affected" class="text-sm text-error mt-3">No se puede deshacer y no hay copia.</p>
                </template>
                <p v-else class="text-sm text-base-content/80 mt-2">
                    Revisados <b>{{ preview.data.scanned }}</b> partidos de {{ preview.club.name }}:
                    <template v-if="preview.data.affected"><b>{{ preview.data.affected }}</b> {{ preview.data.affected === 1 ? "cambiaría" : "cambiarían" }}.</template>
                    <template v-else>todo está bien, nada que arreglar.</template>
                </p>
                <div v-if="preview.data.changes.length" class="overflow-x-auto mt-3 max-h-80 overflow-y-auto rounded-box bg-base-200">
                    <table class="table table-sm">
                        <thead><tr><th>Partido</th><th>Ahora</th><th>Quedaría</th></tr></thead>
                        <tbody>
                            <tr v-for="ch in preview.data.changes" :key="ch.matchId">
                                <td class="whitespace-nowrap"><span class="font-bold">{{ ch.rival }}</span><span class="block text-xs text-base-content/65">{{ fmtDay(ch.timestamp) }} · #{{ ch.matchId }}</span></td>
                                <td class="tabular-nums text-base-content/70">{{ ch.before }}</td>
                                <td class="tabular-nums font-bold">{{ ch.after }}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
                <p v-if="!preview.task.deletes && preview.data.affected > preview.data.changes.length" class="text-xs text-base-content/65 mt-2">Y {{ preview.data.affected - preview.data.changes.length }} más.</p>
                <p v-if="preview.data.affected && preview.task.recalculates" class="text-sm text-warning mt-3">Después recalcula stats, logros y medias: tarda un poco y, mientras dura, las webs pueden enseñar números a medias.</p>
                <div class="modal-action">
                    <form method="dialog"><button class="btn btn-ghost">{{ preview.data.affected ? "Cancelar" : "Cerrar" }}</button></form>
                    <button v-if="preview.data.affected" type="button" class="btn" :class="preview.task.deletes ? 'btn-error' : 'btn-primary'" :disabled="applying" @click="applyPreview">
                        <span v-if="applying" class="loading loading-spinner loading-xs"></span>
                        <template v-if="preview.task.deletes">Borrar</template>
                        <template v-else>Aplicar a {{ preview.data.affected }} {{ preview.data.affected === 1 ? "partido" : "partidos" }}</template>
                    </button>
                </div>
            </div>
            <form method="dialog" class="modal-backdrop"><button tabindex="-1">Cerrar</button></form>
        </dialog>
    </div>
</template>
