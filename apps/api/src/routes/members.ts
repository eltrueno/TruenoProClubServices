import { Router } from "express"
import { getAllMembers, getMemberProfileById, getAllPlayerStats, getAllPlayerStatsByType, getMyMember, getMyIdentity, unlinkMyIdentity, getPlayersByUsers, getMyAchievements } from "../controllers/clubMember.controller.js"
import { getMyStyle, setMyStyle } from "../controllers/playerStyle.controller.js"
import { getMySteps, markMyStep } from "../controllers/firstSteps.controller.js"
import { getMyVisibility, setMyVisibility } from "../controllers/hiddenPlayers.controller.js"
import { requireAuth } from "../middleware/requireAdmin.js"
import { getMyLinkRequest, createMyLinkRequest, cancelMyLinkRequest } from "../controllers/linkRequest.controller.js"

const router = Router()

router.get("/", getAllMembers)
router.get("/stats/:type", getAllPlayerStatsByType)
router.get("/stats", getAllPlayerStats)
// Jugador vinculado a una o varias cuentas (?ids=a,b). Público: los miembros ya traen su userId
router.get("/by-user", getPlayersByUsers)

// Jugador vinculado a la cuenta con sesión (cookie de auth.casemuro.stream)
router.get("/me", requireAuth, getMyMember)
// EA ID vinculado a la cuenta aunque no juegue en este club (la vinculación es global)
router.get("/me/identity", requireAuth, getMyIdentity)
// La cuenta suelta su jugador (accounts lo llama antes de borrar la cuenta)
router.delete("/me/identity", requireAuth, unlinkMyIdentity)
// Logros de cuenta y puntos (de cuenta y de cada club) de la cuenta con sesión
router.get("/me/achievements", requireAuth, getMyAchievements)
// El marco, el fondo y el título de mi jugador (comunes a todos los clubes)
router.get("/me/style", requireAuth, getMyStyle)
router.patch("/me/style", requireAuth, setMyStyle)
// Los primeros pasos de la cuenta (dan un logro al completarlos)
router.get("/me/steps", requireAuth, getMySteps)
router.post("/me/steps", requireAuth, markMyStep)
// Solicitud de vinculacion cuenta <-> jugador (la aprueba un admin)
router.get("/me/link-request", requireAuth, getMyLinkRequest)
router.post("/me/link-request", requireAuth, createMyLinkRequest)
router.delete("/me/link-request", requireAuth, cancelMyLinkRequest)
// Que mi jugador no salga en las webs: se pide (lo aprueba un admin); volver a salir es inmediato
router.get("/me/visibility", requireAuth, getMyVisibility)
router.put("/me/visibility", requireAuth, setMyVisibility)

router.get("/:playerId", getMemberProfileById)

export default router
