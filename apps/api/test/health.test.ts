/** GET /health (lo mira la página de estado): público, sin nada interno, y contesta aunque la base no */
import { afterAll, beforeAll, expect, it, vi } from "vitest"
import type { AddressInfo } from "node:net"
import express from "express"
import { MongoMemoryServer } from "mongodb-memory-server"
import mongoose from "mongoose"

const mongod = await MongoMemoryServer.create()
process.env.CLUBID = "233"
const { WorkerStatusModel } = await import("@trueno-proclub-services/shared/models")
const { getHealth } = await import("../src/controllers/health.controller.js")
const server = express().get("/health", getHealth).listen(0)
const ask = async () => {
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/health`)
    return { code: res.status, body: (await res.json()).response }
}

beforeAll(async () => { await mongoose.connect(mongod.getUri(), { dbName: "api_health_test" }) })
afterAll(async () => { server.close(); await mongoose.disconnect(); await mongod.stop() })

it("dice cuándo se preguntó a EA, sin contar por qué falló", async () => {
    expect(await ask()).toEqual({ code: 200, body: { clubId: 233, db: true, sync: null } })
    const at = new Date()
    await WorkerStatusModel.create({ _id: "worker", clubId: 233, lastSyncAt: at, lastSyncOk: false, lastSyncError: "secreto", intervalSec: 300 })
    expect(await ask()).toEqual({ code: 200, body: { clubId: 233, db: true, sync: { at: at.toISOString(), ok: false, intervalSec: 300 } } })
})

it("sin base contesta al momento con un 503", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    await mongoose.disconnect()
    const started = Date.now()
    expect(await ask()).toEqual({ code: 503, body: { clubId: 233, db: false, sync: null } })
    expect(Date.now() - started).toBeLessThan(1000)
})
