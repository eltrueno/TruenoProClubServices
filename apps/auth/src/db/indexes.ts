import { db } from "./index.js"

/**
 * Índices de las colecciones de Better Auth, que no crea ninguno: la sesión se busca por su token en
 * cada página. Sin `unique` a propósito: si en la base hubiera algún repetido, no se podrían crear.
 * Nunca tumba el arranque: sin ellos todo funciona, solo que más despacio.
 */
const INDEXES: Record<string, Record<string, 1>[]> = {
    session: [{ token: 1 }, { userId: 1 }],
    account: [{ userId: 1 }, { providerId: 1, accountId: 1 }],
    user: [{ email: 1 }, { discordId: 1 }, { twitchId: 1 }],
    verification: [{ identifier: 1 }],
}

export async function ensureAuthIndexes(): Promise<void> {
    await Promise.all(Object.entries(INDEXES).flatMap(([name, keys]) => keys.map((key) =>
        db.collection(name).createIndex(key).catch((e: unknown) =>
            console.warn(`[auth] No se ha podido crear el índice de ${name}:`, e instanceof Error ? e.message : e)))))
    // Las sesiones guardan la IP y el navegador. Better Auth solo borra una caducada si vuelve su misma cookie:
    // sin esto, las demás se quedaban para siempre
    await db.collection("session").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }).catch((e: unknown) =>
        console.warn("[auth] No se han podido borrar solas las sesiones caducadas:", e instanceof Error ? e.message : e))
}
