<script setup lang="ts">
/**
 * Bot y avisos: los ajustes de cada club, que se aplican sin reiniciar nada (el api los guarda y
 * avisa al bot y al worker):
 * - el bot de Discord: interruptor general, menciones y cada tipo de aviso (partidos, momentos,
 *   TOTW mejor y peor, logros) con sus opciones y sus canales, elegidos de los del bot en directo,
 *   con mensaje de prueba;
 * - el worker: pausar la sincronización con EA y el TOTW del domingo;
 * - un aviso arriba en la web del club.
 * Se edita un borrador y se guarda todo junto (barra abajo cuando hay cambios).
 */
import { computed, onMounted, ref, watch } from "vue"
import { ACHIEVEMENT_RARITIES, MAX_CHANNELS_PER_TARGET, MAX_NOTICE_LENGTH, normalizeSettings, type IAdminBotHealth, type IClubSettings } from "@trueno-proclub-services/shared"
import { ApiError, clubApi } from "@/lib/api"
import { CLUBS, type ClubLink } from "@/config/site"
import { relativeTime } from "@/lib/format"
import { toast } from "@/lib/toast"
import ClubCrest from "./ClubCrest.vue"
import ChannelPicker from "./ChannelPicker.vue"

// ── Club elegido (?club=) ──
const initialClub = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("club") : null
const club = ref<ClubLink>(CLUBS.find((c) => c.id === initialClub) ?? CLUBS[0])
function pickClub(c: ClubLink) {
    if (dirty.value && !confirm("Hay cambios sin guardar en este club. ¿Cambiar de club y perderlos?")) return
    club.value = c
    const url = new URL(window.location.href)
    url.searchParams.set("club", c.id)
    history.replaceState(history.state, "", url)
}

// ── Ajustes (lo guardado y el borrador) y el bot ──
const saved = ref<IClubSettings | null>(null)
const draft = ref<IClubSettings | null>(null)
const loadError = ref<string | null>(null)
const loading = ref(true)
const bot = ref<IAdminBotHealth | null>(null)
const botLoading = ref(true)

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v))
const strip = (s: IClubSettings | null) => (s ? JSON.stringify({ ...s, updatedAt: null, updatedBy: null }) : "")
const dirty = computed(() => !!draft.value && strip(draft.value) !== strip(saved.value))

async function load() {
    loading.value = true
    loadError.value = null
    try {
        // Normalizado: un api anterior no trae lo que se ha añadido después (p. ej. el directo de la web)
        const s = normalizeSettings(await clubApi(club.value).admin.settings())
        saved.value = s
        draft.value = clone(s)
    } catch (e) {
        saved.value = draft.value = null
        loadError.value = e instanceof ApiError ? e.code : "ERROR"
    } finally {
        loading.value = false
    }
}
async function loadBot() {
    botLoading.value = true
    try {
        bot.value = await clubApi(club.value).admin.bot()
    } catch {
        bot.value = null
    } finally {
        botLoading.value = false
    }
}
watch(club, () => { void load(); void loadBot() })
onMounted(() => { void load(); void loadBot() })

const channels = computed(() => (bot.value?.alive ? bot.value.channels : null))
const BOT_DOWN: Record<string, string> = {
    disabled: "El api no tiene RabbitMQ: no se le puede preguntar.",
    unavailable: "No está escuchando: parado, sin conexión con RabbitMQ o de una versión anterior.",
    timeout: "No contesta.",
    error: "Error al preguntarle.",
}

// ── Guardar ──
const saving = ref(false)
async function save() {
    if (!draft.value) return
    saving.value = true
    try {
        const r = await clubApi(club.value).admin.saveSettings(draft.value)
        saved.value = normalizeSettings(r.settings)
        draft.value = clone(saved.value)
        toast(r.notified ? `${club.value.name}: guardado` : `${club.value.name}: guardado, pero RabbitMQ no ha contestado (el bot lo cogerá al reiniciar)`, r.notified ? "success" : "error")
    } catch (e) {
        toast(`No se ha podido guardar (${e instanceof ApiError ? e.code : "ERROR"})`, "error")
    } finally {
        saving.value = false
    }
}
const discard = () => { if (saved.value) draft.value = clone(saved.value) }
// Aviso al salir de la página con cambios sin guardar
if (typeof window !== "undefined") window.addEventListener("beforeunload", (e) => { if (dirty.value) e.preventDefault() })

// ── Mensaje de prueba ──
const testing = ref<string | null>(null)
async function test(channelId: string) {
    testing.value = channelId
    try {
        const r = await clubApi(club.value).admin.testBotChannel(channelId)
        toast(`Mensaje de prueba enviado a #${r.channelName}`, "success")
    } catch (e) {
        toast(e instanceof ApiError ? (e.message !== e.code ? e.message : e.code === "BOT_UNAVAILABLE" ? "El bot no está escuchando" : e.code) : "No se ha podido", "error")
    } finally {
        testing.value = null
    }
}

// ── Textos ──
type TargetKey = "matches" | "moments" | "totwBest" | "totwWorst" | "achievements"
const TARGETS: { key: TargetKey; title: string; text: string; emptyHint?: string }[] = [
    { key: "matches", title: "Partidos", text: "Cada partido nuevo: marcador, goles, asistencias, MVP y la imagen del resumen." },
    { key: "moments", title: "Momentos del partido", text: "Debuts, partido 10, 50, 100…, primer gol con el club, hat-tricks y rachas (victorias, derrotas, invictos)." },
    { key: "totwBest", title: "TOTW · los mejores", text: "El mejor XI de la semana, el domingo.", emptyHint: "Sin canales: usa los del config.js del bot." },
    { key: "totwWorst", title: "TOTW · los peores", text: "Los más cojos de la semana, el domingo.", emptyHint: "Sin canales: usa los del config.js del bot." },
    { key: "achievements", title: "Logros", text: "Los que consiguen los jugadores. Los ocultos no se destripan." },
]
const SCOPES = [
    { value: "all", label: "Todos" },
    { value: "official", label: "Solo oficiales" },
    { value: "derby", label: "Solo derbis" },
] as const
const RARITY_LABEL: Record<string, string> = { common: "Común", rare: "Raro", epic: "Épico", legendary: "Legendario" }
const RARITIES = ACHIEVEMENT_RARITIES
</script>

<template>
    <div class="flex flex-col gap-6 pb-24">
        <!-- Club -->
        <div v-if="CLUBS.length > 1" class="flex flex-wrap gap-2" role="group" aria-label="Club">
            <button v-for="c in CLUBS" :key="c.id" type="button" :aria-pressed="club.id === c.id"
                class="btn btn-sm gap-2" :class="club.id === c.id ? 'btn-primary' : 'btn-ghost'" @click="pickClub(c)">
                <ClubCrest :club="c" :on-brand="club.id === c.id" class="size-5" />{{ c.name }}
            </button>
        </div>

        <!-- El bot en directo -->
        <div class="flex items-start gap-3 rounded-box px-4 py-3 text-sm" :class="botLoading ? 'bg-base-200' : bot?.alive ? 'bg-success/10' : 'bg-error/10'" aria-live="polite">
            <span v-if="botLoading" class="loading loading-spinner loading-sm mt-0.5"></span>
            <span v-else class="mt-1.5 size-2.5 shrink-0 rounded-full" :class="bot?.alive ? 'bg-success' : 'bg-error'" aria-hidden="true"></span>
            <div class="flex-1 min-w-0">
                <template v-if="botLoading">Preguntando al bot…</template>
                <template v-else-if="bot?.alive">
                    <p class="font-bold">Bot conectado como {{ bot.tag }} <span class="font-normal text-base-content/70">· {{ bot.latencyMs }} ms</span></p>
                    <p class="text-xs text-base-content/70">En {{ bot.guilds.map((g) => g.name).join(", ") || "ningún servidor" }} · {{ bot.channels.length }} canales de texto</p>
                </template>
                <template v-else>
                    <p class="font-bold text-error">El bot no responde</p>
                    <p class="text-xs text-base-content/70">{{ bot && !bot.alive ? BOT_DOWN[bot.reason] : "El api no contesta." }} Se pueden cambiar los ajustes igual (los canales, pegando su ID).</p>
                </template>
            </div>
            <button type="button" class="btn btn-ghost btn-xs" :disabled="botLoading" @click="loadBot">Actualizar</button>
        </div>

        <div v-if="loading" class="flex flex-col gap-4"><div v-for="i in 3" :key="i" class="skeleton h-32 rounded-box"></div></div>
        <div v-else-if="loadError || !draft" role="alert" class="alert alert-error">No se han podido cargar los ajustes de {{ club.name }} ({{ loadError }}).</div>

        <template v-else>
            <!-- ═══ Bot de Discord ═══ -->
            <section class="flex flex-col gap-4" aria-labelledby="bot-title">
                <div class="flex flex-wrap items-center justify-between gap-3">
                    <h2 id="bot-title" class="text-lg font-black">Bot de Discord</h2>
                    <div class="flex flex-wrap items-center gap-x-5 gap-y-2">
                        <label class="label cursor-pointer gap-2 text-sm">
                            <input v-model="draft.bot.mentions" type="checkbox" class="toggle toggle-sm" :disabled="!draft.bot.enabled" />
                            Mencionar a los jugadores
                        </label>
                        <label class="label cursor-pointer gap-2 font-bold" :class="draft.bot.enabled ? 'text-base-content' : 'text-error'">
                            <input v-model="draft.bot.enabled" type="checkbox" class="toggle toggle-success" />
                            {{ draft.bot.enabled ? "Bot activo" : "Bot silenciado" }}
                        </label>
                    </div>
                </div>
                <p v-if="!draft.bot.enabled" class="text-sm text-warning -mt-2">Silenciado: no publica nada, aunque los avisos de abajo estén encendidos.</p>

                <div class="grid grid-cols-1 xl:grid-cols-2 gap-4" :class="!draft.bot.enabled && 'opacity-60'">
                    <article v-for="t in TARGETS" :key="t.key" class="rounded-box bg-base-200 p-5 flex flex-col gap-3">
                        <header class="flex items-start gap-3">
                            <div class="flex-1 min-w-0">
                                <h3 class="font-black">{{ t.title }}</h3>
                                <p class="text-sm text-base-content/70">{{ t.text }}</p>
                            </div>
                            <input v-model="draft.bot[t.key].enabled" type="checkbox" class="toggle toggle-primary mt-1" :aria-label="`Anunciar: ${t.title}`" />
                        </header>

                        <!-- Opciones de cada tipo -->
                        <div v-if="t.key === 'matches'" class="flex flex-wrap items-center gap-2 text-sm" :class="!draft.bot.matches.enabled && 'opacity-60'">
                            <span class="text-xs uppercase font-black tracking-wider text-base-content/60">Qué partidos</span>
                            <div class="join">
                                <button v-for="s in SCOPES" :key="s.value" type="button" class="btn btn-xs join-item" :class="draft.bot.matches.scope === s.value ? 'btn-primary' : 'btn-ghost bg-base-100'"
                                    :aria-pressed="draft.bot.matches.scope === s.value" @click="draft.bot.matches.scope = s.value">{{ s.label }}</button>
                            </div>
                        </div>
                        <div v-else-if="t.key === 'achievements'" class="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm" :class="!draft.bot.achievements.enabled && 'opacity-60'">
                            <label class="flex items-center gap-2">
                                <span class="text-xs uppercase font-black tracking-wider text-base-content/60">Desde</span>
                                <select v-model="draft.bot.achievements.minRarity" class="select select-xs">
                                    <option v-for="r in RARITIES" :key="r" :value="r">{{ RARITY_LABEL[r] }}{{ r === "legendary" ? "" : " o más" }}</option>
                                </select>
                            </label>
                            <label class="label cursor-pointer gap-1.5"><input v-model="draft.bot.achievements.unique" type="checkbox" class="checkbox checkbox-xs" />De una vez</label>
                            <label class="label cursor-pointer gap-1.5"><input v-model="draft.bot.achievements.milestones" type="checkbox" class="checkbox checkbox-xs" />Hitos (cada 25 goles…)</label>
                        </div>

                        <div>
                            <p class="text-xs uppercase font-black tracking-wider text-base-content/60 mb-1.5">Canales</p>
                            <ChannelPicker v-model="draft.bot[t.key].channels" :available="channels" :max="MAX_CHANNELS_PER_TARGET"
                                :empty-hint="t.emptyHint" :testing="testing" @test="test" />
                        </div>
                    </article>
                </div>
            </section>

            <!-- ═══ Worker ═══ -->
            <section class="flex flex-col gap-3" aria-labelledby="worker-title">
                <h2 id="worker-title" class="text-lg font-black">Worker</h2>
                <div class="grid grid-cols-1 xl:grid-cols-2 gap-4">
                    <label class="rounded-box bg-base-200 p-5 flex items-start gap-3 cursor-pointer">
                        <div class="flex-1">
                            <p class="font-black">Pausar la sincronización con EA</p>
                            <p class="text-sm text-base-content/70">Para cuando EA está caído o en el parón de temporada. «Sincronizar ahora» (pestaña Sistema) sigue funcionando.</p>
                            <p v-if="draft.worker.syncPaused" class="text-sm text-warning mt-1">En pausa: no entran partidos solos.</p>
                        </div>
                        <input v-model="draft.worker.syncPaused" type="checkbox" class="toggle toggle-warning mt-1" />
                    </label>
                    <label class="rounded-box bg-base-200 p-5 flex items-start gap-3 cursor-pointer">
                        <div class="flex-1">
                            <p class="font-black">TOTW automático</p>
                            <p class="text-sm text-base-content/70">El cálculo del equipo de la semana el domingo. Apagado, se puede hacer a mano desde Sistema › Herramientas.</p>
                        </div>
                        <input v-model="draft.worker.totwAuto" type="checkbox" class="toggle toggle-primary mt-1" />
                    </label>
                </div>
            </section>

            <!-- ═══ Aviso en la web ═══ -->
            <section class="flex flex-col gap-3" aria-labelledby="web-title">
                <h2 id="web-title" class="text-lg font-black">Aviso en la web</h2>
                <div class="rounded-box bg-base-200 p-5 flex flex-col gap-3">
                    <label class="label cursor-pointer justify-between gap-3">
                        <span><span class="font-black block text-base-content">Enseñar un aviso en la web de {{ club.name }}</span>
                            <span class="text-sm text-base-content/70 block">Sale en una barra fija abajo, en todas las páginas, mientras esté puesto.</span>
                            <span class="text-sm text-base-content/70">Por ejemplo, «EA no da datos desde el martes: los partidos llegarán con retraso».</span></span>
                        <input v-model="draft.web.notice.enabled" type="checkbox" class="toggle toggle-primary" />
                    </label>
                    <textarea v-model="draft.web.notice.text" class="textarea w-full" rows="2" :maxlength="MAX_NOTICE_LENGTH" placeholder="Texto del aviso" aria-label="Texto del aviso"></textarea>
                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <div class="join">
                            <button type="button" class="btn btn-xs join-item" :class="draft.web.notice.tone === 'info' ? 'btn-info' : 'btn-ghost bg-base-100'" @click="draft.web.notice.tone = 'info'">Información</button>
                            <button type="button" class="btn btn-xs join-item" :class="draft.web.notice.tone === 'warning' ? 'btn-warning' : 'btn-ghost bg-base-100'" @click="draft.web.notice.tone = 'warning'">Aviso</button>
                        </div>
                        <span class="text-xs text-base-content/60 tabular-nums">{{ draft.web.notice.text.length }}/{{ MAX_NOTICE_LENGTH }}</span>
                    </div>
                    <!-- Vista previa -->
                    <div v-if="draft.web.notice.text" role="note" class="alert text-sm" :class="draft.web.notice.tone === 'warning' ? 'alert-warning' : 'alert-info'">
                        <span>{{ draft.web.notice.text }}</span>
                    </div>
                    <p v-if="draft.web.notice.enabled && !draft.web.notice.text.trim()" class="text-xs text-warning">Sin texto no sale nada.</p>
                </div>
            </section>

            <!-- ═══ Directo en la web (notifier) ═══ -->
            <section class="flex flex-col gap-3" aria-labelledby="live-title">
                <h2 id="live-title" class="text-lg font-black">Directo en la web</h2>
                <div class="grid grid-cols-1 xl:grid-cols-3 gap-4">
                    <label class="rounded-box bg-base-200 p-5 flex items-start gap-3 cursor-pointer">
                        <div class="flex-1">
                            <p class="font-black">Directo</p>
                            <p class="text-sm text-base-content/70">Todo lo que va al momento en la web de {{ club.name }}: que la página se ponga al día con cada partido, los avisos, la campana y «N viendo».</p>
                            <p v-if="!draft.web.live.enabled" class="text-sm text-warning mt-1">Apagado: a quien esté en la web se le corta al momento. Al encenderlo, cuenta desde que recarguen.</p>
                        </div>
                        <input v-model="draft.web.live.enabled" type="checkbox" class="toggle toggle-success mt-1" />
                    </label>
                    <label class="rounded-box bg-base-200 p-5 flex items-start gap-3 cursor-pointer" :class="{ 'opacity-60': !draft.web.live.enabled }">
                        <div class="flex-1">
                            <p class="font-black">«N viendo ahora»</p>
                            <p class="text-sm text-base-content/70">En la ficha de un partido, de un jugador y en el TOTW, cuando hay alguien más mirando. Apagado, «En directo ahora» (Sistema) sigue sabiendo qué se mira.</p>
                        </div>
                        <input v-model="draft.web.live.viewers" type="checkbox" class="toggle toggle-primary mt-1" :disabled="!draft.web.live.enabled" />
                    </label>
                    <label class="rounded-box bg-base-200 p-5 flex items-start gap-3 cursor-pointer" :class="{ 'opacity-60': !draft.web.live.enabled }">
                        <div class="flex-1">
                            <p class="font-black">Aviso de partido nuevo</p>
                            <p class="text-sm text-base-content/70">La tarjeta «¡Victoria! 3–1 contra…» abajo a la derecha. Apagado, la página se pone al día igual, sin avisar.</p>
                        </div>
                        <input v-model="draft.web.live.matchToasts" type="checkbox" class="toggle toggle-primary mt-1" :disabled="!draft.web.live.enabled" />
                    </label>
                </div>
            </section>

            <p v-if="saved?.updatedAt" class="text-xs text-base-content/60">Últimos cambios {{ relativeTime(saved.updatedAt) }}.</p>
        </template>

        <!-- Barra de guardar (con cambios) -->
        <Transition enter-from-class="translate-y-full opacity-0" leave-to-class="translate-y-full opacity-0" enter-active-class="transition duration-200" leave-active-class="transition duration-150">
            <div v-if="dirty" class="fixed inset-x-0 bottom-0 z-40 p-3 sm:p-4 pointer-events-none">
                <div class="pointer-events-auto mx-auto max-w-3xl flex flex-wrap items-center justify-between gap-3 rounded-box bg-neutral text-neutral-content px-4 py-3 shadow-xl">
                    <span class="text-sm font-bold flex items-center gap-2"><ClubCrest :club="club" class="size-5" />Cambios sin guardar en {{ club.name }}</span>
                    <div class="flex gap-2">
                        <button type="button" class="btn btn-sm btn-ghost" :disabled="saving" @click="discard">Descartar</button>
                        <button type="button" class="btn btn-sm btn-primary" :disabled="saving" @click="save">
                            <span v-if="saving" class="loading loading-spinner loading-xs"></span>Guardar
                        </button>
                    </div>
                </div>
            </div>
        </Transition>
    </div>
</template>
