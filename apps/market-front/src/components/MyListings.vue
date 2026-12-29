<script setup lang="ts">
/**
 * Tus anuncios: lo que puedes hacer con tu cuenta según cómo la tengas.
 * - Sin sesión: entrar (con Twitch).
 * - Sin Discord conectado: conectarlo (los anuncios son de un usuario de Discord).
 * - Sin estar en el servidor de Discord: unirte.
 * - Si todo está: tus anuncios (cuándo te preguntará el bot si sigues buscando, editar, renovar,
 *   borrar) y publicar el que te falte (uno de jugador y uno de equipo, como en Discord).
 */
import { computed } from "vue"
import { ACCOUNTS_URL, LOGIN_URL } from "../config/site"
import { listingTitle, type MarketKind, type MarketListing } from "../lib/market"
import type { MarketMe } from "../lib/marketApi"
import MarketDates from "./MarketDates.vue"

const props = defineProps<{ me: MarketMe | null; loggedIn: boolean; pending: boolean; meLoading: boolean; meError: string | null; busyId: string | null }>()
const emit = defineEmits<{ retry: []; create: [kind: MarketKind]; edit: [l: MarketListing]; renew: [l: MarketListing]; remove: [l: MarketListing] }>()

const has = (k: MarketKind) => !!props.me?.listings.some((l) => l.kind === k)
const missing = computed(() => (["player", "team"] as const).filter((k) => !has(k)))
const day = (iso: string) => new Date(iso).toLocaleDateString("es-ES", { day: "numeric", month: "short" })
const soon = (iso: string) => new Date(iso).getTime() - Date.now() < 3 * 86_400_000
</script>

<template>
    <section class="border-t border-base-content/10 pt-4 flex flex-col gap-3" aria-labelledby="my-listings-title">
        <h2 id="my-listings-title" class="text-xs font-black uppercase tracking-widest text-base-content/75">Tus anuncios</h2>

        <!-- Qué falta para poder publicar desde aquí -->
        <div v-if="pending || meLoading" class="skeleton h-16 rounded-box"></div>
        <div v-else-if="!loggedIn" class="flex flex-wrap items-center justify-between gap-3 rounded-field bg-base-100/60 dark:bg-base-300/50 p-3 sm:p-4">
            <p class="text-sm">Entra con tu cuenta para publicar, editar y renovar tus anuncios desde aquí, y salir como <span class="text-success font-semibold">verificado</span>.</p>
            <a :href="LOGIN_URL" class="btn btn-sm btn-primary">Entrar con Twitch</a>
        </div>
        <div v-else-if="!me" role="alert" class="flex flex-wrap items-center justify-between gap-3 rounded-field bg-warning/10 ring-1 ring-warning/30 p-3 sm:p-4">
            <p class="text-sm">{{ meError ?? "No se han podido cargar tus anuncios." }}</p>
            <button type="button" class="btn btn-sm" @click="emit('retry')">Reintentar</button>
        </div>
        <div v-else-if="!me.discordId" class="flex flex-wrap items-center justify-between gap-3 rounded-field bg-base-100/60 dark:bg-base-300/50 p-3 sm:p-4">
            <p class="text-sm">Los anuncios son de tu usuario de Discord: conecta tu Discord a la cuenta para tenerlos aquí.</p>
            <a :href="`${ACCOUNTS_URL}/#conexiones-card`" class="btn btn-sm btn-primary">Conectar Discord</a>
        </div>
        <div v-else-if="!me.inGuild" class="flex flex-wrap items-center justify-between gap-3 rounded-field bg-base-100/60 dark:bg-base-300/50 p-3 sm:p-4">
            <p class="text-sm">Para publicar tienes que estar en el Discord de la comunidad (allí es donde sale tu anuncio y te escriben).</p>
            <a v-if="me.discordInvite" :href="me.discordInvite" target="_blank" rel="noopener" class="btn btn-sm btn-primary">Unirme al Discord</a>
        </div>

        <!-- Los tuyos y, en el hueco del que falte, publicarlo -->
        <ul v-else class="grid grid-cols-1 lg:grid-cols-2 gap-2 sm:gap-3">
            <li v-for="l in me.listings" :key="l.id" class="rounded-field bg-base-100/60 dark:bg-base-300/50 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4">
                <div class="min-w-0">
                    <p class="flex items-center gap-2 min-w-0">
                        <span class="font-black truncate">{{ listingTitle(l) }}</span>
                        <span v-if="l.verified" class="text-success" title="Verificado">✓</span>
                        <span class="badge badge-xs font-bold shrink-0 bg-base-300 border-0 text-base-content/80">{{ l.kind === "player" ? "Jugador" : "Equipo" }}</span>
                    </p>
                    <MarketDates :listing="l" />
                    <p class="text-xs" :class="soon(l.askAt) ? 'text-warning font-semibold' : 'text-base-content/70'">El {{ day(l.askAt) }} te preguntará si sigues buscando</p>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                    <button type="button" class="btn btn-sm" :disabled="busyId === l.id" title="Reinicia la caducidad, como «Sigo buscando» en Discord" @click="emit('renew', l)">
                        <span v-if="busyId === l.id" class="loading loading-spinner loading-xs"></span>Sigo buscando
                    </button>
                    <button type="button" class="btn btn-sm" :disabled="busyId === l.id" @click="emit('edit', l)">Editar</button>
                    <button type="button" class="btn btn-sm btn-square btn-ghost text-error max-sm:ml-auto" :disabled="busyId === l.id" title="Borrar" :aria-label="`Borrar el anuncio de ${listingTitle(l)}`" @click="emit('remove', l)">
                        <svg class="size-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" /></svg>
                    </button>
                </div>
            </li>
            <li v-for="k in missing" :key="k">
                <button type="button" class="slot-btn w-full h-full min-h-14 rounded-field border border-dashed border-base-content/25 px-3 py-2.5 flex items-center gap-3 text-left cursor-pointer transition-colors hover:border-primary hover:bg-primary/10" @click="emit('create', k)">
                    <span class="size-9 shrink-0 rounded-full bg-brand text-white grid place-items-center" aria-hidden="true">
                        <svg class="size-5" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4.5v15m7.5-7.5h-15" /></svg>
                    </span>
                    <span class="min-w-0">
                        <span class="block font-bold text-sm">{{ k === "player" ? "Anunciarme como jugador" : "Anunciar mi equipo" }}</span>
                        <span class="block text-xs text-base-content/70">{{ k === "player" ? "Para que te encuentren los equipos" : "Para encontrar los jugadores que os faltan" }}</span>
                    </span>
                </button>
            </li>
        </ul>
    </section>
</template>
