# Página de estado y bloqueos

[status.casemuro.stream](https://status.casemuro.stream) dice si todo funciona. Es un Worker de Cloudflare ([`apps/status`](https://github.com/eltrueno/TruenoProClubServices/tree/main/apps/status)) aparte del servidor: si el servidor se cae, la página sigue.

- [Qué se mira](#qué-se-mira)
- [Bloqueos por el fútbol](#bloqueos-por-el-fútbol)
- [Dónde se ve](#dónde-se-ve)
- [Cómo consultarlo](#cómo-consultarlo)
- [Publicarlo](#publicarlo)
- [Si algo no cuadra](#si-algo-no-cuadra)

## Qué se mira

Cada 5 minutos, desde fuera, como un visitante:

| Qué | Cómo | Se da por roto |
|---|---|---|
| Webs de City, United y la cuenta | que carguen | a los 2 fallos seguidos |
| Inicio de sesión | `/health` del auth | a los 2 |
| Mercado: la web y sus anuncios | que cargue, y `/listings` de la api del bot | a los 2 |
| Avisos en directo | `/health` del notifier. Si no tiene RabbitMQ con algún club, «a medias» | a los 2 |
| Datos de cada club | `/health` de su api, que también mira su base | a los 2 |
| Partidos nuevos de cada club | el mismo `/health`: cuándo se preguntó a EA por última vez | a los 6 (media hora) |

- **Partidos nuevos**: si EA contesta mal, sale «a medias» y se dice que es cosa de EA. Si hace más de 20 minutos que no se le pregunta, «no funciona» (el ingest está parado).
- **Volver a ir bien** se cree a la primera.
- Lo que no se sabe no cuenta: con el api caído no se dice nada de los partidos.

Para añadir algo basta con una línea en `COMPONENTS`, en `src/config.js`.

## Bloqueos por el fútbol

Los días de partido, algunos operadores cortan direcciones de Cloudflare para frenar emisiones pirata, y con ellas webs que no tienen nada que ver. Se detecta y se avisa; no se intenta esquivar.

- **De dónde sale**: de las listas públicas de [hayahora.futbol](https://hayahora.futbol) (Movistar, Vodafone, Orange, MásMóvil y Digi). Son mediciones suyas, no una lista oficial.
- **Cómo**: se busca si las IPs de `casemuro.stream` están en la lista general y, solo si están, en la de cada operador.
- **Fin**: cuando el operador lleva 15 minutos sin salir. Si las listas no se pueden leer, se queda como estaba 2 horas y luego se olvida.
- **Quién lo ve**: solo quien usa ese operador. Se sabe por la red de su conexión, en el momento, y no se guarda.

## Dónde se ve

| Dónde | Qué |
|---|---|
| La página | Todo, con 90 días de historial y las últimas incidencias. Enlazada en el pie de todas las webs («Estado de las webs») |
| Discord | Cuando algo se rompe y cuando vuelve (con cuánto ha durado), y cuando empieza y acaba un bloqueo |
| Barra en las webs | Lo que afecta a esa web, o si el operador del visitante nos bloquea. Se puede cerrar: vuelve a salir con la siguiente incidencia |
| «No conseguimos conectar» | En vez del error del navegador, cuando la web no abre |

**«No conseguimos conectar»** la pone un service worker (`packages/ui/src/lib/offline.ts`):

- Solo la ve quien ya había entrado antes desde ese navegador.
- Solo actúa si la página no abre (error, 20 segundos sin respuesta, o Cloudflare sin llegar a la web). No guarda nada en caché.
- Pregunta al estado qué pasa: un bloqueo de su operador, la web caída o su conexión.
- Pregunta por la dirección de `workers.dev`, que va por otras IPs: con el dominio bloqueado, `status.casemuro.stream` tampoco abre.
- Para quitarla hay que publicar un service worker que se desregistre; borrar el archivo no basta.

## Cómo consultarlo

`GET https://status.casemuro.stream/status.json`: público, sin token y desde cualquier web.

| Campo | Qué es |
|---|---|
| `ok` | Todo funciona (los bloqueos no cuentan: no es que algo esté roto) |
| `checkedAt` | Última comprobación |
| `headline` | `{ tone, title, text }`: la frase de arriba. `tone`: `up`, `degraded`, `down`, `blocked` o `none` (sin datos recientes) |
| `components` | `{ id, group, name, state, since }` de cada cosa. `state`: `up`, `degraded`, `down` o `unknown` |
| `blocks` | Operadores que nos bloquean ahora: `{ isp, name, since }` |
| `you` | `{ isp, blocked }`: el operador de quien pregunta, si es uno de los que se miran |
| `notice` | Con `?site=city`, `united`, `accounts` o `market`: lo que enseña la barra de esa web, `{ id, text }`, o `null` |

## Publicarlo

Desde la raíz del repo, con la cuenta de Cloudflare iniciada (`npx wrangler login`):

1. `npx wrangler deploy --config apps/status/wrangler.jsonc`. El historial se guarda en el KV `casemuro-status-state` (su id está en `wrangler.jsonc`; en otra cuenta de Cloudflare, quítalo y se crea uno nuevo al publicar).
2. En Discord, en un canal privado: Editar canal → Integraciones → Webhooks → Nuevo webhook → Copiar URL.
3. `npx wrangler secret put DISCORD_WEBHOOK --config apps/status/wrangler.jsonc` y pegar la URL. Sin él todo va igual, pero no avisa.
4. La segunda dirección, `https://casemuro-status.el-trueno.workers.dev`, está en `STATUS_BACKUP_URL` (`packages/ui/src/lib/siteStatus.ts`). Si cambia, hay que cambiarla ahí.

Cabe en el plan gratis: 288 escrituras al día de 1.000, y una tarea programada de las 5 de la cuenta.

En local: `npx wrangler dev --test-scheduled --config apps/status/wrangler.jsonc` y abrir `/__scheduled` para lanzar una comprobación. Mira las webs de verdad.

## Si algo no cuadra

| Qué pasa | Por qué |
|---|---|
| «Sin datos recientes» | La tarea no corre: en Cloudflare → `casemuro-status` → Registros |
| «Partidos nuevos» dice «Sin datos» | El api de ese club aún no tiene `/health` |
| No llega nada a Discord | Falta `DISCORD_WEBHOOK`, o se ha borrado el webhook. El motivo sale en los registros |
| Se cae Cloudflare entero | Esta página también |
