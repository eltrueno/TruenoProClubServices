import { CHECK_EVERY_MIN, COMPONENTS, GROUPS, HISTORY_DAYS, ISPS, textOf, byId } from "./config.js"
import { names } from "./discord.js"
import { dayKey, duration, history, uptime } from "./state.js"
import { headline, isStale } from "./view.js"

/** El candado con bigote (apps/accounts-front/public/logo.svg) */
export const LOGO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="3.5 1.15 17 20.35"><defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="3.5" y1="1.5" x2="20.5" y2="21.5"><stop offset="0" stop-color="#e01b1b"/><stop offset="1" stop-color="#7d0623"/></linearGradient></defs><path d="M7.5 11V7A4.5 4.5 0 0 1 16.5 7V11" fill="none" stroke="url(#g)" stroke-width="2.7"/><path d="M5.5 10.5H18.5A2 2 0 0 1 20.5 12.5V18.5A3 3 0 0 1 17.5 21.5H6.5A3 3 0 0 1 3.5 18.5V12.5A2 2 0 0 1 5.5 10.5Z" fill="url(#g)"/><path transform="translate(12 16.2) scale(1.25) translate(-12 -16.35)" d="M12 15.2C11 13.9 8.7 14 8 15.6 7.6 16.6 6.9 16.9 6 16.7 7 18.9 10.7 19 12 17.2 13.3 19 17 18.9 18 16.7 17.1 16.9 16.4 16.6 16 15.6 15.3 14 13 13.9 12 15.2Z" fill="#fff"/></svg>`

const TZ = { timeZone: "Europe/Madrid" }
const dateFmt = new Intl.DateTimeFormat("es-ES", { ...TZ, day: "numeric", month: "short" })
const timeFmt = new Intl.DateTimeFormat("es-ES", { ...TZ, hour: "2-digit", minute: "2-digit" })
const when = (ms, now) => dayKey(ms) === dayKey(now) ? `hoy a las ${timeFmt.format(ms)}` : dayKey(ms) === dayKey(now - 86_400_000) ? `ayer a las ${timeFmt.format(ms)}` : `${dateFmt.format(ms)}, ${timeFmt.format(ms)}`

const ICONS = {
    up: `<path d="m5 13 4.5 4.5L19 7"/>`,
    degraded: `<path d="M12 7v6m0 4v.01"/>`,
    down: `<path d="m7 7 10 10M17 7 7 17"/>`,
    none: `<path d="M7 12h10"/>`,
}
ICONS.blocked = ICONS.degraded
const icon = (tone) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICONS[tone]}</svg>`
const LABEL = { up: "Funciona", degraded: "A medias", down: "No funciona", none: "Sin datos" }

/** 90 días en una tira: los buenos y los que no hay datos, de una pieza; los malos, uno a uno (con su detalle) */
function strip(days, label) {
    const bar = (i) => `M${i * 4} 0h3v24h-3z`
    const all = (s) => days.map((d, i) => (d.state === s ? bar(i) : "")).join("")
    const bad = days.map((d, i) => d.state === "down" || d.state === "degraded"
        ? `<path class="${d.state}" d="${bar(i)}"><title>${dateFmt.format(new Date(`${d.day}T12:00:00Z`))}: ${LABEL[d.state].toLowerCase()} ${duration(d.minutes * 60_000)}</title></path>` : "").join("")
    return `<svg class="strip" viewBox="0 0 ${days.length * 4 - 1} 24" preserveAspectRatio="none" role="img" aria-label="${label}"><path class="none" d="${all("none")}"/><path class="up" d="${all("up")}"/>${bad}</svg>`
}

function row(state, c, now) {
    const s = isStale(state, now) ? "none" : state.components[c.id]?.state ?? "none"
    const days = history(state, c.id, now), up = uptime(days)
    const pct = up === null ? "" : `${up === 100 ? "100" : (Math.floor(up * 100) / 100).toLocaleString("es-ES", { minimumFractionDigits: 2 })} %`
    return `<li><div class="line"><b>${c.label}</b><span class="st ${s}">${icon(s)}${LABEL[s]}</span></div>${strip(days, `Últimos ${HISTORY_DAYS} días${pct ? `: ha funcionado el ${pct} del tiempo` : ""}`)}<div class="ends"><span>hace ${HISTORY_DAYS} días</span><span>${pct}</span><span>hoy</span></div></li>`
}

/** Los bloqueos, por día: qué operadores y de cuándo a cuándo */
function blocks(state, now) {
    const isps = Object.keys(state.blocks)
    const days = new Map()
    for (const b of state.blockLog) {
        const k = dayKey(b.start), d = days.get(k) ?? { start: b.start, end: b.end, isps: new Set() }
        d.start = Math.min(d.start, b.start)
        d.end = d.end && b.end ? Math.max(d.end, b.end) : null
        d.isps.add(b.isp)
        days.set(k, d)
    }
    const past = [...days.values()].slice(0, 6).map((d) => `<li><b>${dateFmt.format(d.start)}</b><span>${timeFmt.format(d.start)}–${d.end ? timeFmt.format(d.end) : "ahora"} · ${names([...d.isps])}</span></li>`).join("")
    return `<section><h2>Bloqueos por el fútbol</h2>
<p class="now ${isps.length ? "blocked" : "up"}">${icon(isps.length ? "blocked" : "up")}<span>${isps.length ? `<b>${names(isps)}</b> nos ${isps.length > 1 ? "están" : "está"} bloqueando ahora.` : state.blocksAt ? "Ahora no nos bloquea ningún operador." : "Todavía no lo hemos podido mirar."}</span></p>
<p>Cuando hay partido, algunos operadores cortan direcciones de Cloudflare enteras para frenar emisiones pirata, y con ellas se llevan webs que no tienen nada que ver, como estas. No podemos evitarlo: si te pasa, prueba con otra conexión (los datos del móvil, si son de otra compañía) o espera a que acabe.</p>
${past ? `<ul class="log">${past}</ul>` : ""}
<p class="small">Con las mediciones de <a href="https://hayahora.futbol" rel="noopener">hayahora.futbol</a>, que no son una lista oficial. Se miran ${names(Object.keys(ISPS))}.</p></section>`
}

function incidents(state, now) {
    // La misma en los dos clubes a la vez (EA que no responde) sale una sola vez
    const seen = new Set()
    const list = state.incidents.filter((i) => {
        const key = `${textOf(i.id, i.state)}|${i.start}`
        return byId[i.id] && !seen.has(key) && seen.add(key)
    }).slice(0, 10)
    if (!list.length) return `<section><h2>Últimas incidencias</h2><p>Ninguna desde que lo miramos.</p></section>`
    return `<section><h2>Últimas incidencias</h2><ul class="log">${list.map((i) => `<li><b><i class="dot ${i.state}"></i>${textOf(i.id, i.state)}</b><span>${when(i.start, now)} · ${i.end ? `duró ${duration(i.end - i.start)}` : `sigue (${duration(now - i.start)})`}</span></li>`).join("")}</ul></section>`
}

const CSS = `:root{color-scheme:light dark;--bg:#fff;--card:#f4f4f5;--line:#0000001a;--text:#18181b;--soft:#52525b;--up:#15803d;--upbar:#22c55e;--mid:#b45309;--midbar:#f59e0b;--bad:#c81e1e;--badbar:#dc2626;--none:#d4d4d8}
@media(prefers-color-scheme:dark){:root{--bg:#15191e;--card:#1d232a;--line:#ffffff1a;--text:#ecf0f4;--soft:#a8b3bf;--up:#4ade80;--upbar:#22a355;--mid:#fbbf24;--midbar:#f59e0b;--bad:#ff8a8a;--badbar:#ef4444;--none:#39424d}}
*{box-sizing:border-box;margin:0}body{background:var(--bg);color:var(--text);font:16px/1.55 ui-sans-serif,system-ui,sans-serif;min-height:100vh}
body:before{content:"";display:block;height:6px;background:linear-gradient(90deg,#c80d0d,#b90a34)}
a{color:inherit;text-underline-offset:3px}a:focus-visible{outline:2px solid #c80d0d;outline-offset:3px;border-radius:4px}
.wrap{max-width:64rem;margin:auto;padding:1.25rem 1rem 3rem}
header{display:flex;align-items:center;justify-content:space-between;gap:1rem}
.brand{display:flex;align-items:center;gap:.6rem;font-weight:900;font-size:1.35rem;letter-spacing:-.02em;text-transform:uppercase;text-decoration:none}.brand svg{height:2rem}

.hero{display:flex;align-items:center;gap:1.1rem;padding:3rem 0 2.25rem}
.hero .ico{width:3.75rem;height:3.75rem;padding:.8rem;border-radius:50%;flex:none;background:var(--none);stroke:#fff;stroke-width:2.6}
.hero.up .ico{background:#15803d}.hero.degraded .ico,.hero.blocked .ico{background:#b45309}.hero.down .ico{background:#c81e1e}.hero.none .ico{background:#52525b}
h1{font-size:clamp(1.6rem,5vw,2.4rem);line-height:1.12;font-weight:900;letter-spacing:-.025em;text-wrap:balance}
.hero p{color:var(--soft);margin-top:.35rem;text-wrap:pretty}.hero .ago{font-size:.85rem}
.ico{width:1.05rem;height:1.05rem;fill:none;stroke:currentColor;stroke-width:3;stroke-linecap:round;stroke-linejoin:round;flex:none}
.grid{display:grid;gap:1rem}@media(min-width:56rem){.grid{grid-template-columns:repeat(3,1fr)}.two{grid-template-columns:1fr 1fr;align-items:start;margin-top:1rem}}@media(max-width:55.99rem){.two{margin-top:1rem}}
section{background:var(--card);border-radius:1rem;padding:1.15rem 1.15rem 1.25rem;min-width:0}
h2{font-size:1.05rem;font-weight:800;letter-spacing:-.01em;margin-bottom:.7rem}ul{list-style:none;padding:0}
.rows li+li{margin-top:1.1rem}.line{display:flex;justify-content:space-between;align-items:center;gap:.75rem;font-size:.95rem}
.st{display:inline-flex;align-items:center;gap:.3rem;font-size:.85rem;font-weight:700;white-space:nowrap;color:var(--soft)}
.st.up,.now.up .ico{color:var(--up)}.st.degraded,.now.blocked .ico{color:var(--mid)}.st.down{color:var(--bad)}
.strip{display:block;width:100%;height:1.6rem;margin:.45rem 0 .25rem}.strip .none{fill:var(--none);opacity:.55}.strip .up{fill:var(--upbar)}.strip .degraded{fill:var(--midbar)}.strip .down{fill:var(--badbar)}
.ends{display:flex;justify-content:space-between;font-size:.75rem;color:var(--soft)}
section p{font-size:.95rem;color:var(--soft);text-wrap:pretty}section p+p,section .log+p,section p+.log{margin-top:.8rem}
.now{display:flex;gap:.5rem;align-items:flex-start;color:var(--text)!important;font-weight:600}.now .ico{margin-top:.25rem}.small{font-size:.8rem!important}
.log li{padding:.6rem 0;border-top:1px solid var(--line);font-size:.92rem;display:flex;flex-direction:column;gap:.1rem}.log li:first-child{border-top:0;padding-top:0}.log span{color:var(--soft);font-size:.85rem}
.dot{display:inline-block;width:.6rem;height:.6rem;border-radius:50%;margin-right:.5rem}.dot.down{background:var(--badbar)}.dot.degraded{background:var(--midbar)}
footer{margin-top:2rem;font-size:.85rem;color:var(--soft);display:flex;flex-wrap:wrap;gap:.35rem 1.25rem;justify-content:space-between}footer nav{width:100%;display:flex;flex-wrap:wrap;gap:0 1.25rem;font-weight:600}footer nav a{padding:.7rem 0;text-decoration:none}footer nav a:hover{text-decoration:underline}
@media(max-width:30rem){.hero{align-items:flex-start;gap:.85rem;padding:2rem 0 1.6rem}.hero .ico{width:2.9rem;height:2.9rem;padding:.6rem}}`

/** Mientras se mira, se pone al día sola cada minuto (sin recargar) */
const SCRIPT = `setInterval(async()=>{if(document.hidden)return;try{const t=await(await fetch("/")).text();const n=new DOMParser().parseFromString(t,"text/html");document.querySelector("main").replaceWith(n.querySelector("main"));document.title=n.title}catch{}},60000)`

export function renderPage(state, now) {
    const h = headline(state, now)
    const ago = state.updatedAt ? `Comprobado hace ${duration(now - state.updatedAt)}. Se mira cada ${CHECK_EVERY_MIN} minutos.` : "Todavía no hay ninguna comprobación."
    return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${h.title} · Estado de Casemuro</title><meta name="description" content="Si las webs de Casemuro funcionan ahora mismo."><link rel="icon" type="image/svg+xml" href="/favicon.svg"><style>${CSS}</style></head><body><div class="wrap">
<header><a class="brand" aria-label="Casemuro" href="https://accounts.casemuro.stream">${LOGO}<span>Casemuro</span></a></header>
<main><div class="hero ${h.tone}">${icon(h.tone)}<div><h1>${h.title}</h1>${h.text ? `<p>${h.text}</p>` : ""}<p class="ago">${ago}</p></div></div>
<div class="grid">${GROUPS.map((g) => `<section><h2>${g.name}</h2><ul class="rows">${COMPONENTS.filter((c) => c.group === g.id).map((c) => row(state, c, now)).join("")}</ul></section>`).join("")}</div>
<div class="grid two">${incidents(state, now)}${blocks(state, now)}</div></main>
<footer><nav aria-label="También en la comunidad"><a href="https://city.casemuro.stream">Casemuro City</a><a href="https://united.casemuro.stream">Casemuro United</a><a href="https://mercado.casemuro.stream">Mercado de fichajes</a><a href="https://accounts.casemuro.stream">Tu cuenta</a></nav><span>Esta página va aparte del servidor: si algo se cae, esto sigue.</span><a href="https://github.com/eltrueno/TruenoProClubServices" rel="noopener">Código en GitHub</a></footer>
</div><script>${SCRIPT}</script></body></html>`
}
