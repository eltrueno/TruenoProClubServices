import type { NextFunction, Request, Response } from "express"
import { maskHiddenJson } from "@trueno-proclub-services/shared"
import { hiddenPlayerIds } from "@trueno-proclub-services/shared/models"

/** Donde salen tal cual: el panel y lo de la propia cuenta */
const AS_IS = /^\/(admin|members\/me)(\/|$)/
/** Listas de jugadores: ahí ni aparecen (en un partido o un equipo de la semana sí, sin nombre) */
const LISTS = /^\/(members|ranking|styles)(\/|$)/

/**
 * Quita el nombre, la foto y la cuenta de los jugadores ocultos de todo lo que sale en JSON. Va una sola vez,
 * delante de las rutas, para que una nueva no se lo pueda saltar. Las imágenes y páginas de compartir no son
 * JSON: lo hace routes/share.
 */
export async function hidePlayers(req: Request, res: Response, next: NextFunction) {
    if (AS_IS.test(req.path)) return next()
    const hidden = await hiddenPlayerIds()
    if (!hidden.size) return next()
    const drop = LISTS.test(req.path)
    const json = res.json.bind(res)
    res.json = (body) => {
        const text = JSON.stringify(body)
        // Lo normal es que no salga ninguno: entonces va tal cual, sin leerlo otra vez
        if (text === undefined || ![...hidden].some((id) => text.includes(`"${id}"`))) return json(body)
        return json(maskHiddenJson(text, hidden, { drop }))
    }
    next()
}
