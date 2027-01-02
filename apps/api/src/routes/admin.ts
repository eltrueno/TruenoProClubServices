import { Router, json } from "express"
import { requireAdmin, requireAuth } from "../middleware/requireAdmin.js"
import { patchMember, uploadMemberImage, imageProxy, setMatchVoided } from "../controllers/admin.controller.js"
import { getPendingLinkRequests, approveLinkRequest, rejectLinkRequest } from "../controllers/linkRequest.controller.js"
import { getHiddenPlayers, searchPlayers, setPlayerHidden } from "../controllers/hiddenPlayers.controller.js"
import { getSettings, putSettings, getBot, testBotChannel } from "../controllers/adminSettings.controller.js"
import { getStatus, getWorkerHealth, getIngestHealth, syncNow, recalculate, getJob, getFailedEvents, retryFailedEvents, discardFailedEvents, listMaintenance, previewMaintenance, applyMaintenance, getTotms, getTotmSchedule, putTotmSchedule, redoTotm, getAudit, getLinkRequestHistory } from "../controllers/adminSystem.controller.js"

const router = Router()

router.use(requireAuth, requireAdmin)

// Panel admin: foto y cuenta vinculada de un miembro
router.patch("/members/:playerId", patchMember)
// Foto del jugador: la web manda el PNG ya recortado (400x450) y se sube a R2
// (solo esta ruta admite un body grande: el PNG llega en base64)
router.post("/members/:playerId/image", json({ limit: "8mb" }), uploadMemberImage)
router.post("/image-proxy", imageProxy)

// Partido nulo a mano (true / false) o vuelta al automático (null); el worker recalcula
router.put("/matches/:matchId/voided", setMatchVoided)

// Jugadores que no quieren salir en las webs, también los rivales
router.get("/hidden-players", getHiddenPlayers)
router.get("/players/search", searchPlayers)
router.put("/players/:playerId/hidden", setPlayerHidden)

// Solicitudes pendientes: de vincular un jugador y de ocultarlo
router.get("/link-requests", getPendingLinkRequests)
// Ya resueltas de un jugador (quién las aprobó o rechazó)
router.get("/link-requests/history", getLinkRequestHistory)
router.post("/link-requests/:id/approve", approveLinkRequest)
router.post("/link-requests/:id/reject", rejectLinkRequest)

// Sistema: estado del club, sincronizar / recalcular ya y registro de acciones de admin
router.get("/status", getStatus)
// Ping al worker por RPC: vivo, versión, qué tiene en la cola (alive: false si no contesta)
router.get("/worker", getWorkerHealth)
router.get("/ingest", getIngestHealth)
router.post("/sync", syncNow)
router.post("/recalculate", recalculate)
// Trabajos largos (sincronizar, recalcular, mantenimientos): cómo van
router.get("/jobs/:id", getJob)
// Eventos que han fallado todas las veces: verlos, volver a mandarlos o descartarlos
router.get("/events/failed", getFailedEvents)
router.post("/events/failed/retry", retryFailedEvents)
router.post("/events/failed/discard", discardFailedEvents)
// Mantenimientos: arreglos de partidos guardados, con vista previa antes de aplicar
router.get("/maintenance", listMaintenance)
router.post("/maintenance/:name/preview", previewMaintenance)
router.post("/maintenance/:name/apply", applyMaintenance)
// TOTM del derbi: cuándo sale, los meses publicados y rehacer uno (sin volver a anunciarlo, salvo announce: true)
router.get("/totm", getTotms)
router.get("/totm/schedule", getTotmSchedule)
router.put("/totm/schedule", putTotmSchedule)
router.post("/totm/:period/redo", redoTotm)
router.get("/audit", getAudit)

// Bot y avisos: ajustes del club (bot, worker, aviso en la web), el bot en directo y mensajes de prueba
router.get("/settings", getSettings)
router.put("/settings", putSettings)
router.get("/bot", getBot)
router.post("/bot/test", testBotChannel)

export default router
