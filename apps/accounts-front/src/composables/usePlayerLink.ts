import { computed, ref, shallowRef } from "vue"
import type { IClubMember, ILinkRequest, IMyVisibility } from "@trueno-proclub-services/shared"
import { CLUBS, type ClubLink } from "@/config/site"
import { ApiError, clubApi } from "@/lib/api"

/** Un jugador y los clubes en los que ha jugado */
export interface RosterPlayer { member: IClubMember; clubs: ClubLink[] }

const ERRORS: Record<string, string> = {
    ALREADY_LINKED: "Tu cuenta ya está vinculada a un jugador",
    PLAYER_TAKEN: "Ese jugador ya tiene una cuenta vinculada. Si eres tú, habla con un admin",
    ERROR_NOT_FOUND: "Ese jugador ya no existe",
}

/** Primer api que responda (la información compartida es la misma en todos) */
async function firstAvailable<T>(fn: (club: ClubLink) => Promise<T>): Promise<T> {
    let lastError: unknown
    for (const club of CLUBS) {
        try { return await fn(club) } catch (e) { lastError = e }
    }
    throw lastError
}

/**
 * El vínculo de la cuenta con su jugador (una cuenta = un EA ID): si lo hay, si está pedido, y pedirlo o
 * retirarlo. El vínculo y las solicitudes son de la base compartida, así que vale el api de cualquier club; la
 * plantilla de cada uno dice dónde juega. Lo usan «Mi jugador» y la bienvenida.
 */
export function usePlayerLink() {
    const state = ref<"loading" | "error" | "ready">("loading")
    /** mi jugador en cada club en el que ha jugado */
    const mine = shallowRef<{ club: ClubLink; member: IClubMember }[]>([])
    const linked = computed(() => mine.value[0]?.member ?? null)
    const request = ref<ILinkRequest | null>(null)
    /** Si no sale en las webs, o lo ha pedido (null: aún no se sabe). Lo carga y lo cambia HidePlayerRow */
    const visibility = ref<IMyVisibility | null>(null)
    const busy = ref(false)
    const errorText = ref("")

    async function load() {
        const results = await Promise.allSettled(CLUBS.map((c) => clubApi(c).mine()))
        const found = results.flatMap((r, i) => (r.status === "fulfilled" && r.value ? [{ club: CLUBS[i]!, member: r.value }] : []))
        if (results.every((r) => r.status === "rejected")) { state.value = "error"; return }
        const pending = found.length ? null : await firstAvailable((c) => clubApi(c).myLinkRequest()).catch(() => null)
        mine.value = found
        request.value = pending
        state.value = "ready"
    }

    /** Los jugadores de todos los clubes, una sola vez cada uno; los que han jugado hace menos, primero. Falla si no responde ninguno */
    async function roster(): Promise<RosterPlayer[]> {
        const results = await Promise.allSettled(CLUBS.map((c) => clubApi(c).members()))
        if (results.every((r) => r.status === "rejected")) throw new Error("ROSTER_UNAVAILABLE")
        const byId = new Map<string, RosterPlayer>()
        results.forEach((r, i) => {
            if (r.status !== "fulfilled") return
            for (const m of r.value) {
                const entry = byId.get(m.playerId)
                if (!entry) { byId.set(m.playerId, { member: m, clubs: [CLUBS[i]!] }); continue }
                entry.clubs.push(CLUBS[i]!)
                if ((m.lastSeenAt ?? 0) > (entry.member.lastSeenAt ?? 0)) entry.member = m
            }
        })
        return [...byId.values()].sort((a, b) => (b.member.lastSeenAt ?? 0) - (a.member.lastSeenAt ?? 0))
    }

    async function run(action: () => Promise<void>, fallback: string): Promise<boolean> {
        if (busy.value) return false
        busy.value = true
        errorText.value = ""
        try {
            await action()
            return true
        } catch (e) {
            errorText.value = ERRORS[e instanceof ApiError ? e.code : ""] ?? fallback
            return false
        } finally {
            busy.value = false
        }
    }
    /** La solicitud se crea en el api de un club donde aparece el jugador (lo valida su plantilla) */
    const requestLink = (p: RosterPlayer) =>
        run(async () => { request.value = await clubApi(p.clubs[0]!).requestLink(p.member.playerId) }, "No se ha podido enviar la solicitud")
    const cancelRequest = () =>
        run(async () => { await firstAvailable((c) => clubApi(c).cancelLinkRequest()); request.value = null }, "No se ha podido cancelar la solicitud")

    return { state, mine, linked, request, visibility, busy, errorText, load, roster, requestLink, cancelRequest }
}
