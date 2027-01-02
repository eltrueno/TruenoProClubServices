<script setup lang="ts">
/**
 * /perfil: el fondo, el marco y el título del jugador vinculado, comunes a todos los clubes. Una pestaña para cada cosa
 * (también en la URL: #fondo, #marco, #titulo) y una vista previa siempre delante, que cambia al elegir.
 *
 * Cada api solo ve los logros de su club: se junta lo de todos y, al guardar, cada cosa va al club en el que se
 * consiguió, que es quien puede comprobarla.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from "vue"
import {
    FIRST_STEPS_ACHIEVEMENT, NO_STYLE, backgroundOf, clubShortName, levelFor, lookOf, rewardsLabel, specialFrameOf, titleOf,
    type IMyPlayerStyle, type IPlayerStyle
} from "@trueno-proclub-services/shared"
import { useAccount } from "@/composables/useAccount"
import { CLUBS, type ClubLink } from "@/config/site"
import { ApiError, clubApi } from "@/lib/api"
import { styleShelves, type StyleField } from "@/lib/profileStyle"
import { toast } from "@/lib/toast"
import StylePreview from "./profile/StylePreview.vue"
import StyleShelf from "./profile/StyleShelf.vue"
import Toaster from "./ui/Toaster.vue"

const { isPending, isLoggedIn, authUnavailable } = useAccount()

const answers = shallowRef<{ club: ClubLink; mine: IMyPlayerStyle }[]>([])
const state = ref<"loading" | "ready" | "unlinked" | "error">("loading")
const saved = ref<IPlayerStyle>({ ...NO_STYLE })
const draft = reactive<IPlayerStyle>({ ...NO_STYLE })
const saving = ref(false)

watch([isPending, isLoggedIn], ([pending, logged]) => {
    if (logged) { if (!answers.value.length) void load(); return }
    if (pending || authUnavailable.value) return
    window.location.replace(`/login?redirect=${encodeURIComponent(window.location.href)}`)
}, { immediate: true })

async function load() {
    state.value = "loading"
    const results = await Promise.allSettled(CLUBS.map((c) => clubApi(c).myStyle()))
    answers.value = results.flatMap((r, i) => (r.status === "fulfilled" && r.value ? [{ club: CLUBS[i]!, mine: r.value }] : []))
    if (!answers.value.length) {
        state.value = results.some((r) => r.status === "fulfilled") ? "unlinked" : "error"
        return
    }
    saved.value = { ...answers.value[0]!.mine.style }
    Object.assign(draft, saved.value)
    state.value = "ready"
}

const player = computed(() => {
    const mine = answers.value.map((a) => a.mine)
    const inClub = answers.value.find((a) => a.mine.playerName) ?? answers.value[0]
    return {
        id: inClub?.mine.playerId ?? "",
        name: inClub?.mine.playerName ?? "Tu jugador",
        image: mine.find((m) => m.imageUrl)?.imageUrl ?? null,
        points: Math.max(0, ...mine.map((m) => m.points)),
        href: inClub ? `${inClub.club.webUrl}/jugador?id=${encodeURIComponent(inClub.mine.playerId)}` : "",
    }
})
const points = computed(() => player.value.points)
const unlocked = computed(() => new Set(answers.value.flatMap((a) => a.mine.unlocked)))
const missing = computed(() => (state.value === "ready" ? CLUBS.filter((c) => !answers.value.some((a) => a.club.id === c.id)) : []))
/** Meses de sub; 0 si ahora no lo es */
const months = computed(() => Math.max(0, ...answers.value.map((a) => a.mine.subMonths ?? 0)))
/** Los títulos en juego que lleva ahora y los meses que ha ganado (también de jugador del mes), de todos los clubes (cualquier api los da todos) */
const held = computed(() => answers.value.find((a) => a.mine.titles?.length)?.mine.titles ?? [])

// ── Pestañas ──
const TABS = [
    { id: "fondo", field: "background", label: "Fondo" },
    { id: "marco", field: "frame", label: "Marco" },
    { id: "titulo", field: "title", label: "Título" },
] as const satisfies readonly { id: string; field: StyleField; label: string }[]
const tab = ref<(typeof TABS)[number]>(TABS[0])
/** Lo que aún no tiene y se está viendo puesto: no se guarda */
const trying = ref<string | null>(null)
const fromHash = () => { const t = TABS.find((x) => `#${x.id}` === location.hash); if (t) { tab.value = t; trying.value = null } }
const panel = ref<HTMLElement | null>(null)
async function openTab(t: (typeof TABS)[number]) {
    tab.value = t
    trying.value = null
    history.replaceState(history.state, "", `#${t.id}`)
    await nextTick()
    // Si se había bajado, al principio de la nueva (scroll-margin: lo que queda pegado arriba)
    const el = panel.value
    if (el && el.getBoundingClientRect().top < parseFloat(getComputedStyle(el).scrollMarginTop)) el.scrollIntoView({ block: "start", behavior: "instant" })
}
function onTabKey(e: KeyboardEvent) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!step) return
    e.preventDefault()
    const t = TABS[(TABS.indexOf(tab.value) + step + TABS.length) % TABS.length]!
    void openTab(t)
    document.getElementById(`tab-${t.id}`)?.focus()
}

const shelves = computed(() => styleShelves({ points: points.value, unlocked: unlocked.value, months: months.value, held: held.value }))
/** El del nivel puesto a mano es el mismo que el automático */
const chosen = (f: StyleField) => (f === "frame" && draft.frame === levelFor(points.value).key ? null : draft[f])
const nameOf = (f: StyleField, key: string | null) =>
    [...shelves.value[f].groups.flatMap((g) => g.items), ...shelves.value[f].locked].find((i) => i.key === key)?.name ?? (f === "title" ? "Sin título" : "")
const pick = (key: string | null) => { trying.value = null; Object.assign(draft, { [tab.value.field]: key }) }

const look = computed(() => {
    const style = { ...draft, ...(trying.value ? { [tab.value.field]: trying.value } : {}) } as IPlayerStyle
    const shown = lookOf(points.value, { ...style, subMonths: months.value || 1, titleName: held.value.find((t) => t.key === style.title)?.name })
    // Un marco de un nivel que aún no tiene: lookOf lo cambiaría por el suyo
    return trying.value && tab.value.field === "frame" ? { ...shown, frame: style.frame! } : shown
})

const FIELDS = ["frame", "background", "title"] as const
const changed = computed(() => FIELDS.filter((f) => draft[f] !== saved.value[f]))

/** El api que puede comprobar lo elegido: el del club donde consta el logro; si no depende de uno, cualquiera */
function judgeOf(field: (typeof FIELDS)[number]): ClubLink {
    const unlock = field === "background" ? backgroundOf(draft.background)?.unlock : field === "title" ? titleOf(draft.title)?.unlock : specialFrameOf(draft.frame)?.unlock
    const found = unlock && "achievement" in unlock ? answers.value.find((a) => a.mine.unlocked.includes(unlock.achievement)) : null
    return (found ?? answers.value[0]!).club
}

async function save() {
    if (saving.value || !changed.value.length) return
    saving.value = true
    const byClub = new Map<ClubLink, Partial<IPlayerStyle>>()
    for (const f of changed.value) {
        const club = judgeOf(f)
        byClub.set(club, { ...byClub.get(club), [f]: draft[f] })
    }
    let finished = false
    try {
        // De uno en uno: cada api guarda el aspecto entero con lo suyo cambiado
        for (const [club, patch] of byClub) {
            const mine = await clubApi(club).setMyStyle(patch)
            // Personalizar la carta puede ser el último de los primeros pasos: lo ganado sale al momento
            if (mine.unlocked.includes(FIRST_STEPS_ACHIEVEMENT) && !unlocked.value.has(FIRST_STEPS_ACHIEVEMENT)) finished = true
            answers.value = answers.value.map((a) => (a.club.id === club.id ? { club, mine } : a))
            saved.value = { ...saved.value, ...patch }
        }
        toast(finished ? `Guardado, y primeros pasos completados. Tienes ${rewardsLabel(FIRST_STEPS_ACHIEVEMENT)}` : "Perfil guardado. En las webs se ve en un minuto")
    } catch (e) {
        const code = e instanceof ApiError ? e.code : ""
        toast(code === "STYLE_LOCKED" ? "Eso todavía no lo tienes desbloqueado" : code === "NOT_LINKED" ? "Tu cuenta ya no tiene un jugador vinculado" : "No se ha podido guardar. Inténtalo otra vez", "error")
    } finally {
        saving.value = false
    }
}
const undo = () => { trying.value = null; Object.assign(draft, saved.value) }

// Salir con cambios sin guardar
const onLeave = (e: BeforeUnloadEvent) => { if (changed.value.length) e.preventDefault() }
const onEsc = (e: KeyboardEvent) => { if (e.key === "Escape") trying.value = null }
onMounted(() => {
    fromHash()
    window.addEventListener("keydown", onEsc)
    window.addEventListener("hashchange", fromHash)
    window.addEventListener("beforeunload", onLeave)
})
onBeforeUnmount(() => {
    window.removeEventListener("keydown", onEsc)
    window.removeEventListener("hashchange", fromHash)
    window.removeEventListener("beforeunload", onLeave)
})
</script>

<template>
    <div>
        <header class="mb-5">
                <h1 class="text-3xl sm:text-4xl font-black tracking-tight">Editar perfil</h1>
                <p class="text-base-content/75 mt-1">Cómo se ve tu jugador en las webs de todos los clubes. <a v-if="state === 'ready' && player.href" :href="player.href" class="link font-semibold text-base-content whitespace-nowrap">Ver mi ficha</a></p>
        </header>

        <p v-if="authUnavailable && !isPending && !isLoggedIn" role="alert" class="alert alert-error alert-soft">El servicio de cuentas no responde ahora mismo. Inténtalo en un rato.</p>
        <div v-else-if="state === 'loading'" class="grid lg:grid-cols-[22rem_minmax(0,1fr)] gap-x-6 gap-y-3 lg:gap-y-4 pt-2 lg:pt-0" aria-busy="true">
            <div class="lg:row-span-2 space-y-4"><div class="skeleton h-32 lg:h-44 rounded-2xl"></div><div class="skeleton h-51 rounded-box max-lg:hidden"></div></div>
            <div class="skeleton h-14 rounded-2xl"></div>
            <div class="skeleton h-96 rounded-box"></div>
        </div>
        <div v-else-if="state === 'error'" role="alert" class="alert alert-error alert-soft">
            No se ha podido cargar tu perfil.
            <button type="button" class="btn btn-sm" @click="load">Reintentar</button>
        </div>
        <div v-else-if="state === 'unlinked'" class="rounded-box bg-base-200 shadow-md p-6 text-center">
            <p class="font-black text-lg">Primero, vincula tu jugador</p>
            <p class="text-base-content/75 mt-1">El marco, el fondo y el título se ponen a tu jugador.</p>
            <a href="/bienvenida?redirect=/perfil" class="btn btn-primary mt-4">Vincular mi jugador</a>
        </div>

        <!-- En móvil, la vista previa y las pestañas se quedan arriba al bajar; en escritorio, la vista previa al lado -->
        <div v-else class="editor lg:grid lg:grid-cols-[22rem_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-x-6">
            <section class="preview" aria-label="Vista previa"><StylePreview :name="player.name" :image="player.image" :points="points" :look="look" /></section>

            <div class="tabs-row">
                <div role="tablist" aria-label="Qué quieres cambiar" class="grid grid-cols-3 gap-1 rounded-2xl bg-base-200 p-1 shadow-md" @keydown="onTabKey">
                    <button v-for="t in TABS" :id="`tab-${t.id}`" :key="t.id" type="button" role="tab" class="tab-option" :aria-selected="tab.id === t.id" :tabindex="tab.id === t.id ? 0 : -1" aria-controls="panel" @click="openTab(t)">
                        <span class="block font-black">{{ t.label }}<template v-if="changed.includes(t.field)"><span class="unsaved" aria-hidden="true"></span><span class="sr-only"> (sin guardar)</span></template></span>
                        <span class="block truncate text-xs opacity-90">{{ nameOf(t.field, chosen(t.field)) }}</span>
                    </button>
                </div>
            </div>

            <div id="panel" ref="panel" role="tabpanel" :aria-labelledby="`tab-${tab.id}`" class="panel min-w-0 rounded-box bg-base-200 shadow-md p-4 sm:p-6">
                <p v-if="missing.length" role="status" class="alert alert-warning alert-soft text-sm mb-4">{{ missing.map((c) => c.name).join(" y ") }} no responde: puede faltar algo de lo que has conseguido allí.</p>
                <StyleShelf :key="tab.id" :field="tab.field" :shelf="shelves[tab.field]" :chosen="chosen(tab.field)" :trying="trying" :image="player.image" :background="look.background" @pick="pick" @try="trying = $event">
                    <p v-if="tab.field === 'title'" class="text-sm text-base-content/75 mt-6">Pichichi, Mariscal, Zamora y los demás se disputan cada mes y en la temporada de cada club. Mira cómo van en
                        <template v-for="(c, i) in CLUBS" :key="c.id">{{ i ? " y " : "" }}<a :href="`${c.webUrl}/ranking`" class="link font-semibold">{{ clubShortName(c.name) }}</a></template>.</p>
                </StyleShelf>
            </div>
        </div>

        <!-- Fija abajo mientras haya cambios, o algo puesto de prueba -->
        <div v-if="trying || changed.length" class="fixed inset-x-0 bottom-(--nav-h) z-30 p-3 pointer-events-none">
            <div class="pointer-events-auto mx-auto max-w-md flex items-center gap-2 rounded-2xl bg-base-100 ring-1 ring-base-content/15 shadow-2xl p-2 pl-4">
                <template v-if="trying">
                    <span class="flex-1 min-w-0 text-sm font-bold" role="status"><span class="block truncate">Probando «{{ nameOf(tab.field, trying) }}»</span><span class="block text-xs font-normal text-base-content/75">Aún no lo tienes: no se guarda</span></span>
                    <button type="button" class="btn btn-sm h-10" @click="trying = null">Quitar</button>
                </template>
                <template v-else>
                    <span class="flex-1 text-sm font-bold" role="status">Cambios sin guardar</span>
                    <button type="button" class="btn btn-ghost btn-sm h-10" :disabled="saving" @click="undo">Deshacer</button>
                    <button type="button" class="btn btn-primary btn-sm h-10" :disabled="saving" @click="save"><span v-if="saving" class="loading loading-spinner loading-xs"></span>Guardar</button>
                </template>
            </div>
        </div>
        <Toaster />
    </div>
</template>

<style>
/* El mismo fondo de las cartas y de la cabecera de la ficha (también en components/profile) */
.plain-backdrop {
    background:
        radial-gradient(120% 80% at 50% 0%, color-mix(in oklab, var(--color-primary) 55%, transparent), transparent 70%),
        linear-gradient(180deg, color-mix(in oklab, var(--color-primary) 35%, #15191e), #15191e);
}
</style>

<style scoped>
.editor { --preview-h: 8rem; --covered-top: calc(var(--vote-h, 0px) + 1rem); padding-bottom: 5rem; }
.unsaved { display: inline-block; width: 0.5rem; height: 0.5rem; margin-left: 0.375rem; border-radius: 999px; background: currentColor; vertical-align: 0.125rem; }
.tab-option { min-width: 0; min-height: 3rem; padding: 0.375rem 0.5rem; border-radius: 0.875rem; text-align: center; line-height: 1.25; cursor: pointer; }
.tab-option:hover { background: color-mix(in oklab, var(--color-base-content) 6%, transparent); }
.tab-option[aria-selected="true"] { background: var(--color-primary); color: var(--color-primary-content); }
.tab-option:focus-visible { outline: 3px solid var(--color-base-content); outline-offset: 2px; }
.panel { scroll-margin-top: var(--covered-top); }
/* En un móvil tumbado no hay alto para dejar nada pegado */
@media (width < 64rem) and (height < 32rem) {
    .preview, .tabs-row { padding-block: 0.5rem; }
}
@media (width < 64rem) and (height >= 32rem) {
    .editor { --covered-top: calc(var(--vote-h, 0px) + var(--preview-h) + 5.25rem); }
    /* De lado a lado y sin transparencia: lo que pasa por debajo no asoma */
    .preview, .tabs-row { position: sticky; z-index: 20; margin-inline: -0.75rem; padding: 0.5rem 0.75rem 0; background: var(--color-base-100); }
    [data-theme="dark"] .preview, [data-theme="dark"] .tabs-row { background: var(--color-base-300); }
    .preview { top: var(--vote-h, 0px); }
    .tabs-row { top: calc(var(--vote-h, 0px) + var(--preview-h) + 0.5rem); padding-bottom: 0.5rem; }
    .panel { margin-top: 0.25rem; }
}
@media (width >= 64rem) {
    .preview { grid-row: 1 / span 2; position: sticky; top: calc(1.5rem + var(--vote-h, 0px)); align-self: start; }
    .tabs-row { margin-bottom: 1rem; }
}
</style>
