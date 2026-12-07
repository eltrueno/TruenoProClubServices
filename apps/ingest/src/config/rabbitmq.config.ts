import { MqConnection } from "@trueno-proclub-services/mq"
import dotenv from "dotenv"
dotenv.config()

/** Conexión del ingest a RabbitMQ (la común de packages/mq): publica eventos y atiende su RPC */
export const createMqConnection = () => new MqConnection({ url: process.env.RABBITMQ_URL || "amqp://localhost", name: "ingest" })
