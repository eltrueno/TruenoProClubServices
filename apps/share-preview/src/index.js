/**
 * Vistas previas propias para las URLs normales de la web (/jugador?id=…, /partido?id=…, /ranking y /totm).
 *
 * La web es estática (GitHub Pages detrás de Cloudflare): /jugador es la misma página para todos y
 * la ficha la pinta el navegador. Los bots de las vistas previas (WhatsApp, Discord, Twitter…) no
 * ejecutan JS, así que veían la imagen general del club. Este Worker va en esas rutas:
 * - si lo pide uno de esos bots, le da la página de compartir del api (/share/…), con el título, la
 *   descripción y la imagen de esa ficha o ese partido, y la URL normal como og:url;
 *   Con `&tab=chemistry[&con=…]`, la de su química con ese compañero; con `&tab=compare&vs=…`, la de la
 *   comparación con ese jugador; y con `&logro=…`, la de ese logro.
 *   /ranking, con el periodo de `?ver=` y, con `&titulo=…`, la de ese título (o la del jugador del mes);
 *   /totm, con el mes de `?mes=`;
 * - a todo lo demás (personas, Google…) le deja pasar la web tal cual, sin tocarla.
 * Si el api falla, también deja pasar la web: lo peor que pasa es la vista previa general.
 *
 * El api de cada club sale de API_BY_HOST (wrangler.jsonc). Ver docs/WEB.md («Compartir»).
 */

// Bots de vistas previas de enlaces. Google no: noindex, y darle otra cosa sería cloaking. Solo
// nombres de bots, no de apps: el navegador integrado de algunas (LINE, Snapchat…) lleva su nombre en
// el user-agent, y a esa persona la página de compartir la mandaría a la web y el Worker otra vez a
// la de compartir (un bucle)
const PREVIEW_BOTS =
    /facebookexternalhit|facebot|twitterbot|whatsapp\/|discordbot|telegrambot|slackbot|linkedinbot|skypeuripreview|redditbot|pinterestbot|embedly|vkshare|mastodon|bluesky|iframely|opengraph|metainspector|google-pagerenderer|microsoftpreview/i

const PAGES = { "/jugador": "jugador", "/partido": "partido", "/ranking": "ranking", "/totm": "totm" }
/** Las que no son de un jugador o un partido: no llevan id */
const NO_ID = ["ranking", "totm"]

/** El ranking no lleva id: el periodo (`ver`) y, si se comparte uno solo, el título */
function rankingPage(params) {
    const page = new URLSearchParams()
    const when = params.get("ver") || "", title = params.get("titulo") || ""
    const valid = when === "temporada" || /^\d{4}-\d{2}$/.test(when)
    if (valid) page.set("ver", when)
    let path = `ranking/${valid ? when : "mes"}`
    if (/^(pichichi|asistente|cerebro|mariscal|muro|zamora|mvp|jugador-del-mes)$/.test(title)) {
        path += `/${title}`
        page.set("titulo", title)
    }
    return { path, page }
}

export default {
    async fetch(request, env) {
        const url = new URL(request.url)
        const kind = PAGES[url.pathname.replace(/\/+$/, "").replace(/\.html$/, "")]
        const id = url.searchParams.get("id")
        const agent = request.headers.get("user-agent") || ""
        const api = JSON.parse(env.API_BY_HOST || "{}")[url.hostname]

        // Sec-Fetch-Mode solo lo mandan los navegadores de verdad: una persona pasa siempre a la web
        const browser = request.headers.has("sec-fetch-mode")
        if (!kind || (!NO_ID.includes(kind) && !/^\d+$/.test(id || "")) || !api || browser || !PREVIEW_BOTS.test(agent)) return fetch(request)

        try {
            // La pestaña Química tiene la suya: con el compañero de `con` o, sin él, con su mejor socio
            const chemistry = kind === "jugador" && url.searchParams.get("tab") === "chemistry"
            const mate = url.searchParams.get("con")
            // El comparador, solo con rival elegido
            const rival = url.searchParams.get("vs") || ""
            const compare = kind === "jugador" && url.searchParams.get("tab") === "compare" && /^\d+$/.test(rival)
            const achievement = url.searchParams.get("logro") || ""
            const scope = url.searchParams.get("tipo")
            let page = new URLSearchParams({ id })
            let path = `${kind}/${id}`
            if (kind === "ranking") {
                ({ path, page } = rankingPage(url.searchParams))
            } else if (kind === "totm") {
                const month = url.searchParams.get("mes") || ""
                page = new URLSearchParams()
                path = "totm"
                if (/^\d{4}-\d{2}$/.test(month)) {
                    path += `/${month}`
                    page.set("mes", month)
                }
            } else if (chemistry) {
                path = `quimica/${id}`
                page.set("tab", "chemistry")
                if (/^\d+$/.test(mate || "")) {
                    path += `/${mate}`
                    page.set("con", mate)
                }
            } else if (compare) {
                path = `comparar/${id}/${rival}`
                page.set("tab", "compare")
                page.set("vs", rival)
            } else if (kind === "jugador" && /^\w+$/.test(achievement)) {
                path = `logro/${id}/${achievement}`
                page.set("tab", "achievements")
                page.set("logro", achievement)
            }
            // Solo estas dos cambian con el filtro de oficiales / amistosos
            if ((chemistry || compare) && (scope === "official" || scope === "friendly")) page.set("tipo", scope)
            const share = new URL(`${api}/share/${path}`)
            if (page.has("tipo")) share.searchParams.set("tipo", scope)
            // La URL normal (sin otros parámetros) como og:url y canónica
            share.searchParams.set("url", `${url.origin}${url.pathname}${page.size ? `?${page}` : ""}`)
            // Solo se guardan las buenas: con `cacheTtl` a secas también se quedaba 5 minutos un 502 del api
            const res = await fetch(share, {
                headers: { "user-agent": agent },
                cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": 300, "300-599": -1 } },
            })
            if (res.ok && (res.headers.get("content-type") || "").includes("text/html")) {
                return new Response(res.body, {
                    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300", "x-share-preview": "1" },
                })
            }
        } catch {
            /* la web normal */
        }
        return fetch(request)
    },
}
