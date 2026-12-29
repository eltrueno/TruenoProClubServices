<script setup lang="ts">
/**
 * Menú de la web: Mi cuenta · Notificaciones · Ranking · Webs (las de los clubes y el mercado, que son otras webs) · Admin (solo admins).
 * En escritorio, en la cabecera (en tablet, solo iconos); en móvil, una barra fija abajo (la altura la da `--nav-h`, ver
 * global.css, para que el pie, los avisos y las barras de guardar no queden debajo).
 *
 * «Volver a City»: si se ha llegado desde la web de un club (el referrer, o el `redirect` del login),
 * se recuerda en esta pestaña y sale un botón para volver.
 */
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from "vue"
import { BRAND_CLUBS, MARKET_URL, NOTIFIER_URL, type ClubLink } from "@/config/site"

const props = defineProps<{ pathname: string }>()

const BACK_KEY = "back-club"
const ICONS = {
    account: "M17.982 18.725A7.488 7.488 0 0 0 12 15.75a7.488 7.488 0 0 0-5.982 2.975m11.963 0a9 9 0 1 0-11.963 0m11.963 0A8.966 8.966 0 0 1 12 21a8.966 8.966 0 0 1-5.982-2.275M15 9.75a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
    notifications: "M14.857 17.082a23.848 23.848 0 0 0 5.454-1.31A8.967 8.967 0 0 1 18 9.75V9A6 6 0 0 0 6 9v.75a8.967 8.967 0 0 1-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 0 1-5.714 0m5.714 0a3 3 0 1 1-5.714 0",
    ranking: "M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 0 1 3 19.875v-6.75ZM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V8.625ZM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V4.125Z",
    market: "M7.5 21 3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 12M21 7.5H7.5",
    webs: "M12 21a9.004 9.004 0 0 0 8.716-6.747M12 21a9.004 9.004 0 0 1-8.716-6.747M12 21c2.485 0 4.5-4.03 4.5-9S14.485 3 12 3m0 18c-2.485 0-4.5-4.03-4.5-9S9.515 3 12 3m0 0a8.997 8.997 0 0 1 7.843 4.582M12 3a8.997 8.997 0 0 0-7.843 4.582m15.686 0A11.953 11.953 0 0 1 12 10.5c-2.998 0-5.74-1.1-7.843-2.918m15.686 0A8.959 8.959 0 0 1 21 12c0 .778-.099 1.533-.284 2.253m0 0A17.919 17.919 0 0 1 12 16.5c-3.162 0-6.133-.815-8.716-2.247m0 0A9.015 9.015 0 0 1 3 12c0-1.605.42-3.113 1.157-4.418",
    admin: "M10.5 6h9.75M10.5 6a1.5 1.5 0 1 1-3 0m3 0a1.5 1.5 0 1 0-3 0M3.75 6H7.5m3 12h9.75m-9.75 0a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m-3.75 0H7.5m9-6h3.75m-3.75 0a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m-9.75 0h9.75",
    back: "M10.5 19.5 3 12m0 0 7.5-7.5M3 12h18",
    external: "M13.5 6H5.25A2.25 2.25 0 0 0 3 8.25v10.5A2.25 2.25 0 0 0 5.25 21h10.5A2.25 2.25 0 0 0 18 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25",
}

const isAdmin = ref(false)
const backClub = ref<ClubLink | null>(null)
const menuId = `webs-${useId()}`
const menu = ref<HTMLElement | null>(null)
let trigger: HTMLElement | null = null

const path = computed(() => props.pathname.replace(/\/+$/, "") || "/")
interface NavItem { key: "account" | "notifications" | "ranking" | "admin"; href: string; label: string; short: string; active: boolean }
const items = computed<NavItem[]>(() => [
    { key: "account", href: "/", label: "Mi cuenta", short: "Cuenta", active: path.value === "/" || path.value === "/perfil" },
    ...(NOTIFIER_URL ? [{ key: "notifications" as const, href: "/notificaciones", label: "Notificaciones", short: "Avisos", active: path.value === "/notificaciones" }] : []),
    { key: "ranking", href: "/ranking", label: "Ranking", short: "Ranking", active: path.value === "/ranking" || path.value === "/votar" },
    ...(isAdmin.value ? [{ key: "admin" as const, href: "/admin", label: "Admin", short: "Admin", active: path.value === "/admin" }] : []),
])

const clubOf = (url: string | null | undefined): ClubLink | null => {
    if (!url) return null
    try {
        const origin = new URL(url).origin
        return BRAND_CLUBS.find((c) => new URL(c.webUrl).origin === origin) ?? null
    } catch {
        return null
    }
}

/** Coloca el menú de las webs junto al botón que lo ha abierto: debajo, o encima si no cabe (la barra de abajo) */
function placeMenu() {
    const el = menu.value
    if (!el || !trigger) return
    const r = trigger.getBoundingClientRect()
    const w = el.offsetWidth
    const h = el.offsetHeight
    const left = Math.min(Math.max(8, r.right - w), window.innerWidth - w - 8)
    const below = r.bottom + 8
    el.style.left = `${left}px`
    el.style.top = `${below + h < window.innerHeight - 8 ? below : Math.max(8, r.top - h - 8)}px`
}
const remember = (e: Event) => { trigger = e.currentTarget as HTMLElement }
function onToggle(e: Event) {
    if ((e as ToggleEvent).newState === "open") {
        placeMenu()
        window.addEventListener("resize", hideMenu)
        window.addEventListener("scroll", hideMenu, true)
    } else {
        window.removeEventListener("resize", hideMenu)
        window.removeEventListener("scroll", hideMenu, true)
    }
}
const hideMenu = () => { try { menu.value?.hidePopover() } catch { /* ya cerrado */ } }

onMounted(async () => {
    // De qué club se viene (en esta pestaña): referrer o el `redirect` del login
    const fromUrl = clubOf(document.referrer) ?? clubOf(new URLSearchParams(location.search).get("redirect"))
    try {
        if (fromUrl) sessionStorage.setItem(BACK_KEY, fromUrl.id)
        backClub.value = BRAND_CLUBS.find((c) => c.id === sessionStorage.getItem(BACK_KEY)) ?? null
    } catch {
        backClub.value = fromUrl
    }
    // Admin: solo con la sesión cargada (en el navegador; la página se genera estática)
    const { useAccount } = await import("@/composables/useAccount")
    const { user } = useAccount()
    watch(user, (u) => { isAdmin.value = u?.role === "admin" }, { immediate: true })
})
onBeforeUnmount(() => {
    window.removeEventListener("resize", hideMenu)
    window.removeEventListener("scroll", hideMenu, true)
})
</script>

<template>
    <div class="flex items-center gap-2">
        <!-- Volver a la web del club desde la que se ha venido -->
        <a v-if="backClub" :href="backClub.webUrl"
            class="inline-flex items-center gap-1.5 rounded-full bg-base-200 ring-1 ring-base-content/10 hover:ring-primary/40 pl-2 pr-3 max-[27rem]:px-1.5 max-[27rem]:gap-1 py-1 text-xs font-bold transition-colors"
            :title="`Volver a la web del ${backClub.name}`">
            <svg class="size-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" :d="ICONS.back" /></svg>
            <img :src="backClub.logo" alt="" class="size-4 shrink-0 object-contain max-[22rem]:hidden" width="16" height="16" />
            <span class="max-[27rem]:sr-only">{{ backClub.name.replace(/^Casemuro\s+/, "") }}</span>
        </a>

        <!-- Escritorio: en la cabecera -->
        <nav aria-label="Principal" class="hidden md:flex items-center gap-1 rounded-full bg-base-200 ring-1 ring-base-content/10 p-1 shadow-sm">
            <a v-for="i in items" :key="i.key" :href="i.href" :title="i.label" :aria-current="i.active ? 'page' : undefined"
                class="whitespace-nowrap inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-bold transition-colors"
                :class="i.active ? 'bg-brand text-white' : 'text-base-content/80 hover:text-base-content hover:bg-base-content/5'">
                <svg class="size-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" :d="ICONS[i.key]" /></svg>
                <!-- Con todo el texto no cabe: en tablet, solo iconos; la campana, con texto solo en su página -->
                <span :class="i.key === 'notifications' && !i.active ? 'sr-only' : 'max-lg:sr-only'">{{ i.label }}</span>
            </a>
            <button type="button" :popovertarget="menuId" @click="remember"
                class="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-bold text-base-content/80 hover:text-base-content hover:bg-base-content/5 transition-colors">
                <svg class="size-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" :d="ICONS.webs" /></svg>
                <span class="max-lg:sr-only">Webs</span>
                <svg class="size-3" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" /></svg>
            </button>
        </nav>

        <!-- Móvil: barra fija abajo -->
        <nav aria-label="Principal" class="md:hidden fixed inset-x-0 bottom-0 z-40 bg-base-100/95 backdrop-blur border-t border-base-content/10 pb-[env(safe-area-inset-bottom)]">
            <ul class="flex items-stretch justify-around h-16">
                <li v-for="i in items" :key="i.key" class="flex-1">
                    <a :href="i.href" :aria-current="i.active ? 'page' : undefined"
                        class="h-full flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition-colors"
                        :class="i.active ? 'text-primary' : 'text-base-content/70'">
                        <span class="grid place-items-center h-7 w-12 rounded-full transition-colors" :class="i.active ? 'bg-primary/15' : ''">
                            <svg class="size-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" :d="ICONS[i.key]" /></svg>
                        </span>
                        {{ i.short }}
                    </a>
                </li>
                <li class="flex-1">
                    <button type="button" :popovertarget="menuId" @click="remember"
                        class="w-full h-full flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold text-base-content/70">
                        <span class="grid place-items-center h-7 w-12 rounded-full">
                            <svg class="size-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" :d="ICONS.webs" /></svg>
                        </span>
                        Webs
                    </button>
                </li>
            </ul>
        </nav>

        <!-- Las otras webs de la comunidad (un solo menú para los dos botones) -->
        <div :id="menuId" ref="menu" popover="auto" @toggle="onToggle"
            class="webs-menu w-64 rounded-box bg-base-100 shadow-xl ring-1 ring-base-content/10 p-2">
            <p class="px-2 pt-1 pb-2 text-xs font-black uppercase tracking-widest text-base-content/65">Webs de la comunidad</p>
            <a v-for="c in BRAND_CLUBS" :key="c.id" :href="c.webUrl"
                class="flex items-center gap-3 rounded-field px-2 py-2.5 hover:bg-base-content/5 transition-colors">
                <img :src="c.logo" alt="" class="size-8 object-contain" width="32" height="32" />
                <span class="flex-1 min-w-0">
                    <span class="block text-sm font-bold truncate">{{ c.name }}</span>
                    <span class="block text-xs text-base-content/65 truncate">{{ c.webUrl.replace(/^https?:\/\//, "") }}</span>
                </span>
                <svg class="size-4 text-base-content/65" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" :d="ICONS.external" /></svg>
            </a>
            <a :href="MARKET_URL" class="flex items-center gap-3 rounded-field px-2 py-2.5 hover:bg-base-content/5 transition-colors">
                <span class="size-8 shrink-0 grid place-items-center rounded-lg bg-brand text-white" aria-hidden="true">
                    <svg class="size-4.5" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" :d="ICONS.market" /></svg>
                </span>
                <span class="flex-1 min-w-0">
                    <span class="block text-sm font-bold truncate">Mercado de fichajes</span>
                    <span class="block text-xs text-base-content/65 truncate">{{ MARKET_URL.replace(/^https?:\/\//, "") }}</span>
                </span>
                <svg class="size-4 text-base-content/65" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" :d="ICONS.external" /></svg>
            </a>
        </div>
    </div>
</template>

<style scoped>
.webs-menu { position: fixed; inset: auto; margin: 0; }
.webs-menu:not(:popover-open) { display: none; }
@media (prefers-reduced-motion: no-preference) {
    .webs-menu { transition: opacity 0.15s, translate 0.15s, display 0.15s allow-discrete, overlay 0.15s allow-discrete; }
    .webs-menu:popover-open { opacity: 1; translate: 0 0; }
    @starting-style { .webs-menu:popover-open { opacity: 0; translate: 0 -4px; } }
}
</style>
