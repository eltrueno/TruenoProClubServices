import type { Request } from "express"

/** URL pública del api tal como la han pedido (detrás del proxy: X-Forwarded-*) */
export const publicBase = (req: Request) => {
    const proto = String(req.headers["x-forwarded-proto"] ?? req.protocol).split(",")[0].trim()
    const host = String(req.headers["x-forwarded-host"] ?? req.get("host") ?? "").split(",")[0].trim()
    return `${proto}://${host}`
}
