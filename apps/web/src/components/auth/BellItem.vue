<script setup lang="ts">
/**
 * Una notificación de la campana (useNotifications → BellItem): un logro tuyo, tu partido, una racha
 * que ha crecido o que se ha cortado (tuya o del equipo), el TOTW, algo de tu cuenta o de tus anuncios del
 * mercado de fichajes (de la comunidad: el chat o la tarjeta en Discord, o el mercado de la web). Pulsarla te
 * lleva a su sitio y la marca como leída; el ✓ la marca sin moverte. Las leídas, en gris. Las
 * animaciones (`bell-row`, `bell-ico`…) están en NavbarAccount.
 */
import { computed } from "vue"
import { ACHIEVEMENT_RARITY_LABELS, achievementIcon, endedText, streakText, type INotification, type StreakKind } from "@trueno-proclub-services/shared"
import { CLUB } from "@/config/club"
import { routes } from "@/lib/query"
import { accountsUrl } from "@/lib/accounts"

const props = defineProps<{ item: INotification }>()
const emit = defineEmits<{ read: []; navigate: [] }>()

/** Icono (heroicons, sólido) y color de cada racha */
const LOOK: Record<StreakKind, { path: string; cls: string }> = {
    wins: { path: "M12.963 2.286a.75.75 0 0 0-1.071-.136 9.742 9.742 0 0 0-3.539 6.176 7.547 7.547 0 0 1-1.705-1.715.75.75 0 0 0-1.152-.082A9 9 0 1 0 15.68 4.534a7.46 7.46 0 0 1-2.717-2.248ZM15.75 14.25a3.75 3.75 0 1 1-7.313-1.172c.628.465 1.35.81 2.133 1a5.99 5.99 0 0 1 1.925-3.546 3.75 3.75 0 0 1 3.255 3.718Z", cls: "bg-orange-500/20 text-orange-600 dark:text-orange-300" },
    unbeaten: { path: "M12.516 2.17a.75.75 0 0 0-1.032 0 11.209 11.209 0 0 1-7.877 3.08.75.75 0 0 0-.722.515A12.74 12.74 0 0 0 2.25 9.75c0 5.942 4.064 10.933 9.563 12.348a.749.749 0 0 0 .374 0c5.499-1.415 9.563-6.406 9.563-12.348 0-1.39-.223-2.73-.635-3.985a.75.75 0 0 0-.722-.516l-.143.001c-2.996 0-5.717-1.17-7.734-3.08Z", cls: "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300" },
    scoring: { path: "M14.615 1.595a.75.75 0 0 1 .359.852L12.982 9.75h7.268a.75.75 0 0 1 .548 1.262l-10.5 11.25a.75.75 0 0 1-1.272-.71l1.992-7.302H3.75a.75.75 0 0 1-.548-1.262l10.5-11.25a.75.75 0 0 1 .913-.143Z", cls: "bg-primary/15 text-primary" },
    involved: { path: "M14.615 1.595a.75.75 0 0 1 .359.852L12.982 9.75h7.268a.75.75 0 0 1 .548 1.262l-10.5 11.25a.75.75 0 0 1-1.272-.71l1.992-7.302H3.75a.75.75 0 0 1-.548-1.262l10.5-11.25a.75.75 0 0 1 .913-.143Z", cls: "bg-sky-500/20 text-sky-700 dark:text-sky-300" },
    mvp: { path: "M10.788 3.21c.448-1.077 1.976-1.077 2.424 0l2.082 5.006 5.404.434c1.164.093 1.636 1.545.749 2.305l-4.117 3.527 1.257 5.273c.271 1.136-.964 2.033-1.96 1.425L12 18.354 7.373 21.18c-.996.608-2.231-.29-1.96-1.425l1.257-5.273-4.117-3.527c-.887-.76-.415-2.212.749-2.305l5.404-.434 2.082-5.005Z", cls: "bg-amber-400/30 text-amber-700 dark:text-amber-200" },
}
const RARITY_ICON = {
    common: "bg-base-300 text-base-content",
    rare: "bg-sky-500/20 text-sky-700 dark:text-sky-300",
    epic: "bg-violet-500/25 text-violet-700 dark:text-violet-200",
    legendary: "bg-amber-400/30 text-amber-700 dark:text-amber-200",
} as const
const RARITY_TEXT = {
    common: "text-base-content/60",
    rare: "text-sky-700 dark:text-sky-300",
    epic: "text-violet-700 dark:text-violet-300",
    legendary: "text-amber-700 dark:text-amber-300",
} as const

/** Otros iconos (heroicons, sólido) */
const PATH = {
    check: "M2.25 12c0-5.385 4.365-9.75 9.75-9.75s9.75 4.365 9.75 9.75-4.365 9.75-9.75 9.75S2.25 17.385 2.25 12Zm13.36-1.814a.75.75 0 1 0-1.22-.872l-3.236 4.53L9.53 12.22a.75.75 0 0 0-1.06 1.06l2.25 2.25a.75.75 0 0 0 1.14-.094l3.75-5.25Z",
    cross: "M12 2.25c-5.385 0-9.75 4.365-9.75 9.75s4.365 9.75 9.75 9.75 9.75-4.365 9.75-9.75S17.385 2.25 12 2.25Zm-1.72 6.97a.75.75 0 1 0-1.06 1.06L10.94 12l-1.72 1.72a.75.75 0 1 0 1.06 1.06L12 13.06l1.72 1.72a.75.75 0 1 0 1.06-1.06L13.06 12l1.72-1.72a.75.75 0 1 0-1.06-1.06L12 10.94l-1.72-1.72Z",
    tie: "M12 2.25c-5.385 0-9.75 4.365-9.75 9.75s4.365 9.75 9.75 9.75 9.75-4.365 9.75-9.75S17.385 2.25 12 2.25ZM7.5 10.5a.75.75 0 0 0 0 1.5h9a.75.75 0 0 0 0-1.5h-9Zm0 3a.75.75 0 0 0 0 1.5h9a.75.75 0 0 0 0-1.5h-9Z",
    star: "M10.788 3.21c.448-1.077 1.976-1.077 2.424 0l2.082 5.006 5.404.434c1.164.093 1.636 1.545.749 2.305l-4.117 3.527 1.257 5.273c.271 1.136-.964 2.033-1.96 1.425L12 18.354 7.373 21.18c-.996.608-2.231-.29-1.96-1.425l1.257-5.273-4.117-3.527c-.887-.76-.415-2.212.749-2.305l5.404-.434 2.082-5.005Z",
    chat: "M4.804 21.644A6.707 6.707 0 0 0 6 21.75a6.721 6.721 0 0 0 3.583-1.029c.774.182 1.584.279 2.417.279 5.322 0 9.75-3.97 9.75-9 0-5.03-4.428-9-9.75-9s-9.75 3.97-9.75 9c0 2.409 1.025 4.587 2.674 6.192.232.226.277.428.254.543a3.73 3.73 0 0 1-.814 1.686.75.75 0 0 0 .44 1.223ZM8.25 10.875a1.125 1.125 0 1 0 0 2.25 1.125 1.125 0 0 0 0-2.25ZM10.875 12a1.125 1.125 0 1 1 2.25 0 1.125 1.125 0 0 1-2.25 0Zm4.875-1.125a1.125 1.125 0 1 0 0 2.25 1.125 1.125 0 0 0 0-2.25Z",
    clock: "M12 2.25c-5.385 0-9.75 4.365-9.75 9.75s4.365 9.75 9.75 9.75 9.75-4.365 9.75-9.75S17.385 2.25 12 2.25ZM12.75 6a.75.75 0 0 0-1.5 0v6c0 .414.336.75.75.75h4.5a.75.75 0 0 0 0-1.5h-3.75V6Z",
    sparkle: "M9 4.5a.75.75 0 0 1 .721.544l.813 2.846a3.75 3.75 0 0 0 2.576 2.576l2.846.813a.75.75 0 0 1 0 1.442l-2.846.813a3.75 3.75 0 0 0-2.576 2.576l-.813 2.846a.75.75 0 0 1-1.442 0l-.813-2.846a3.75 3.75 0 0 0-2.576-2.576l-2.846-.813a.75.75 0 0 1 0-1.442l2.846-.813A3.75 3.75 0 0 0 7.466 7.89l.813-2.846A.75.75 0 0 1 9 4.5Z",
    user: "M7.5 6a4.5 4.5 0 1 1 9 0 4.5 4.5 0 0 1-9 0ZM3.751 20.105a8.25 8.25 0 0 1 16.498 0 .75.75 0 0 1-.437.695A18.683 18.683 0 0 1 12 22.5c-2.786 0-5.433-.608-7.812-1.7a.75.75 0 0 1-.437-.695Z",
}
const RESULT = {
    win: { word: "Victoria", path: PATH.check, cls: "bg-success/20 text-success" },
    loose: { word: "Derrota", path: PATH.cross, cls: "bg-error/15 text-error" },
    tie: { word: "Empate", path: PATH.tie, cls: "bg-base-300 text-base-content/70" },
} as const
const ACCOUNT_TEXT = {
    linked: "Cuenta vinculada",
    unlinked: "Cuenta desvinculada",
    linkRejected: "Solicitud de vínculo rechazada",
    photo: "Foto nueva",
} as const

/** El mercado: icono, color y qué ha pasado */
const MARKET = {
    interest: { path: PATH.chat, cls: "bg-sky-500/20 text-sky-700 dark:text-sky-300", text: (who: string | null) => `${who ?? "Alguien"} quiere hablar contigo` },
    match: { path: PATH.sparkle, cls: "bg-violet-500/20 text-violet-700 dark:text-violet-200", text: () => "Un anuncio encaja con el tuyo" },
    expiring: { path: PATH.clock, cls: "bg-warning/20 text-warning", text: () => "¿Sigues buscando? Tu anuncio caduca pronto" },
    expired: { path: PATH.clock, cls: "bg-base-300 text-base-content/50", text: () => "Tu anuncio ha caducado" },
    moved: { path: PATH.tie, cls: "bg-base-300 text-base-content/70", text: () => "Han movido tu anuncio" },
    deleted: { path: PATH.cross, cls: "bg-error/15 text-error", text: () => "Han borrado tu anuncio" },
} as const

const day = (ms: number) => new Date(ms).toLocaleDateString("es-ES", { day: "numeric", month: "short" })
const ago = (iso: string) => {
    const ms = new Date(iso).getTime()
    const d = Math.floor((Date.now() - ms) / 86_400_000)
    if (d < 1) return "hoy"
    if (d === 1) return "ayer"
    if (d < 30) return `hace ${d} días`
    return day(ms)
}
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** Cómo se pinta: icono, de qué es (arriba, en pequeño), qué ha pasado, el detalle y a dónde lleva */
const view = computed(() => {
    const i = props.item
    switch (i.kind) {
        case "achievement": {
            const a = i.data
            // Sin categoría ni icono (no debería pasar), una estrella
            const pair = a.category || a.icon ? achievementIcon({ category: a.category!, icon: a.icon ?? undefined }) : null
            return {
                icon: { cls: [RARITY_ICON[a.rarity], a.rarity === "legendary" ? "bell-legend" : ""], svg: pair?.solid ?? null, path: pair ? null : PATH.star },
                tag: a.milestone ? "Hito" : "Logro",
                title: a.reached ? `${a.name} · ${a.reached}` : a.name,
                rarity: a.rarity,
                sub: `+${a.points} pts · ${ago(i.createdAt)}`,
                href: routes.player(a.playerId, "achievements"),
                ended: false,
            }
        }
        case "streak":
        case "teamStreak": {
            const { streak, endedAt, playerId } = i.data
            const team = i.kind === "teamStreak"
            return {
                icon: { cls: endedAt ? ["bg-base-300 text-base-content/50"] : [LOOK[streak.kind].cls, streak.kind === "wins" ? "bell-flame" : ""], svg: null, path: LOOK[streak.kind].path },
                tag: team ? CLUB.name : "Tu racha",
                title: endedAt ? endedText(streak) : streakText(streak),
                rarity: null,
                sub: endedAt ? `Se cortó el ${day(endedAt * 1000)}` : `Desde el ${day(streak.since * 1000)}`,
                href: team || !playerId ? "/partidos" : routes.player(playerId, "form"),
                ended: !!endedAt,
            }
        }
        case "match": {
            const m = i.data
            const r = RESULT[m.result]
            const line = [
                [m.goals ? plural(m.goals, "gol", "goles") : "", m.assists ? plural(m.assists, "asistencia", "asistencias") : ""].filter(Boolean).join(", "),
                m.rating ? `Nota ${m.rating.toFixed(1)}` : "",
                m.mvp ? "MVP" : "",
            ].filter(Boolean)
            return {
                icon: { cls: [r.cls], svg: null, path: r.path },
                tag: "Tu partido",
                title: `${r.word} ${m.us.goals}-${m.them.goals} contra ${m.them.name}`,
                rarity: null,
                sub: [...line, ago(i.createdAt)].join(" · "),
                href: routes.match(m.matchId, m.playerId),
                ended: false,
            }
        }
        case "totw": {
            const t = i.data
            return {
                icon: { cls: ["bg-amber-400/30 text-amber-700 dark:text-amber-200"], svg: null, path: PATH.star },
                tag: "Equipo de la semana",
                title: "¡Estás en el TOTW!",
                rarity: null,
                sub: `Semana ${t.weekNumber} · media ${t.avgRating.toFixed(1)}`,
                href: routes.totw(t.weekIso),
                ended: false,
            }
        }
        case "account": {
            const a = i.data
            return {
                icon: { cls: ["bg-primary/15 text-primary"], svg: null, path: PATH.user },
                tag: "Tu cuenta",
                title: ACCOUNT_TEXT[a.event] ?? "Tu cuenta",
                rarity: null,
                sub: `${a.playerName} · ${ago(i.createdAt)}`,
                href: a.event === "photo" ? routes.player(a.playerId) : accountsUrl("mi-jugador"),
                ended: false,
            }
        }
        case "market": {
            const m = i.data
            const look = MARKET[m.event] ?? MARKET.match
            const detail = m.event === "match"
                ? `${m.listingKind === "player" ? "Jugador" : "Equipo"}: ${m.title}`
                : m.event === "moved" && m.section ? `${m.title} → ${m.section}` : m.title
            return {
                icon: { cls: [look.cls], svg: null, path: look.path },
                tag: "Mercado de fichajes",
                title: look.text(m.who),
                rarity: null,
                sub: `${detail} · ${ago(i.createdAt)}`,
                href: m.url ?? `${CLUB.accountsUrl}/mercado`,
                external: true,
                ended: m.event === "expired" || m.event === "deleted",
            }
        }
    }
})
const read = computed(() => !!props.item.readAt)

function go() {
    if (!read.value) emit("read")
    emit("navigate")
}
</script>

<template>
    <div class="bell-row group relative flex items-center gap-3 rounded-field px-2 py-1.5 hover:bg-base-300/60 focus-within:bg-base-300/60"
        :class="read ? 'opacity-60' : ''">
        <!-- El icono -->
        <span class="bell-ico relative grid place-items-center size-9 shrink-0 rounded-lg" :class="view.icon.cls">
            <svg v-if="view.icon.svg" class="size-5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true" v-html="view.icon.svg"></svg>
            <svg v-else class="size-5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" clip-rule="evenodd" :d="view.icon.path!" /></svg>
            <span v-if="view.ended" class="absolute inset-x-1.5 top-1/2 h-0.5 -rotate-45 rounded-full bg-error/80" aria-hidden="true"></span>
        </span>

        <!-- El texto (todo el bloque es el enlace: te lleva y la marca como leída) -->
        <a :href="view.href" :target="'external' in view ? '_blank' : undefined" :rel="'external' in view ? 'noopener' : undefined" class="flex-1 min-w-0 leading-tight after:absolute after:inset-0 after:content-['']" @click="go">
            <span class="block text-[0.65rem] uppercase tracking-widest font-black text-base-content/65">{{ view.tag }}<span v-if="read" class="sr-only"> (leída)</span></span>
            <span class="block text-sm font-semibold truncate" :class="view.ended ? 'text-base-content/80' : ''">{{ view.title }}</span>
            <span class="block text-[11px] text-base-content/60 truncate">
                <template v-if="view.rarity"><span :class="RARITY_TEXT[view.rarity]">{{ ACHIEVEMENT_RARITY_LABELS[view.rarity] }}</span> · </template>{{ view.sub }}
            </span>
        </a>

        <!-- Sin leer: el punto; al pasar por la fila, el ✓ para marcarla como leída -->
        <template v-if="!read">
            <span class="bell-dot size-2 shrink-0 rounded-full bg-warning group-hover:hidden group-focus-within:hidden" aria-hidden="true"></span>
            <button type="button" class="relative z-10 btn btn-ghost btn-xs btn-circle hidden group-hover:inline-flex group-focus-within:inline-flex"
                aria-label="Marcar como leída" title="Marcar como leída" @click.stop.prevent="emit('read')">
                <svg class="size-3.5" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="m4.5 12.75 6 6 9-13.5" /></svg>
            </button>
        </template>
    </div>
</template>
