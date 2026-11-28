import { Schema, model } from "mongoose"
import { normalizeSettings, type IClubSettings } from "../settings.js"

/**
 * Ajustes del club (un solo doc, `_id: "settings"`, en la base del club): los escribe el api desde
 * el panel y los leen el api (para el bot y la web) y el worker (sincronizar solo, TOTW del
 * domingo). Se guarda tal cual en `data` y se lee siempre a través de `normalizeSettings`, así un
 * campo nuevo sale con su valor por defecto sin migraciones.
 */
const clubSettingsSchema = new Schema<{ _id: string; data: unknown; updatedAt: Date | null; updatedBy: string | null }>(
    {
        _id: { type: String },
        data: { type: Schema.Types.Mixed, default: {} },
        updatedAt: { type: Date, default: null },
        updatedBy: { type: String, default: null },
    },
    { collection: "club_settings", versionKey: false, minimize: false }
)

export const ClubSettingsModel = model("club_settings", clubSettingsSchema)
export const CLUB_SETTINGS_ID = "settings"

/** Los ajustes del club (los de por defecto si aún no hay nada guardado) */
export async function loadClubSettings(): Promise<IClubSettings> {
    const doc = await ClubSettingsModel.findById(CLUB_SETTINGS_ID).lean<{ data?: unknown; updatedAt?: Date | null; updatedBy?: string | null }>()
    return normalizeSettings({ ...((doc?.data as object) ?? {}), updatedAt: doc?.updatedAt ?? null, updatedBy: doc?.updatedBy ?? null })
}

/** Guarda unos ajustes (se validan antes) y devuelve cómo quedan */
export async function saveClubSettings(input: unknown, updatedBy: string | null): Promise<IClubSettings> {
    const { updatedAt: _a, updatedBy: _b, ...data } = normalizeSettings(input)
    const updatedAt = new Date()
    await ClubSettingsModel.updateOne({ _id: CLUB_SETTINGS_ID }, { $set: { data, updatedAt, updatedBy } }, { upsert: true })
    return { ...data, updatedAt: updatedAt.toISOString(), updatedBy }
}
