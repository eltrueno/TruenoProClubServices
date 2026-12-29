/**
 * Jugadores ocultos: quien no quiere salir en las webs (derecho de oposición, RGPD art. 21). Lo pide desde su
 * cuenta y lo aprueba un admin, o lo pone un admin si escribe por correo. Es global (`players.hidden`, base
 * compartida). Sus números se quedan, para que cuadren los partidos y los totales, pero sin nombre, foto ni cuenta.
 */
export const HIDDEN_PLAYER_NAME = "Jugador oculto"

type Row = Record<string, unknown>
const NAMES = ["playerName", "proName"]
/** Lo que se vacía si está */
const PERSONAL = ["imageUrl", "imageSource", "userId", "style", "look"]

const isHidden = (v: unknown, hidden: ReadonlySet<string>) =>
    !!v && typeof v === "object" && typeof (v as Row).playerId === "string" && hidden.has((v as Row).playerId as string)

/** Aplica la máscara a un JSON ya en texto. `drop`: además, fuera de las listas en las que esté */
export function maskHiddenJson(json: string, hidden: ReadonlySet<string>, { drop = false } = {}): unknown {
    return JSON.parse(json, (_key, value) => {
        if (Array.isArray(value)) return drop ? value.filter((v) => !isHidden(v, hidden)) : value
        if (!isHidden(value, hidden)) return value
        const row = value as Row
        for (const k of NAMES) if (k in row) row[k] = HIDDEN_PLAYER_NAME
        for (const k of PERSONAL) if (k in row) row[k] = null
        if ("nameHistory" in row) row.nameHistory = []
        return row
    })
}

/**
 * Lo mismo, pero sin el nombre ni la foto de los jugadores ocultos: vale para cualquier cosa con objetos que
 * lleven `playerId`, a la profundidad que sea. Sin ocultos devuelve lo mismo, sin copiarlo.
 */
export const maskHidden = <T>(value: T, hidden: ReadonlySet<string>, options?: { drop?: boolean }): T =>
    hidden.size ? (maskHiddenJson(JSON.stringify(value), hidden, options) as T) : value
