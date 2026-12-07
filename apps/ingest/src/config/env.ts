import dotenv from "dotenv"
dotenv.config()

/** El club de EA y su plataforma (los mismos que el worker de ese club) */
export const CLUBID: number = Number(process.env.CLUBID) || 290776
export const PLATFORM: string = String(process.env.PLATFORM || "common-gen5")
/** Cada cuánto se pregunta a EA (s). `WORKER_INTERVAL` es el nombre de antes (cuando lo hacía el worker) */
export const INTERVAL_SEC: number = Number(process.env.INGEST_INTERVAL || process.env.WORKER_INTERVAL) || 300
