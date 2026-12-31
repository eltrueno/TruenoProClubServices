import {
    getById,
    getLatestByMatchTypeLimit,
    getLatestByPlayer,
    getLatestLimit, getAll, getLight
} from "../services/match.service.js"
import { NextFunction, Request, Response } from "express"

/** `?view=list`: cada partido con lo justo para una lista */
const isLight = (req: Request) => req.query.view === "list"

async function getAllMatches(req: Request, res: Response, next: NextFunction) {
    try {
        const response = isLight(req) ? await getLight(1) : await getAll()
        res.json({
            status: {
                code: 200,
                message: "Ok"
            },
            response: response
        })
    } catch (err) {
        console.error(err)
        next(new Error("ERROR_GETTING_MATCHES"))
    }
}

async function getAllMatchesOrdered(req: Request, res: Response, next: NextFunction) {
    try {
        const limitFilter: number = Number(req.query.limit)
        const response = isLight(req) ? await getLight(-1, limitFilter) : await getLatestLimit(limitFilter)
        res.json({
            status: {
                code: 200,
                message: "Ok"
            },
            response: response
        })
    } catch (err) {
        console.error(err)
        next(new Error("ERROR_GETTING_MATCHES"))
    }
}

async function getMatchesByPlayer(req: Request, res: Response, next: NextFunction) {
    try {
        const limitFilter: number = Number(req.query.limit)
        const playerId: string = req.params.playerId
        if (!playerId) return next(new Error("ERROR_BAD_REQUEST"))
        // Sin partidos no es un error: lista vacía (el jugador puede existir y no haber jugado aún)
        const response = await getLatestByPlayer(playerId, limitFilter)
        res.json({
            status: {
                code: 200,
                message: "Ok"
            },
            response: response
        })
    } catch (err) {
        console.error(err)
        next(new Error("ERROR_GETTING_MATCHES"))
    }
}

async function getMatchesByTypeOrdered(req: Request, res: Response, next: NextFunction) {
    try {
        const limitFilter: number = Number(req.query.limit)
        const type: "league" | "playoff" = <"league" | "playoff">(req.params.type) ?? next(new Error("ERROR_BAD_REQUEST"))
        const response = await getLatestByMatchTypeLimit(type, limitFilter)
        res.json({
            status: {
                code: 200,
                message: "Ok"
            },
            response: response
        })
    } catch (err) {
        console.error(err)
        next(new Error("ERROR_GETTING_MATCHES"))
    }
}

async function getMatchById(req: Request, res: Response, next: NextFunction) {
    try {
        const id: number = Number(req.params.id);
        if (isNaN(id) || !Number.isInteger(id) || id <= 0) return next(new Error("ERROR_BAD_REQUEST"));
        const response = await getById(id)
        if (!response) return next(new Error("ERROR_NOT_FOUND"))
        res.json({
            status: {
                code: 200,
                message: "Ok"
            },
            response: response
        })
    } catch (err) {
        console.error(err)
        next(new Error("ERROR_GETTING_MATCHES"))
    }
}

export { getAllMatches, getAllMatchesOrdered, getMatchById, getMatchesByTypeOrdered, getMatchesByPlayer }