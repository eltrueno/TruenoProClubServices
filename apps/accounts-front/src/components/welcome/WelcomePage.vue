<script setup lang="ts">
/**
 * /bienvenida: los primeros pasos de una cuenta. 1) quién eres en el campo, 2) tu carta y pedir la vinculación,
 * 3) que te avisemos. Y ya aprobada (el aviso lleva aquí), lo que has desbloqueado para personalizarla.
 *
 * - Sale sola una vez, tras crear la cuenta (`welcomePending`, ver LoginPage); después, por los botones de vincular.
 * - `?jugador=<EA ID>`: viene de la ficha de alguien, ya elegido. `?redirect=`: a dónde se sigue al acabar.
 * - Dónde se está lo dice el vínculo, no la URL: con una solicitud pendiente se entra directamente al paso 3.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue"
import { lookOf, type IMyPlayerStyle } from "@trueno-proclub-services/shared"
import { useAccount } from "@/composables/useAccount"
import { usePlayerLink, type RosterPlayer } from "@/composables/usePlayerLink"
import { useRanking } from "@/composables/useRanking"
import { CLUBS } from "@/config/site"
import { clubApi } from "@/lib/api"
import { markWelcomeSeen } from "@/lib/auth"
import { readDiscordReturn } from "@/lib/discord"
import { readQuery, redirectHost, safeRedirect } from "@/lib/redirect"
import { totalsOf, unlockedCounts, welcomePath, type PlayerTotals } from "@/lib/welcome"
import WelcomePick from "./WelcomePick.vue"
import WelcomePlayer from "./WelcomePlayer.vue"
import WelcomeSent from "./WelcomeSent.vue"

const { user, isPending, isLoggedIn, authUnavailable } = useAccount()
const { state, mine, linked, request, busy, errorText, load, roster, requestLink, cancelRequest } = usePlayerLink()
const { players: ranked, load: loadRanking } = useRanking()

const back = safeRedirect(readQuery("redirect"))
const backHost = redirectHost(back)
const wanted = readQuery("jugador")
const discordMessage = ref(readDiscordReturn())

const players = shallowRef<RosterPlayer[] | null>(null)
const rosterError = ref(false)
const picked = shallowRef<RosterPlayer | null>(null)
const notice = ref("")

const step = computed(() => (linked.value ? "done" : request.value ? "sent" : picked.value ? "confirm" : "pick"))
const number = computed(() => ({ pick: 1, confirm: 2, sent: 3, done: 0 })[step.value])
const ready = computed(() => isLoggedIn.value && state.value === "ready" && (step.value !== "pick" || !wanted || !!players.value || rosterError.value))

async function loadRoster() {
    rosterError.value = false
    try {
        players.value = await roster()
    } catch {
        rosterError.value = true
    }
}

async function start() {
    void loadRanking()
    await load()
    if (state.value !== "ready" || linked.value || request.value) return
    await loadRoster()
    const from = wanted ? players.value?.find((p) => p.member.playerId === wanted) : null
    if (from?.member.userId) notice.value = `${from.member.playerName} ya tiene una cuenta vinculada. Si eres tú, habla con un admin.`
    else if (from) picked.value = from
}

let started = false
watch([isPending, isLoggedIn], ([pending, logged]) => {
    if (logged && !started) {
        started = true
        // Con verla una vez basta: si la deja a medias, en su cuenta sigue el botón
        if (user.value?.welcomePending) void markWelcomeSeen()
        void start()
    } else if (!logged && !pending && !authUnavailable.value) {
        window.location.replace(`/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`)
    }
}, { immediate: true })

// Al volver a la pestaña con la solicitud pendiente: puede que ya esté aprobada
const recheck = () => { if (document.visibilityState === "visible" && started && request.value && !busy.value) void load() }
onMounted(() => document.addEventListener("visibilitychange", recheck))
onBeforeUnmount(() => document.removeEventListener("visibilitychange", recheck))

// ── Su carta y sus números ──
const shown = computed(() => linked.value ?? picked.value?.member ?? null)
const row = computed(() => ranked.value.find((p) => p.playerId === shown.value?.playerId))
const points = computed(() => row.value?.total ?? 0)
const look = computed(() => (row.value ? lookOf(row.value.total, row.value.style) : lookOf(0, null)))
const totals = ref<PlayerTotals | null>(null)
watch(shown, async (member) => {
    totals.value = null
    if (!member) return
    const clubs = linked.value ? mine.value.map((m) => m.club) : picked.value?.clubs ?? []
    const profiles = await Promise.allSettled(clubs.map((c) => clubApi(c).profile(member.playerId)))
    if (shown.value?.playerId !== member.playerId) return
    const ok = profiles.flatMap((p) => (p.status === "fulfilled" ? [p.value] : []))
    if (ok.length) totals.value = totalsOf(ok)
})
const numbers = computed(() => totals.value && [
    { value: totals.value.games, label: totals.value.games === 1 ? "partido" : "partidos" },
    { value: totals.value.goals, label: totals.value.goals === 1 ? "gol" : "goles" },
    { value: totals.value.assists, label: totals.value.assists === 1 ? "asistencia" : "asistencias" },
    { value: totals.value.achievements, label: totals.value.achievements === 1 ? "logro" : "logros" },
])

// ── Ya vinculado: qué tiene para elegir ──
const styles = shallowRef<IMyPlayerStyle[]>([])
watch(linked, async (member) => {
    if (!member) return
    const all = await Promise.allSettled(CLUBS.map((c) => clubApi(c).myStyle()))
    styles.value = all.flatMap((r) => (r.status === "fulfilled" && r.value ? [r.value] : []))
}, { immediate: true })
/** Lo que se va a ver de su cuenta en la ficha al vincularla */
const publicNow = computed(() => {
    const name = user.value?.showPublicName !== false, image = user.value?.showPublicImage !== false
    if (!name && !image) return "Tu nombre y tu foto de Twitch no se verán en tu ficha: los tienes ocultos."
    const what = name && image ? "tu nombre y tu foto" : name ? "tu nombre" : "tu foto"
    return `En tu ficha pública se ${name && image ? "verán" : "verá"} ${what} de Twitch. Puedes ocultarlo cuando quieras.`
})
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const unlocked = computed(() => {
    if (!styles.value.length) return ""
    const c = unlockedCounts(styles.value)
    const parts = [c.frames && plural(c.frames, "marco", "marcos"), c.backgrounds && plural(c.backgrounds, "fondo", "fondos"), c.titles && plural(c.titles, "título", "títulos")].filter(Boolean) as string[]
    return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} y ${parts.at(-1)}` : parts[0] ?? ""
})

const TITLES = computed(() => ({
    pick: { title: `Hola, ${user.value?.name ?? ""}. ¿Quién eres en el campo?`, text: "Vincula tu cuenta con tu jugador y todo lo tuyo queda a tu nombre en las webs de los clubes." },
    confirm: { title: `¿Eres ${picked.value?.member.playerName ?? ""}?`, text: "Al vincularlo podrás ponerle marco, fondo y título, votar al jugador del mes y recibir tus avisos." },
    sent: { title: "Solicitud enviada", text: `Un admin tiene que comprobar que eres ${request.value?.playerName ?? "tú"}. Mientras tanto:` },
    done: { title: `Ya eres ${linked.value?.playerName ?? ""}`, text: unlocked.value ? `Ya tienes ${unlocked.value} para tu carta.` : "Tus logros y estadísticas cuentan en tu cuenta." },
})[step.value])

// Al cambiar de paso, arriba y con el foco en el título (para el teclado y los lectores de pantalla)
const heading = ref<HTMLElement | null>(null)
watch(step, () => void nextTick(() => { window.scrollTo({ top: 0 }); heading.value?.focus({ preventScroll: true }) }))

async function change() {
    if (!(await cancelRequest())) return
    picked.value = null
    if (!players.value) await loadRoster()
}
const pick = (p: RosterPlayer) => { notice.value = ""; errorText.value = ""; picked.value = p }
const unpick = () => { errorText.value = ""; picked.value = null }
/** A dónde vuelve Discord: aquí mismo, sin perder a dónde se iba */
const here = welcomePath({ redirect: back })
</script>

<template>
    <div class="mx-auto w-full max-w-lg">
        <div v-if="(authUnavailable && !isLoggedIn && !isPending) || state === 'error'" role="alert" class="alert alert-error alert-soft">
            No responde el servicio ahora mismo. Inténtalo en un rato.
            <a :href="back" class="btn btn-sm">Seguir</a>
        </div>

        <div v-else-if="!ready" class="space-y-4" aria-busy="true">
            <div class="skeleton h-1.5 rounded-full"></div>
            <div class="skeleton h-9 w-4/5"></div>
            <div class="skeleton h-5 w-full"></div>
            <div v-for="i in 4" :key="i" class="skeleton h-16 rounded-box"></div>
        </div>

        <div v-else :key="step" class="step">
            <template v-if="number">
                <p class="sr-only">Paso {{ number }} de 3</p>
                <div class="mb-6 flex gap-1.5" aria-hidden="true">
                    <span v-for="i in 3" :key="i" class="h-1.5 flex-1 rounded-full" :class="i <= number ? 'bg-primary' : 'bg-base-content/15'"></span>
                </div>
            </template>

            <h1 ref="heading" tabindex="-1" class="text-2xl sm:text-3xl font-black tracking-tight text-balance break-words outline-none">{{ TITLES.title }}</h1>
            <p class="mt-2 text-base-content/75">{{ TITLES.text }}</p>
            <p v-if="notice" role="status" class="alert alert-warning alert-soft mt-4 text-sm">{{ notice }}</p>

            <div class="mt-5">
                <WelcomePick v-if="step === 'pick'" :players="players" :error="rosterError" :names="[user?.name, user?.discordName]" @pick="pick" @retry="loadRoster" />

                <WelcomeSent v-else-if="step === 'sent' && request" :request="request" :busy="busy" :discord-message="discordMessage" :back="here" @change="change" />

                <template v-else-if="shown">
                    <WelcomePlayer :name="shown.playerName" :src="shown.imageUrl" :look="look" :points="points" :position="totals?.position" />
                    <dl class="mt-5 grid grid-cols-4 gap-2 text-center" :aria-busy="!numbers">
                        <div v-for="(n, i) in numbers ?? 4" :key="i" class="flex flex-col-reverse">
                            <template v-if="typeof n === 'object'">
                                <dt class="text-xs text-base-content/75">{{ n.label }}</dt>
                                <dd class="text-2xl font-black tabular-nums">{{ n.value }}</dd>
                            </template>
                            <span v-else class="skeleton mx-auto h-12 w-14"></span>
                        </div>
                    </dl>
                </template>
            </div>

            <p v-if="errorText" role="alert" class="alert alert-error alert-soft mt-4 text-sm">{{ errorText }}</p>

            <div class="mt-6 flex flex-col gap-2">
                <a v-if="step === 'pick'" :href="back" class="btn btn-ghost">No juego, solo vengo a mirar</a>
                <template v-else-if="step === 'confirm'">
                    <!-- Antes de confirmar: hasta aquí su cuenta no se veía en ningún sitio (RGPD, art. 25.2) -->
                    <p class="mb-2 rounded-box bg-base-200 p-3 text-sm text-base-content/80">
                        {{ publicNow }} <a href="/#privacidad" class="link font-semibold">Cambiarlo</a>
                    </p>
                    <button type="button" class="btn btn-primary btn-lg font-bold" :disabled="busy" @click="picked && requestLink(picked)">
                        <span v-if="busy" class="loading loading-spinner loading-sm"></span>Sí, pedir vinculación
                    </button>
                    <button type="button" class="btn btn-ghost" :disabled="busy" @click="unpick">No, buscar otro</button>
                </template>
                <a v-else-if="step === 'sent'" :href="back" class="btn btn-primary btn-lg font-bold">{{ backHost ? `Volver a ${backHost}` : back === "/" ? "Ir a mi cuenta" : "Terminar" }}</a>
                <template v-else>
                    <a href="/perfil" class="btn btn-primary btn-lg font-bold">Personalizar mi carta</a>
                    <a v-if="mine[0]" :href="`${mine[0].club.webUrl}/jugador?id=${encodeURIComponent(mine[0].member.playerId)}`" class="btn btn-ghost">Ver mi ficha</a>
                </template>
            </div>
        </div>
    </div>
</template>

<style scoped>
@media (prefers-reduced-motion: no-preference) {
    :root[data-fx="full"] .step { animation: step-in 0.25s ease-out; }
}
@keyframes step-in { from { opacity: 0; transform: translateY(0.5rem); } }
</style>
