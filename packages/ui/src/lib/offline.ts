import { STATUS_BACKUP_URL, STATUS_URL, type StatusSite } from "./siteStatus"

/**
 * Cuando no se consigue abrir la web (un bloqueo por el fútbol, la web caída, sin conexión), una página
 * nuestra en vez del error del navegador. La pone un service worker, así que solo la ve quien ya había
 * entrado antes desde ese navegador.
 *
 * - La página va dentro del propio script: no guarda nada en caché, y cada despliegue trae la suya.
 * - Solo mira las visitas a páginas, y solo hace algo si fallan: lo demás ni lo toca.
 * - Pregunta a la página de estado (por su segunda dirección) para decir qué pasa de verdad.
 *
 * Para quitarlo algún día no basta con borrar el archivo: hay que publicar uno que se desregistre.
 */
interface OfflineConfig {
    /** la web, como se llama a sí misma */
    name: string
    site: StatusSite
    /** degradado de la barra de arriba y el botón */
    from: string
    to: string
}

const LOGO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="3.5 1.15 17 20.35" aria-hidden="true"><defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="3.5" y1="1.5" x2="20.5" y2="21.5"><stop offset="0" stop-color="#e01b1b"/><stop offset="1" stop-color="#7d0623"/></linearGradient></defs><path d="M7.5 11V7A4.5 4.5 0 0 1 16.5 7V11" fill="none" stroke="url(#g)" stroke-width="2.7"/><path d="M5.5 10.5H18.5A2 2 0 0 1 20.5 12.5V18.5A3 3 0 0 1 17.5 21.5H6.5A3 3 0 0 1 3.5 18.5V12.5A2 2 0 0 1 5.5 10.5Z" fill="url(#g)"/><path transform="translate(12 16.2) scale(1.25) translate(-12 -16.35)" d="M12 15.2C11 13.9 8.7 14 8 15.6 7.6 16.6 6.9 16.9 6 16.7 7 18.9 10.7 19 12 17.2 13.3 19 17 18.9 18 16.7 17.1 16.9 16.4 16.6 16 15.6 15.3 14 13 13.9 12 15.2Z" fill="#fff"/></svg>`

const CSS = (c: OfflineConfig) => `:root{--bg:#fff;--text:#18181b;--soft:#52525b;color-scheme:light}:root[data-theme=dark]{--bg:#15191e;--text:#ecf0f4;--soft:#a8b3bf;color-scheme:dark}
*{box-sizing:border-box;margin:0}body{min-height:100vh;min-height:100svh;display:grid;grid-template-rows:6px 1fr;background:var(--bg);color:var(--text);font:17px/1.55 ui-sans-serif,system-ui,sans-serif}
body:before{content:"";background:linear-gradient(90deg,${c.from},${c.to})}main{max-width:36rem;margin:auto;padding:2rem 1.25rem}svg{height:4rem;display:block;margin-bottom:1.5rem}
h1{font-size:clamp(1.75rem,7vw,2.6rem);line-height:1.1;font-weight:900;letter-spacing:-.025em;text-wrap:balance}p{margin-top:.9rem;color:var(--soft);text-wrap:pretty}
.go{display:flex;flex-wrap:wrap;gap:.75rem;margin-top:1.75rem}.go>*{font:inherit;font-weight:700;padding:.7rem 1.3rem;border-radius:.6rem;border:1px solid color-mix(in srgb,var(--text) 25%,transparent);background:none;color:inherit;text-decoration:none;cursor:pointer}.go button{background:linear-gradient(90deg,${c.from},${c.to});color:#fff;border-color:transparent}.go>:focus-visible{outline:3px solid var(--text);outline-offset:3px}`

/** Lo que corre en la página: qué ha pasado, según el navegador y la página de estado */
const script = (c: OfflineConfig, statusUrls: string[]) => `(()=>{
let t="system";try{t=localStorage.getItem("theme")||t}catch{}
document.documentElement.dataset.theme=t==="dark"||(t==="system"&&matchMedia("(prefers-color-scheme:dark)").matches)?"dark":"light";
const say=(h,p)=>{document.getElementById("h").textContent=h;document.getElementById("p").textContent=p;document.title=h};
document.getElementById("r").onclick=()=>location.reload();
addEventListener("online",()=>location.reload());
if(!navigator.onLine)return say("Estás sin conexión","En cuanto vuelva, la página se carga sola.");
const other="prueba con otra conexión (los datos del móvil, si son de otra compañía) o vuelve cuando acabe el partido.";
Promise.any(${JSON.stringify(statusUrls)}.map(u=>fetch(u+"/status.json?site=${c.site}",{cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(8000)}).then(r=>r.ok?r.json():Promise.reject()))).then(s=>{
if(s.you&&s.you.blocked)return say(s.you.isp+" nos está bloqueando","Hay fútbol, y tu operador corta webs que no tienen nada que ver, como esta. La web funciona: "+other);
if((s.components||[]).some(x=>x.id==="web-${c.site}"&&x.state==="down"))return say("La web está caída","Ya lo sabemos y estamos con ello. Prueba otra vez en un rato.");
if((s.blocks||[]).length)return say("Puede que te estén bloqueando","Ahora mismo hay operadores que cortan webs por el fútbol ("+s.blocks.map(b=>b.name).join(", ")+"), y esta es una de ellas. La web funciona: "+other);
say("No conseguimos conectar","La web funciona, así que puede ser tu conexión. Prueba otra vez o con otra red.");
}).catch(()=>{});
})()`

function offlinePage(c: OfflineConfig): string {
    const urls = [STATUS_BACKUP_URL, STATUS_URL].filter(Boolean)
    return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>No conseguimos conectar</title><style>${CSS(c)}</style></head><body><main>${LOGO}<h1 id="h">No conseguimos conectar</h1><p id="p">Puede ser tu conexión, que ${c.name} esté caída o que tu operador la esté bloqueando por el fútbol.</p><div class="go"><button id="r" type="button">Probar otra vez</button><a href="${urls[0]}">Ver el estado</a></div></main><script>${script(c, urls)}</script></body></html>`
}

/** La parte del service worker que pone esa página */
export const offlineWorker = (c: OfflineConfig): string => `// Generado por packages/ui/src/lib/offline.ts
const OFFLINE_PAGE = ${JSON.stringify(offlinePage(c))};
self.addEventListener("activate", (event) => event.waitUntil(self.registration.navigationPreload?.enable()));
self.addEventListener("fetch", (event) => {
    if (event.request.mode === "navigate" && event.request.method === "GET") event.respondWith(openPage(event));
});
async function openPage(event) {
    let timer;
    // Muchos bloqueos no dan error: dejan la conexión colgada
    const late = new Promise((_, reject) => { timer = setTimeout(reject, 20000); });
    try {
        const res = await Promise.race([Promise.resolve(event.preloadResponse).then((r) => r || fetch(event.request)), late]);
        // 520-530: Cloudflare no llega a la web
        if (res.status < 520 || res.status > 530) return res;
    } catch { /* no se ha podido abrir */ } finally {
        clearTimeout(timer);
    }
    return new Response(OFFLINE_PAGE, { status: 503, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}
`
