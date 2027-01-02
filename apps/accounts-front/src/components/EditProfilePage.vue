<script setup lang="ts">
/**
 * /perfil: el marco, el fondo y el título del jugador vinculado, comunes a todos los clubes, con una vista
 * previa que cambia al elegir. Lo que aún no se tiene sale debajo con cómo se consigue (lo que depende de un
 * logro oculto, sin decir cuál).
 *
 * Cada api solo ve los logros de su club: se junta lo de todos y, al guardar, cada cosa va al club en el que se
 * consiguió, que es quien puede comprobarla.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from "vue"
import {
    BACKGROUNDS, FIRST_STEPS_ACHIEVEMENT, LEVELS, NO_STYLE, rewardsLabel, clubShortName, PLAYER_TITLES, SPECIAL_FRAMES, SUB_TITLE, backgroundOf, backgroundUrl, hasLevel, isSecretUnlock, isUnlocked, levelArtUrl, levelFor, lookOf,
    specialFrameOf, subTitleName, titleOf, unlockHint, type Background, type FrameKey, type IMyPlayerStyle, type IPlayerStyle, type Unlock
} from "@trueno-proclub-services/shared"
import { useAccount } from "@/composables/useAccount"
import { CLUBS, type ClubLink } from "@/config/site"
import { ApiError, clubApi } from "@/lib/api"
import { PLAYER_PLACEHOLDER, onPlayerImageError } from "@trueno-proclub-services/ui/lib/playerImage"
import { toast } from "@/lib/toast"
import LevelAvatar from "@trueno-proclub-services/ui/levels/LevelAvatar.vue"
import LevelBadge from "@trueno-proclub-services/ui/levels/LevelBadge.vue"
import LevelEdge from "@trueno-proclub-services/ui/levels/LevelEdge.vue"
import LevelTile from "@trueno-proclub-services/ui/levels/LevelTile.vue"
import PlayerTitle from "@trueno-proclub-services/ui/levels/PlayerTitle.vue"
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
    // Desde el aviso de un título: hasta aquí no existía el apartado
    if (location.hash) void nextTick(() => document.getElementById(location.hash.slice(1))?.scrollIntoView())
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
const heldGroups = computed(() => [
    { title: "En juego", hint: "Son tuyos mientras vayas primero. Si te lo quitan, vuelves al título de antes.", list: held.value.filter((t) => t.live) },
    { title: "Ganados", hint: "Tuyos para siempre.", list: held.value.filter((t) => !t.live) },
].filter((g) => g.list.length))
const look = computed(() => lookOf(points.value, { ...draft, subMonths: months.value, titleName: held.value.find((t) => t.key === draft.title)?.name }))

const split = <T extends { unlock: Unlock }>(list: readonly T[]) => {
    const mine = list.filter((x) => isUnlocked(x.unlock, points.value, unlocked.value, !!months.value, held.value))
    const rest = list.filter((x) => !mine.includes(x))
    return { mine, locked: rest.filter((x) => !isSecretUnlock(x.unlock)), secrets: rest.filter((x) => isSecretUnlock(x.unlock)).length }
}
const backgrounds = computed(() => split(BACKGROUNDS))
/** Los que tiene, en grupos: primero los suyos, y los de países y equipos (muchos y parecidos) aparte */
const backgroundGroups = computed(() => {
    const of = (group?: Background["group"]) => backgrounds.value.mine.filter((b) => b.group === group)
    // Abierto si llevas puesto (guardado) uno de los suyos; con el elegido, se movería al pulsar
    const group = (title: string, list: Background[]) => ({ title, list, open: list.some((b) => b.key === saved.value.background) })
    return [group("", of()), group("Países", of("country")), group("Equipos", of("team"))].filter((g) => !g.title || g.list.length)
})
/** Por conseguir: los de un grupo que se abren a la vez van en una sola línea */
const lockedBackgrounds = computed(() => {
    const list = backgrounds.value.locked
    const teams = list.filter((b) => b.group === "team")
    return [...list.filter((b) => b.group !== "team").map((b) => ({ ...b, more: 0 })), ...teams.slice(0, 1).map((b) => ({ ...b, name: "Equipos", more: teams.length }))]
})
const titleLabel = (t: { key: string; name: string }) => (t.key === SUB_TITLE.key && months.value ? subTitleName(months.value) : t.name)
const specialFrames = computed(() => split(SPECIAL_FRAMES))
const titles = computed(() => split(PLAYER_TITLES))
/** El secreto no sale hasta tenerlo */
const frames = computed(() => LEVELS.filter((l) => !l.secret || hasLevel(points.value, l.key)))
const ownLevel = computed(() => levelFor(points.value))
/** Elegir el de tu nivel es dejarlo en automático: al subir, sube solo */
const pickFrame = (key: FrameKey) => { draft.frame = key === ownLevel.value.key ? null : key }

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
const undo = () => { Object.assign(draft, saved.value) }

// Salir con cambios sin guardar
const onLeave = (e: BeforeUnloadEvent) => { if (changed.value.length) e.preventDefault() }
onMounted(() => window.addEventListener("beforeunload", onLeave))
onBeforeUnmount(() => window.removeEventListener("beforeunload", onLeave))
</script>

<template>
    <div>
        <header class="mb-5">
            <h1 class="text-3xl sm:text-4xl font-black tracking-tight">Editar perfil</h1>
            <p class="text-base-content/75 mt-1">Cómo se ve tu jugador en las webs de todos los clubes.</p>
        </header>

        <p v-if="authUnavailable && !isPending && !isLoggedIn" role="alert" class="alert alert-error alert-soft">El servicio de cuentas no responde ahora mismo. Inténtalo en un rato.</p>
        <div v-else-if="state === 'loading'" class="grid lg:grid-cols-[22rem_1fr] gap-6" aria-busy="true">
            <div class="skeleton h-72 rounded-box"></div>
            <div class="space-y-6"><div v-for="i in 3" :key="i" class="skeleton h-56 rounded-box"></div></div>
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

        <div v-else class="grid lg:grid-cols-[22rem_minmax(0,1fr)] gap-6 items-start">
            <!-- Vista previa: en móvil, la cabecera pegada arriba; en escritorio, además la carta y las fotos pequeñas -->
            <section class="sticky top-[calc(0.5rem+var(--vote-h,0px))] lg:top-[calc(1.5rem+var(--vote-h,0px))] z-20" aria-label="Vista previa">
                <div class="preview preview-banner relative isolate overflow-hidden rounded-2xl h-36 lg:h-44 text-white shadow-xl">
                    <img v-if="look.background" :src="backgroundUrl(look.background, 'panel')" alt="" class="absolute inset-0 -z-20 size-full object-cover" />
                    <img :src="player.image || PLAYER_PLACEHOLDER" alt="" class="photo-shadow-lg preview-photo absolute left-0 bottom-0 -z-10 h-full w-1/2 object-cover object-top" @error="onPlayerImageError" />
                    <div class="preview-info absolute inset-x-0 bottom-0 px-4 pb-3.5 pt-10">
                        <p class="flex items-center gap-2 min-w-0"><span class="truncate text-xl font-black tracking-tight">{{ player.name }}</span><LevelBadge :points="points" /></p>
                        <p class="min-h-5"><PlayerTitle v-if="look.title" :title="look.title" class="text-sm" /></p>
                    </div>
                    <LevelEdge :frame="look.frame" size="2.25rem" class="z-10 rounded-2xl" />
                </div>
                <div class="hidden lg:flex items-center gap-4 mt-4 rounded-box bg-base-200 p-4 shadow-md">
                    <div class="preview relative w-32 aspect-[3/4] rounded-xl overflow-hidden shrink-0">
                        <img v-if="look.background" :src="backgroundUrl(look.background)" alt="" class="absolute inset-0 size-full object-cover" />
                        <img :src="player.image || PLAYER_PLACEHOLDER" alt="" class="photo-shadow-lg absolute inset-x-0 bottom-0 h-[92%] w-full object-cover object-top scale-[1.32] origin-top" @error="onPlayerImageError" />
                        <img :src="levelArtUrl('frame', look.frame)" alt="" class="absolute inset-0 size-full" />
                    </div>
                    <LevelAvatar :src="player.image" :look="look" class="size-22" />
                    <LevelTile :src="player.image" :look="look" class="w-12 h-14" />
                </div>
                <a :href="player.href" class="hidden lg:block link text-sm text-center mt-3">Ver mi ficha</a>
            </section>

            <div class="space-y-6 min-w-0">
                <p v-if="missing.length" role="status" class="alert alert-warning alert-soft text-sm">{{ missing.map((c) => c.name).join(" y ") }} no responde: puede faltar algo de lo que has conseguido allí.</p>

                <section class="rounded-box bg-base-200 shadow-md p-4 sm:p-6" aria-labelledby="fondo">
                    <h2 id="fondo" class="text-xl font-black">Fondo</h2>
                    <!-- Países y equipos, plegados: con ellos abiertos, el título y el marco quedaban muy abajo en móvil -->
                    <component :is="g.title ? 'details' : 'div'" v-for="g in backgroundGroups" :key="g.title" :open="g.title ? g.open : undefined" :class="{ 'mt-5': g.title }">
                        <summary v-if="g.title" class="font-bold cursor-pointer py-1">{{ g.title }} ({{ g.list.length }})</summary>
                        <div class="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-3" :class="g.title ? 'mt-3' : 'mt-4'">
                        <button v-if="!g.title" type="button" class="option" :aria-pressed="draft.background === null" @click="draft.background = null">
                            <span class="swatch preview"></span>Liso
                        </button>
                        <button v-for="b in g.list" :key="b.key" type="button" class="option" :aria-pressed="draft.background === b.key" @click="draft.background = b.key">
                            <span class="swatch preview"><img :src="backgroundUrl(b.key)" alt="" loading="lazy" class="absolute inset-0 size-full object-cover" /></span>{{ b.name }}
                            <span v-if="'sub' in b.unlock" class="block text-xs font-normal text-base-content/75">Mientras seas sub</span>
                        </button>
                        </div>
                    </component>
                    <template v-if="backgrounds.locked.length || backgrounds.secrets">
                        <h3 class="font-bold mt-6">Por conseguir</h3>
                        <ul class="grid sm:grid-cols-2 gap-x-6 gap-y-3 mt-3">
                            <li v-for="b in lockedBackgrounds" :key="b.key" class="flex items-center gap-3">
                                <span class="preview relative w-12 aspect-[3/4] shrink-0 rounded-lg overflow-hidden"><img :src="backgroundUrl(b.key)" alt="" loading="lazy" class="absolute inset-0 size-full object-cover" /></span>
                                <span class="min-w-0"><span class="block font-bold text-sm">{{ b.name }}<template v-if="b.more"> ({{ b.more }} fondos)</template></span><span class="block text-xs text-base-content/75">{{ unlockHint(b.unlock, points) }}</span></span>
                            </li>
                        </ul>
                        <p v-if="backgrounds.secrets" class="text-sm text-base-content/75 mt-4">Y {{ backgrounds.secrets === 1 ? "un fondo secreto, que se consigue" : `${backgrounds.secrets} fondos secretos, que se consiguen` }} con logros ocultos.</p>
                    </template>
                </section>

                <section class="rounded-box bg-base-200 shadow-md p-4 sm:p-6" aria-labelledby="titulo">
                    <h2 id="titulo" class="text-xl font-black scroll-mt-44 lg:scroll-mt-10">Título</h2>
                    <p class="text-sm text-base-content/75 mt-1">Sale bajo tu nombre.</p>
                    <div class="flex flex-wrap gap-2 mt-4">
                        <button type="button" class="chip" :aria-pressed="draft.title === null" @click="draft.title = null">Sin título</button>
                        <button v-for="t in titles.mine" :key="t.key" type="button" class="chip" :aria-pressed="draft.title === t.key" @click="draft.title = t.key">{{ titleLabel(t) }}</button>
                    </div>
                    <template v-for="g in heldGroups" :key="g.title">
                        <h3 class="font-bold mt-6">{{ g.title }}</h3>
                        <p class="text-sm text-base-content/75">{{ g.hint }}</p>
                        <div class="flex flex-wrap gap-2 mt-3">
                            <button v-for="t in g.list" :key="t.key" type="button" class="chip" :aria-pressed="draft.title === t.key" @click="draft.title = t.key">{{ t.name }}</button>
                        </div>
                    </template>
                    <p class="text-sm text-base-content/75 mt-5">Pichichi, Mariscal, Zamora y los demás se disputan cada mes y en la temporada de cada club. Mira cómo van:
                        <template v-for="(c, i) in CLUBS" :key="c.id">{{ i ? " · " : "" }}<a :href="`${c.webUrl}/ranking`" class="link font-semibold">{{ clubShortName(c.name) }}</a></template></p>
                    <details v-if="titles.locked.length || titles.secrets" class="mt-5">
                        <summary class="font-bold cursor-pointer py-1">Por conseguir ({{ titles.locked.length + titles.secrets }})</summary>
                        <ul class="grid sm:grid-cols-2 gap-x-6 gap-y-3 mt-3">
                            <li v-for="t in titles.locked" :key="t.key"><span class="block font-bold text-sm">{{ t.name }}</span><span class="block text-xs text-base-content/75">{{ unlockHint(t.unlock, points) }}</span></li>
                        </ul>
                        <p v-if="titles.secrets" class="text-sm text-base-content/75 mt-4">Y {{ titles.secrets === 1 ? "un título secreto, que se consigue" : `${titles.secrets} títulos secretos, que se consiguen` }} con logros ocultos.</p>
                    </details>
                </section>

                <section class="rounded-box bg-base-200 shadow-md p-4 sm:p-6" aria-labelledby="marco">
                    <h2 id="marco" class="text-xl font-black scroll-mt-44 lg:scroll-mt-10">Marco</h2>
                    <p class="text-sm text-base-content/75 mt-1">Va con tu nivel: con el del tuyo puesto, cambia solo al subir. Unos pocos se ganan con un logro, y el de jugador del mes, por votación.</p>
                    <div class="grid grid-cols-3 sm:grid-cols-5 gap-3 mt-4">
                        <button v-for="l in frames" :key="l.key" type="button" class="option" :disabled="!hasLevel(points, l.key)" :aria-pressed="look.frame === l.key" @click="pickFrame(l.key)">
                            <span class="swatch preview"><img :src="levelArtUrl('frame', l.key)" alt="" class="absolute inset-0 size-full" /></span>
                            {{ l.name }}
                            <span v-if="l.key === ownLevel.key" class="block text-xs font-normal text-base-content/75">Tu nivel</span>
                            <span v-else-if="!hasLevel(points, l.key)" class="block text-xs font-normal text-base-content/75">{{ unlockHint({ level: l.key }, points).split(": ")[1] }}</span>
                        </button>
                        <button v-for="f in specialFrames.mine" :key="f.key" type="button" class="option" :aria-pressed="look.frame === f.key" @click="pickFrame(f.key)">
                            <span class="swatch preview"><img :src="levelArtUrl('frame', f.key)" alt="" class="absolute inset-0 size-full" /></span>
                            {{ f.name }}
                            <span class="block text-xs font-normal text-base-content/75">{{ "monthAward" in f.unlock ? "Mientras lo seas" : "De un logro" }}</span>
                        </button>
                    </div>
                    <template v-if="specialFrames.locked.length || specialFrames.secrets">
                        <h3 class="font-bold mt-6">Por conseguir</h3>
                        <ul v-if="specialFrames.locked.length" class="grid sm:grid-cols-2 gap-x-6 gap-y-3 mt-3">
                            <li v-for="f in specialFrames.locked" :key="f.key" class="flex items-center gap-3">
                                <span class="preview relative w-12 aspect-[3/4] shrink-0 rounded-lg overflow-hidden"><img :src="levelArtUrl('frame', f.key)" alt="" loading="lazy" class="absolute inset-0 size-full" /></span>
                                <span class="min-w-0"><span class="block font-bold text-sm">{{ f.name }}</span><span class="block text-xs text-base-content/75">{{ unlockHint(f.unlock, points) }}</span></span>
                            </li>
                        </ul>
                        <p v-if="specialFrames.secrets" class="text-sm text-base-content/75 mt-4">{{ specialFrames.locked.length ? "Y " : "Hay " }}{{ specialFrames.secrets === 1 ? "un marco secreto, que se consigue" : `${specialFrames.secrets} marcos secretos, que se consiguen` }} con logros ocultos.</p>
                    </template>
                </section>
            </div>
        </div>

        <!-- Guardar: fija abajo mientras haya cambios -->
        <div v-if="changed.length" class="fixed inset-x-0 bottom-(--nav-h) z-30 p-3 pointer-events-none">
            <div class="pointer-events-auto mx-auto max-w-md flex items-center gap-2 rounded-2xl bg-base-100 ring-1 ring-base-content/15 shadow-2xl p-2 pl-4">
                <span class="flex-1 text-sm font-bold" role="status">Cambios sin guardar</span>
                <button type="button" class="btn btn-ghost btn-sm" :disabled="saving" @click="undo">Deshacer</button>
                <button type="button" class="btn btn-primary btn-sm" :disabled="saving" @click="save"><span v-if="saving" class="loading loading-spinner loading-xs"></span>Guardar</button>
            </div>
        </div>
        <Toaster />
    </div>
</template>

<style scoped>
/* El mismo fondo de las cartas y de la cabecera de la ficha */
.preview {
    background:
        radial-gradient(120% 80% at 50% 0%, color-mix(in oklab, var(--color-primary) 55%, transparent), transparent 70%),
        linear-gradient(180deg, color-mix(in oklab, var(--color-primary) 35%, #15191e), #15191e);
}
.preview-photo { mask-image: linear-gradient(to right, #000 65%, transparent); }
/* Como en la ficha (.player-banner): el fondo se apaga detrás de la foto, donde ella se difumina */
.preview-banner::after { content: ""; position: absolute; inset: 0; z-index: -20; background: linear-gradient(to right, rgb(8 9 12 / 0.15), rgb(8 9 12 / 0.85) 42%, rgb(8 9 12 / 0.5)); }
.preview-info { background: linear-gradient(to top, rgb(8 9 12 / 0.92), rgb(8 9 12 / 0.6) 55%, transparent); }
.option { display: flex; flex-direction: column; align-items: stretch; justify-content: flex-start; text-align: center; font-size: 0.875rem; font-weight: 700; line-height: 1.25; cursor: pointer; border-radius: 0.875rem; }
.option:disabled { cursor: not-allowed; }
.option:disabled .swatch { opacity: 0.5; }
.swatch { position: relative; display: block; aspect-ratio: 3 / 4; border-radius: 0.875rem; overflow: hidden; margin-bottom: 0.375rem; }
.option[aria-pressed="true"] .swatch { outline: 3px solid var(--color-primary); outline-offset: 3px; }
.chip { min-height: 2.5rem; padding-inline: 1rem; border-radius: 999px; font-size: 0.875rem; font-weight: 700; cursor: pointer; background: color-mix(in oklab, var(--color-base-content) 8%, transparent); }
.chip:hover { background: color-mix(in oklab, var(--color-base-content) 15%, transparent); }
.chip[aria-pressed="true"] { background: var(--color-primary); color: var(--color-primary-content); }
.option:focus-visible, .chip:focus-visible { outline: 3px solid var(--color-base-content); outline-offset: 2px; }
</style>
