/** Los reintentos de los eventos (src/retry.ts), con un RabbitMQ de mentira */
import { describe, expect, it, vi } from "vitest"
import { FailedEvents, MqConnection, RETRY_DELAYS_MS, failedQueue, retryQueue } from "../src/index"
import { FakeBroker, FakeConnection } from "./fakeBroker"
import { eventScenarios } from "./eventScenarios"

const broker = new FakeBroker()
vi.mock("amqplib", () => ({ connect: async () => new FakeConnection(broker) }))

describe("eventos que fallan", () => eventScenarios("amqp://de-mentira"))

it("nombres y esperas de las colas (cambiarlos deja las viejas huérfanas en RabbitMQ)", () => {
    expect(RETRY_DELAYS_MS.map((ms) => retryQueue("notifier.inbox", ms))).toEqual(["notifier.inbox.retry.30s", "notifier.inbox.retry.300s", "notifier.inbox.retry.1800s"])
    expect(failedQueue("notifier.inbox")).toBe("notifier.inbox.failed")
})

it("sin conexión, los fallidos no se pueden mirar", async () => {
    const failed = new FailedEvents(new MqConnection({ url: "", name: "test" }), ["q"])
    await expect(failed.count()).rejects.toMatchObject({ name: "RpcError", code: "unavailable" })
})
