/**
 * Pasa a WebP las fotos de jugadores que ya estaban subidas en PNG (las nuevas ya se suben así).
 * Se ejecuta una vez en cada api de club (las globales son comunes: la segunda vez ya están hechas):
 *
 *   node apps/api/dist/scripts/photosToWebp.js           solo enseña lo que haría y lo que se ahorra
 *   node apps/api/dist/scripts/photosToWebp.js --apply   sube las WebP y cambia las URL
 *
 * Los PNG no se borran del bucket. Solo toca fotos del propio bucket (R2_PUBLIC_URL), y cada URL se
 * cambia solo si sigue siendo la que se leyó.
 */
import dotenv from "dotenv"
dotenv.config()
import mongoose from "mongoose"
import { ClubMemberModel, PlayerIdentityModel } from "@trueno-proclub-services/shared/models"
import connect from "../database/mongo.js"
import { isConfigured, sniffImageType, toWebp, uploadPlayerImage } from "../services/imageStorage.service.js"

const apply = process.argv.includes("--apply")
const PUBLIC_URL = (process.env.R2_PUBLIC_URL || "").replace(/\/+$/, "")
const kb = (bytes: number) => `${(bytes / 1024).toFixed(0)} kB`

async function run() {
    if (!isConfigured()) throw new Error("Faltan las variables R2_*")
    await connect()
    const isOurPng = (url?: string | null) => !!url && url.startsWith(`${PUBLIC_URL}/`) && /\.png(\?|$)/.test(url)
    const [identities, members] = await Promise.all([
        PlayerIdentityModel.find({ imageUrl: { $type: "string" } }, { playerId: 1, imageUrl: 1 }).lean(),
        ClubMemberModel.find({ imageUrl: { $type: "string" } }, { playerId: 1, imageUrl: 1 }).lean(),
    ])
    const photos = [
        ...identities.map((d) => ({ scope: "global" as const, playerId: d.playerId, url: d.imageUrl })),
        ...members.map((d) => ({ scope: "club" as const, playerId: d.playerId, url: d.imageUrl })),
    ].filter((p) => isOurPng(p.url))

    let before = 0, after = 0, failed = 0
    for (const { scope, playerId, url } of photos) {
        try {
            const res = await fetch(url!, { signal: AbortSignal.timeout(15_000) })
            const png = Buffer.from(await res.arrayBuffer())
            if (!res.ok || sniffImageType(png) !== "image/png") throw new Error(`respuesta ${res.status}`)
            const webp = await toWebp(png)
            before += png.length
            after += webp.length
            if (apply) {
                const imageUrl = await uploadPlayerImage(playerId, png, scope)
                const filter = { playerId, imageUrl: url }
                if (scope === "global") await PlayerIdentityModel.updateOne(filter, { $set: { imageUrl } })
                else await ClubMemberModel.updateOne(filter, { $set: { imageUrl } })
            }
            console.log(`${playerId} (${scope}): ${kb(png.length)} → ${kb(webp.length)}`)
        } catch (e) {
            failed++
            console.error(`${playerId} (${scope}): no se ha podido,`, e instanceof Error ? e.message : e)
        }
    }
    console.log(`${photos.length - failed} fotos: ${kb(before)} → ${kb(after)}${failed ? ` · ${failed} con error` : ""}${apply ? "" : " · no se ha cambiado nada (añade --apply)"}`)
    if (failed) process.exitCode = 1
}

run().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1 })
    .finally(() => mongoose.disconnect())
