/** Índices de las colecciones de Better Auth y la búsqueda de cuentas del panel, contra un Mongo en memoria */
import { afterAll, beforeAll, expect, it } from "vitest"
import type { AddressInfo } from "node:net"
import express from "express"
import { MongoMemoryServer } from "mongodb-memory-server"

const mongod = await MongoMemoryServer.create()
process.env.MONGODB_URI = mongod.getUri()
process.env.DBNAME = "authperf"

const { connectToDatabase, db } = await import("../src/db/index.js")
const { ensureAuthIndexes } = await import("../src/db/indexes.js")
const { default: adminRoutes } = await import("../src/routes/adminRoutes.js")

const server = express().use(adminRoutes).listen(0)
const search = async (q: string) => {
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/users?q=${encodeURIComponent(q)}`)
    return ((await res.json()) as { data: { name: string }[] }).data.map((u) => u.name)
}

beforeAll(async () => { await connectToDatabase() })
afterAll(async () => { server.close(); await mongod.stop() })

it("los índices se crean aunque haya repetidos, y repetirlo no rompe nada", async () => {
    await db.collection("session").insertMany([{ token: "a", userId: "1" }, { token: "a", userId: "1" }])
    await ensureAuthIndexes()
    await ensureAuthIndexes()
    const plan = await db.collection("session").find({ token: "a" }).explain()
    expect(JSON.stringify(plan.queryPlanner.winningPlan)).toContain("token_1")
    expect((await db.collection("account").indexes()).length).toBe(3)
    // Las caducadas (con su IP) las borra Mongo solo
    expect((await db.collection("session").indexes()).find((i) => i.key.expiresAt)).toMatchObject({ expireAfterSeconds: 0 })
})

it("la búsqueda del panel mira el nombre y el de Discord, y no interpreta expresiones", async () => {
    await db.collection("user").insertMany([{ name: "Ana", discordName: "truenito" }, { name: "Trueno" }, { name: "Luis" }])
    expect(await search("TRUEN")).toEqual(["Ana", "Trueno"])
    expect(await search(".*")).toEqual([])
    expect(await search("")).toHaveLength(3)
})
