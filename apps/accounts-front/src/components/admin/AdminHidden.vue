<script setup lang="ts">
/**
 * Ocultar a alguien que no está en la plantilla (un rival que lo pide por correo): se busca por su nombre exacto en
 * los partidos de todos los clubes. Debajo, los que ya están ocultos así. A los de la plantilla, en su ventana.
 */
import { ref } from "vue"
import type { IFoundPlayer, IHiddenPlayer } from "@trueno-proclub-services/shared"
import { CLUBS, type ClubLink } from "@/config/site"
import { clubApi } from "@/lib/api"
import { toast } from "@/lib/toast"

const props = defineProps<{ outsiders: IHiddenPlayer[] }>()
const emit = defineEmits<{ changed: [] }>()

type Found = IFoundPlayer & { club: ClubLink }
const name = ref("")
const found = ref<Found[] | null>(null)
const busy = ref(false)

async function search() {
    if (!name.value.trim() || busy.value) return
    busy.value = true
    const perClub = await Promise.allSettled(CLUBS.map(async (club) => (await clubApi(club).admin.searchPlayers(name.value.trim())).map((p) => ({ ...p, club }))))
    busy.value = false
    if (perClub.every((r) => r.status === "rejected")) return toast("No se ha podido buscar", "error")
    const byId = new Map<string, Found>()
    for (const p of perClub.flatMap((r) => (r.status === "fulfilled" ? r.value : []))) {
        const seen = byId.get(p.playerId)
        byId.set(p.playerId, seen ? { ...seen, games: seen.games + p.games } : p)
    }
    found.value = [...byId.values()]
}

async function set(playerId: string, playerName: string, hidden: boolean, clubs: ClubLink[]) {
    busy.value = true
    // El api que no lo ha visto nunca responde que no existe: se prueba con el siguiente
    for (const club of clubs) {
        const ok = await clubApi(club).admin.setHidden(playerId, hidden).then(() => true, () => false)
        if (!ok) continue
        toast(`${playerName}: ${hidden ? "ya no sale en las webs" : "vuelve a salir en las webs"}`)
        found.value = null
        name.value = ""
        busy.value = false
        return emit("changed")
    }
    busy.value = false
    toast(`${playerName}: no se ha podido cambiar`, "error")
}
</script>

<template>
    <details class="mt-4 rounded-box bg-base-200" :open="props.outsiders.length > 0 || undefined">
        <summary class="cursor-pointer px-4 py-3 text-sm font-bold">Ocultar a un rival<span v-if="props.outsiders.length" class="badge badge-sm badge-ghost ml-2">{{ props.outsiders.length }}</span></summary>
        <div class="px-4 pb-4">
            <p class="text-sm text-base-content/75">Para quien ha jugado contra un club y pide no salir. A los de la plantilla, desde su ventana.</p>
            <form class="mt-3 flex flex-wrap gap-2" @submit.prevent="search">
                <input v-model="name" type="search" required maxlength="60" class="input input-sm flex-1 min-w-48 sm:max-w-72" aria-label="Nombre exacto en EA" placeholder="Nombre exacto en EA" />
                <button class="btn btn-sm" :disabled="busy">Buscar</button>
            </form>
            <p v-if="found && !found.length" role="status" class="mt-3 text-sm">Nadie con ese nombre en los partidos.</p>
            <ul v-if="found?.length" class="mt-3 divide-y divide-base-content/10">
                <li v-for="p in found" :key="p.playerId" class="flex items-center justify-between gap-3 py-2 text-sm">
                    <span class="min-w-0 truncate"><b>{{ p.playerName }}</b> <span class="text-base-content/75">· {{ p.games }} {{ p.games === 1 ? "partido" : "partidos" }}</span></span>
                    <span v-if="p.hidden" class="text-base-content/75">Ya está oculto</span>
                    <button v-else type="button" class="btn btn-xs btn-primary" :disabled="busy" @click="set(p.playerId, p.playerName, true, [p.club])">Ocultar</button>
                </li>
            </ul>
            <template v-if="props.outsiders.length">
                <p class="mt-4 text-xs font-black uppercase tracking-wider text-base-content/75">Ocultos</p>
                <ul class="mt-1 divide-y divide-base-content/10">
                    <li v-for="p in props.outsiders" :key="p.playerId" class="flex items-center justify-between gap-3 py-2 text-sm">
                        <span class="min-w-0 truncate"><b>{{ p.playerName }}</b> <span class="text-base-content/75">· desde el {{ new Date(p.hiddenAt).toLocaleDateString("es-ES") }}</span></span>
                        <button type="button" class="btn btn-xs btn-ghost" :disabled="busy" @click="set(p.playerId, p.playerName, false, CLUBS)">Volver a mostrar</button>
                    </li>
                </ul>
            </template>
        </div>
    </details>
</template>
