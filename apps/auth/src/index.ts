import "dotenv/config"
import express from "express"
import cors from "cors"
import { toNodeHandler } from "better-auth/node"
import { connectToDatabase, db } from "./db/index.js"
import { ensureAuthIndexes } from "./db/indexes.js"
import { createRequireAuth, requireRole } from "./middleware/requireAuth.js"
import twitchRoutes from "./routes/twitchRoutes.js"
import { twitchService } from "./services/twitchService.js"
import { startTwitchSyncJob } from "./services/twitchSyncJob.js"
import { initTokenCrypto } from "./services/tokenCrypto.js"
import { createAuth, User } from "@trueno-proclub-services/auth"
import publicRoutes from "./routes/publicRoutes.js"
import adminRoutes from "./routes/adminRoutes.js"
import externalRoutes from "./routes/externalRoutes.js"
import discordRoutes from "./routes/discordRoutes.js"
import { discordService, isDiscordEnabled } from "./services/discordService.js"
import { requireApiToken } from "./middleware/requireApiToken.js"
import { apiTokenService } from "./services/apiTokenService.js"
import { createDevRoutes, isDevLoginEnabled } from "./routes/devRoutes.js"
import { UserRole } from "@trueno-proclub-services/shared"
import pushRoutes from "./routes/pushRoutes.js"
import notifyRoutes from "./routes/notifyRoutes.js"
import { notifyPrefsService } from "./services/notifyPrefsService.js"
import { isPushEnabled, pushService } from "./services/pushService.js"

const app = express()
export const auth = createAuth(db, {
  // Cada inicio de sesión refresca follow/sub/rol (antes solo se hacía el primero)
  onSignIn: async (user: User) => {
    if (!user.twitchId) return // usuarios sin Twitch (los de prueba de dev:local)
    const result = await twitchService.syncTwitchData(user)
    if (!result.ok) console.warn(`[auth] Twitch sync al iniciar sesión (${user.id}): ${result.error.code}`)
  },
  // Al leer la sesión, si los datos de Twitch son viejos se refrescan en segundo plano.
  // Esta petición devuelve los de antes; la siguiente ya trae los nuevos.
  onSessionRead: (user: User) => {
    if (!twitchService.isStale(user)) return
    twitchService.syncTwitchData(user).catch((err) => console.error("[auth] Twitch sync en segundo plano:", err))
  },
  // Al vincular Discord se apunta el nombre de usuario (el id ya lo pone packages/auth)
  onDiscordLinked: (userId, account) => discordService.completeLink(userId, account),
  // Sus dispositivos con push y qué notificaciones quiere se van con la cuenta (las notificaciones
  // guardadas caducan solas, ver NOTIFICATIONS_TTL_DAYS)
  onUserDeleted: async (userId) => { await pushService.removeUser(userId); await notifyPrefsService.removeUser(userId) },
})

const requireAuth = createRequireAuth(auth)

// "a, b" también vale: sin quitar espacios, " b" no coincidiría con ningún origen
const ALLOWED_ORIGINS = process.env.ALLOWED_ORIGINS?.split(",").map((s) => s.trim()).filter(Boolean) ?? [];

const DEVMODE = process.env.DEVMODE === "true";

app.set("trust proxy", true)
app.use(cors({
  origin: DEVMODE ? true : ALLOWED_ORIGINS,
  credentials: true,
}));

if (DEVMODE) {
  console.warn("### DEVMODE ACTIVATED ###");
}

// Better Auth handles everything under /api/auth/*
app.all("/api/auth/*", toNodeHandler(auth))

// Public routes (unauthenticated)
app.use("/api/public", publicRoutes)

// Custom API routes protected by middleware
app.use("/api/twitch", requireAuth, twitchRoutes)

// Discord vinculado a la cuenta (estado y desvincular; vincular va por Better Auth)
app.use("/api/discord", requireAuth, discordRoutes)

// Notificaciones push de la cuenta (activar en este navegador, dispositivos, prueba)
app.use("/api/push", requireAuth, express.json({ limit: "8kb" }), pushRoutes)
// Qué notificaciones quiero y dónde (campana y push)
app.use("/api/notify", requireAuth, express.json({ limit: "4kb" }), notifyRoutes)

// Admin routes (session + admin role)
app.use("/api/admin", requireAuth, requireRole(UserRole.admin), express.json(), adminRoutes)

// Servicios externos con token de API (de servidor a servidor, ver docs/AUTH.md)
app.use("/api/v1", requireApiToken, externalRoutes)

// Login de desarrollo (usuarios de prueba sin Twitch): solo en local, ver routes/devRoutes.ts
if (isDevLoginEnabled()) {
  console.warn("### DEV LOGIN ACTIVADO: /api/dev/login crea sesiones sin Twitch (solo local) ###")
  app.use("/api/dev", createDevRoutes(auth))
}

app.get("/health", (_, res) => {
  res.json({ status: "ok" })
})

const PORT = process.env.PORT || 3001

async function start() {
  try {
    await connectToDatabase()
    console.log("Connected to MongoDB")

    // Clave para leer/guardar los tokens de Twitch cifrados igual que Better Auth
    await initTokenCrypto(auth)
    await ensureAuthIndexes()
    await apiTokenService.ensureIndexes()
    await pushService.ensureIndexes()

    app.listen(PORT, () => {
      console.log(`Auth service ready at http://localhost:${PORT}`)
      console.log(isDiscordEnabled() ? "Discord linking: enabled" : "Discord linking: disabled (DISCORD_CLIENT_ID / DISCORD_CLIENT_SECRET not set)")
      console.log(isPushEnabled() ? "Push notifications: enabled" : "Push notifications: disabled (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY not set)")
    })
    startTwitchSyncJob()
  } catch (error) {
    console.error("Failed to start auth service:", error)
    process.exit(1)
  }
}

start()
