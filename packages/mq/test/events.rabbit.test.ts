/**
 * Lo mismo que events.test.ts contra un RabbitMQ de verdad. Solo si hay RABBITMQ_TEST_URL (en GitHub lo
 * levanta checks.yml). Crea y borra sus propias colas; no lo apuntes al de producción.
 */
import { describe } from "vitest"
import { eventScenarios } from "./eventScenarios"

const url = process.env.RABBITMQ_TEST_URL
describe.skipIf(!url)("eventos que fallan (RabbitMQ de verdad)", () => eventScenarios(url ?? ""))
