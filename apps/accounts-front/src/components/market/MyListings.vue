<script setup lang="ts">
/**
 * /mercado › Tus anuncios: lo que puedes hacer con tu cuenta según cómo la tengas.
 * - Sin sesión: entrar (con Twitch).
 * - Sin Discord conectado: conectarlo (los anuncios son de un usuario de Discord).
 * - Sin estar en el servidor de Discord: unirte.
 * - Si todo está: tus anuncios (cuándo te preguntará el bot si sigues buscando, editar, renovar,
 *   borrar) y publicar el que te falte (uno de jugador y uno de equipo, como en Discord).
 */
import { computed } from "vue"
import { SECTION_LABEL, ago, listingTitle, type MarketKind, type MarketListing } from "@/lib/market"
import type { MarketMe } from "@/lib/marketApi"

const props = defineProps<{ me: MarketMe | null; loggedIn: boolean; pending: boolean; meLoading: boolean; meError: string | null; busyId: string | null }>()
const emit = defineEmits<{ retry: []; create: [kind: MarketKind]; edit: [l: MarketListing]; renew: [l: MarketListing]; remove: [l: MarketListing] }>()

const loginHref = "/login?redirect=%2Fmercado"
const has = (k: MarketKind) => !!props.me?.listings.some((l) => l.kind === k)
const missing = computed(() => (["player", "team"] as const).filter((k) => !has(k)))
const day = (iso: string) => new Date(iso).toLocaleDateString("es-ES", { day: "numeric", month: "short" })
const soon = (iso: string) => new Date(iso).getTime() - Date.now() < 3 * 86_400_000
</script>

<template>
    <section class="rounded-box bg-base-200 shadow-md ring-1 ring-base-content/5 p-4 sm:p-5 flex flex-col gap-4" aria-labelledby="my-listings-title">
        <div class="flex flex-wrap items-center justify-between gap-3">
            <h2 id="my-listings-title" class="text-lg font-black">Tus anuncios</h2>
            <div v-if="me?.discordId && me.inGuild && missing.length" class="flex flex-wrap gap-2">
                <button v-for="k in missing" :key="k" type="button" class="btn btn-sm btn-primary gap-1.5" @click="emit('create', k)">
                    <svg class="size-4" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4.5v15m7.5-7.5h-15" /></svg>
                    {{ k === "player" ? "Anunciarme como jugador" : "Anunciar mi equipo" }}
                </button>
            </div>
        </div>

        <!-- Qué falta para poder publicar desde aquí -->
        <div v-if="pending || meLoading" class="skeleton h-16 rounded-box"></div>
        <div v-else-if="!loggedIn" class="flex flex-wrap items-center justify-between gap-3 rounded-field bg-base-100/60 dark:bg-base-300/50 p-3 sm:p-4">
            <p class="text-sm">Entra con tu cuenta para publicar, editar y renovar tus anuncios desde aquí, y salir como <span class="text-success font-semibold">verificado</span>.</p>
            <a :href="loginHref" class="btn btn-sm btn-primary">Entrar con Twitch</a>
        </div>
        <div v-else-if="!me" role="alert" class="flex flex-wrap items-center justify-between gap-3 rounded-field bg-warning/10 ring-1 ring-warning/30 p-3 sm:p-4">
            <p class="text-sm">{{ meError ?? "No se han podido cargar tus anuncios." }}</p>
            <button type="button" class="btn btn-sm" @click="emit('retry')">Reintentar</button>
        </div>
        <div v-else-if="!me.discordId" class="flex flex-wrap items-center justify-between gap-3 rounded-field bg-base-100/60 dark:bg-base-300/50 p-3 sm:p-4">
            <p class="text-sm">Los anuncios son de tu usuario de Discord: conecta tu Discord a la cuenta para tenerlos aquí.</p>
            <a href="/#conexiones-card" class="btn btn-sm btn-primary">Conectar Discord</a>
        </div>
        <div v-else-if="!me.inGuild" class="flex flex-wrap items-center justify-between gap-3 rounded-field bg-base-100/60 dark:bg-base-300/50 p-3 sm:p-4">
            <p class="text-sm">Para publicar tienes que estar en el Discord de la comunidad (allí es donde sale tu anuncio y te escriben).</p>
            <a v-if="me.discordInvite" :href="me.discordInvite" target="_blank" rel="noopener" class="btn btn-sm btn-primary">Unirme al Discord</a>
        </div>

        <!-- Los tuyos -->
        <p v-else-if="!me.listings.length" class="text-sm text-base-content/70">Aún no tienes ninguno. Publica el tuyo y saldrá en el Discord con tu usuario.</p>
        <ul v-else class="grid grid-cols-1 md:grid-cols-2 gap-3">
            <li v-for="l in me.listings" :key="l.id" class="rounded-field bg-base-100/60 dark:bg-base-300/50 p-3 sm:p-4 flex flex-col gap-3">
                <div class="flex items-start justify-between gap-2">
                    <div class="min-w-0">
                        <p class="text-[0.65rem] uppercase tracking-widest font-black text-base-content/55">{{ l.kind === "player" ? "Jugador" : "Equipo" }} · {{ SECTION_LABEL[l.section] }}</p>
                        <p class="font-black truncate">{{ listingTitle(l) }}<span v-if="l.verified" class="text-success" title="Verificado"> ✓</span></p>
                        <p class="text-xs text-base-content/70">
                            Renovado {{ ago(l.renewedAt) }} ·
                            <span :class="soon(l.askAt) ? 'text-warning font-semibold' : ''">te preguntará si sigues buscando el {{ day(l.askAt) }}</span>
                        </p>
                    </div>
                    <a v-if="l.discordUrl" :href="l.discordUrl" target="_blank" rel="noopener" class="btn btn-xs btn-ghost shrink-0">Ver en Discord</a>
                </div>
                <div class="flex flex-wrap gap-2">
                    <button type="button" class="btn btn-sm" :disabled="busyId === l.id" @click="emit('edit', l)">Editar</button>
                    <button type="button" class="btn btn-sm" :disabled="busyId === l.id" title="Reinicia la caducidad, como «Sigo buscando» en Discord" @click="emit('renew', l)">
                        <span v-if="busyId === l.id" class="loading loading-spinner loading-xs"></span>Sigo buscando
                    </button>
                    <button type="button" class="btn btn-sm btn-ghost text-error ml-auto" :disabled="busyId === l.id" @click="emit('remove', l)">Borrar</button>
                </div>
            </li>
        </ul>
    </section>
</template>
