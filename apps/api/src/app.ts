import express, { Express } from "express";
import cors from "cors";
import bodyParser from "body-parser";
import errorHandler from "./middleware/errorHandler.js";
import database from "./database/mongo.js"
import { migrateToSharedIdentity } from "./services/identityMigration.service.js"
import { startOrphanLinkSweep } from "./services/identityCleanup.service.js"
import { initEvents } from "./services/events.service.js"

const app: Express = express();

const DEVMODE = process.env.DEVMODE === "true"
const ALLOWED_ORIGINS = process.env.ALLOWED_ORIGINS?.split(",").map(s => s.trim()).filter(Boolean) ?? ["https://city.casemuro.stream"]
const PORT = Number(process.env.PORT || 80)

// Límite por defecto (100kb) en todo menos la subida de fotos del admin, que lleva su propio parser de 8mb
const jsonParser = bodyParser.json()
const isImageUpload = (path: string) => /^\/admin\/members\/[^/]+\/image$/.test(path)
app.use((req, res, next) => (isImageUpload(req.path) ? next() : jsonParser(req, res, next)))
app.use(bodyParser.urlencoded({ extended: true }));

if (DEVMODE) console.warn("### DEVMODE ACTIVATED ###")

// credentials: la cookie de sesión de auth.casemuro.stream viaja en las rutas protegidas (/admin, /members/me)
app.use(cors({
    origin: DEVMODE ? true : ALLOWED_ORIGINS,
    credentials: true
}))

/* ROUTES */
import { hidePlayers } from "./middleware/hidePlayers.js"
app.use(hidePlayers)
import membersRouter from "./routes/members.js"
import * as ImageStorage from "./services/imageStorage.service.js"
import clubRouter from "./routes/club.js"
import achievementRouter from "./routes/achievement.js"
import totwRouter from "./routes/totw.js"
import playerAveragesRouter from "./routes/playeraverages.js"
import adminRouter from "./routes/admin.js"
import { getClubRanking } from "./controllers/ranking.controller.js"
import stylesRouter from "./routes/styles.js"
import titlesRouter from "./routes/titles.js"
import playerOfTheMonthRouter from "./routes/playerOfTheMonth.js"

app.use("/club", clubRouter);
app.use("/members", membersRouter);
app.use("/achievements", achievementRouter)
app.use("/totw", totwRouter)
app.use("/playeraverages", playerAveragesRouter)
app.use("/admin", adminRouter)
app.get("/ranking", getClubRanking)
app.use("/styles", stylesRouter)
app.use("/titles", titlesRouter)
app.use("/player-of-the-month", playerOfTheMonthRouter)

// Lo público de los ajustes del club (el aviso de la web)
import { getPublicSettings } from "./controllers/adminSettings.controller.js"
app.get("/settings/public", getPublicSettings)

// Para la página de estado (apps/status)
import { getHealth } from "./controllers/health.controller.js"
app.get("/health", getHealth)

import matchesRouter from "./routes/matches.js"
app.use("/matches", matchesRouter)

// Enlaces para compartir fichas y partidos con vista previa (/share/…) y sus imágenes (/og/…)
import shareRouter from "./routes/share.js"
app.use(shareRouter)

/* Error middlewere after all routers */
app.use(errorHandler)

database().then(async () => {
    console.log("Connection to database: OK")
    // Una sola vez por base de club; si falla se reintenta al reiniciar (ver el servicio)
    await migrateToSharedIdentity().catch((e) =>
        console.error("[identity] Migración a la base compartida fallida, se reintentará al reiniciar:", e instanceof Error ? e.message : e))
    // Libera los jugadores vinculados a cuentas que ya no existen en el auth (ver el servicio)
    startOrphanLinkSweep()
})
    .catch((e) => console.log("An error ocurred while trying to connect to database:  " + e))

/*INDEX*/
app.get("/", async function (req, res) {
    res.send({
        "routes": [
            {
                "/club": [
                    { "/": "Club info and stats" }
                ]

            },
            {
                "/members": [
                    { "/": "List of club members" },
                    { "/stats": "List of all players stats" },
                    { "/stats/{type}": "List of specific type of players stats" },
                    { "/{playerId}": "Get member profile by EA player id (includes member info, stats, achievements and totw appearances)" }
                ]
            },
            {
                "/matches": [
                    { "/?view=list": "List of all matches (view=list: only what a list needs)" },
                    { "/{id}": "Get match by ID" },
                    { "/ordered?limit&view=list": "Ordered list of all matches (newer before)" },
                    { "/ordered/{type}?limit": "Ordered list of specific type of matches (newer before)" },
                    { "/player/{playerId}?limit": "Ordered list of matches by EA player id (newer before)" }
                ]
            },
            {
                "/achievements": [
                    { "/": "List of all achievements definitions" },
                ]
            },
            {
                "/ranking": [
                    { "/": "CasePuntos ranking of club members (total across clubs and current month)" },
                ]
            },
            {
                "/styles": [
                    { "/": "Levels, backgrounds and titles, with their images" },
                    { "/players?ids=a,b | ?users=a,b": "Resolved look of each player: points, level, frame, background and title" },
                    { "/art/level/{kind}/{key}.svg": "Level art" },
                    { "/art/background/{shape}/{key}.svg": "Background art" }
                ]
            },
            {
                "/titles": [
                    { "/": "Live titles of the club (current month and season) and past monthly winners" },
                    { "/{YYYY-MM | fc27}": "Live titles of a whole period" }
                ]
            },
            {
                "/player-of-the-month": [
                    { "/": "Community vote: open ballot with its candidates, current player of the month and past winners" },
                    { "/candidates": "Candidates of the open ballot in detail: totals, by position, by club and best match" }
                ]
            },
            {
                "/totw": [
                    { "/": "List of all Team of the Weeks" },
                    { "/schedule": "Get Team of the Week UTC time for next calculation" },
                    { "/latest": "Get latest Team of the Week" },
                    { "/{weekNumber | ISOweek}": "Get Team of the Week by week number or ISO week" },
                    { "/appearances": "List of all Team of the Weeks member appearances" },
                    { "/appearances/{ISOweek}": "Get Team of the Weeks member appearances by ISO week" }
                ]
            },
            {
                "/playeraverages": [
                    { "/": "List of all player averages" },
                    { "/{position}": "Get player averages by position" }
                ]
            }
        ]
    });
});

app.set('trust proxy', true);
app.listen(PORT, '0.0.0.0');
console.log("Listening on port " + PORT);

// RabbitMQ (avisos al worker): se conecta ya para que el log diga si está disponible
void initEvents()
ImageStorage.checkConnection()