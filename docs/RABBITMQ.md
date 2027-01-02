# RabbitMQ: eventos, RPC y notifier

Cómo hablan entre sí los servicios de un club (api, worker, bot) y cómo llega lo que pasa a las webs en directo. Todo va por **RabbitMQ**, con la conexión común de [`packages/mq`](https://github.com/eltrueno/TruenoProClubServices/tree/main/packages/mq).

- [El mapa](#el-mapa)
- [La conexión común: `packages/mq`](#la-conexión-común-packagesmq)
- [Eventos](#eventos)
  - [Si algo falla: reintentos y fallidos](#si-algo-falla-reintentos-y-fallidos)
- [RPC](#rpc)
- [Trabajos del panel](#trabajos-del-panel)
- [Ajustes del club](#ajustes-del-club)
- [Notifier: directo en las webs](#notifier-directo-en-las-webs)
- [Despliegue y problemas típicos](#despliegue-y-problemas-típicos)

---

## El mapa

Cada club tiene **su RabbitMQ** (su vhost): su api, su ingest, su worker y su bot hablan ahí. El notifier es el único que se conecta a todos.

```mermaid
flowchart LR
    subgraph club["Un club (su vhost de RabbitMQ)"]
        api["api"]
        ingest["ingest<br/>(EA, replicable)"]
        worker["worker"]
        bot["bot de Discord"]
        ex(("exchange<br/>events"))
    end
    notifier["notifier"]
    web["web del club"]
    accounts["accounts<br/>(panel admin)"]

    ingest -- "match.ingested,<br/>worker.job, worker.sync" --> ex
    worker -- "match.new, logros, totm.new,<br/>worker.job" --> ex
    api -- "settings.changed,<br/>stats.recalculate" --> ex
    ex -- "cola discordbot" --> bot
    ex -- "colas worker.match-ingested<br/>y worker.stats-recalculate" --> worker
    ex -- "cola temporal" --> notifier

    api <-. "RPC worker.rpc" .-> worker
    api <-. "RPC ingest.rpc<br/>(+ una cola por réplica)" .-> ingest
    api <-. "RPC bot.rpc" .-> bot
    bot <-. "RPC api.rpc" .-> api

    notifier -- "SSE /events" --> web
    notifier -- "SSE /events/admin" --> accounts
    accounts -- "HTTP /admin/*" --> api
```

Hay dos formas de hablar:

| | **Evento** | **RPC** |
|---|---|---|
| Qué es | «Ha pasado esto»: se publica y quien quiera lo escucha | Una pregunta con respuesta y tiempo máximo |
| Si el otro está parado | Espera en su cola durable hasta que vuelve | Falla al momento (`unavailable`) |
| Ejemplos | Partido guardado, partido nuevo, logro, ajustes cambiados, recalcular tras un nulo | Ping del worker o del ingest, sincronizar ahora, canales del bot |
| Cuándo usarlo | Lo que **no debe perderse** aunque el otro esté caído | Lo que alguien **está esperando** en el panel |

---

## La conexión común: `packages/mq`

Antes el api y el worker tenían cada uno su conexión, casi iguales. Ahora todo pasa por `MqConnection`:

| Método | Para qué |
|---|---|
| `start()` | Primer intento de conexión. No lanza: si falla, lo dice en el log y reintenta cada 5 s |
| `publish(key, payload)` | Publica en el exchange `events` y **espera la confirmación** del broker. `true` = está en RabbitMQ |
| `consume(cola, key, handler)` | Cola **durable** propia, de uno en uno. Si el handler falla, se [reintenta](#si-algo-falla-reintentos-y-fallidos) y, si no hay manera, se guarda en los fallidos |
| `withChannel(fn)` | Un canal para una cosa suelta, que se cierra al acabar |
| `subscribe(keys, handler)` | Cola **temporal** (nombre de RabbitMQ, exclusiva, se borra al desconectar): para quien solo reenvía lo que pasa en ese momento (el notifier) |
| `onReady(fn)` / `onDown(fn)` | Lo que hay que volver a montar en cada reconexión / soltar al perderla |

Al reconectar, todo lo registrado con `consume`, `subscribe` u `onReady` se vuelve a montar solo. Sin `RABBITMQ_URL`, `publish` devuelve `false` y el RPC contesta `unavailable`.

El paquete es ESM. El bot es CommonJS y lo carga con `require(esm)`, que necesita Node 22+ (por eso `package.json` exporta también la condición `default`).

---

## Eventos

Exchange `events` (topic). Las routing keys están en `EVENT_KEYS` de shared.

| Key | Quién lo publica → quién lo usa | Payload | Qué es |
|---|---|---|---|
| `match.ingested` | ingest → worker | `IMatchIngestedEvent` | Hay partidos guardados sin procesar (`matchIds`). **Solo despierta** al worker: procesa todos los pendientes por fecha ([ver abajo](#de-ea-al-aviso-ingest--worker)) |
| `match.new` | worker → bot, notifier | `IMatchAnnouncement` | Partido nuevo, ya resumido (marcador, tanda, nuestros jugadores con `counts` si les cuenta, `isDerby`) y con sus **momentos**. Solo los no nulos y de las últimas 12 h: tras días sin sincronizar no sale el atasco entero. Amistosos incluidos (el bot decide con los ajustes) |
| `player.achievement.unlock.onetime` | worker → bot, notifier | `IAchievementEventPayload` | Logro de una vez recién conseguido (desbloqueo + definición + `userId` de la cuenta vinculada, para el push). Solo si es nuevo de verdad: no en recálculos |
| `player.achievement.unlock.milestone` | worker → bot, notifier | `IMilestoneEventPayload` | Hito recién alcanzado (cada 25 goles…), con `reached` |
| `totm.new` | worker → bot, notifier | `ITotmEvent` | TOTM del derbi de un mes, recién publicado. Cada worker lo publica una vez en el RabbitMQ de su club (al rehacerlo, solo si se pide anunciarlo) |
| `settings.changed` | api → bot, notifier | `IClubSettings` | Han cambiado los ajustes del club desde el panel ([ver abajo](#ajustes-del-club)) |
| `stats.recalculate` | api → worker | `IStatsRecalculatePayload` | Un admin ha marcado o desmarcado un nulo: recalcular stats, logros y medias. Si llegan varios seguidos, basta con uno |
| `worker.job` | worker, ingest → notifier | `IWorkerJob` | Un trabajo del panel ha cambiado de estado |
| `worker.sync` | ingest → notifier | `IWorkerSyncEvent` | Ha terminado una sincronización con EA (`trigger`, `inserted`, `error`, `at`) |
| `account.update` | api, worker → notifier | `IAccountEventPayload` | Cambio en el jugador vinculado de una cuenta (`linked`, `unlinked`, `linkRejected`, `hidden` y `hideRejected`: ha pedido no salir en las webs y se ha aprobado o no, `photo`, `firstSteps`: ha completado los primeros pasos y, del worker, `level`: sube de nivel, con `level` y `points`; `title`, `titleLost` y `titleWon`: se lleva, pierde o gana un título en juego, con `title` y `rival`; `voteOpen` y `voteWon`: se puede votar al jugador del mes y quién gana, con `month` y `votes`), para las notificaciones del dueño. Nunca sale a las webs |
| `account.link.request` | api → notifier | `ILinkRequestEvent` | Una cuenta pide vincularse a un jugador u ocultar el suyo: `{ kind?: "hide", userId, userName, playerId, playerName, at }`. Como mucho uno cada 10 minutos por cuenta y tipo. Lleva el `userId`: nunca sale a las webs |
| `player.match` | worker → notifier | `IPlayerMatchEvent` | Un jugador **vinculado** ha jugado un partido que le cuenta: el partido, sus números y sus rachas (en marcha y cortadas). Solo partidos recientes. Lleva el `userId`: nunca sale a las webs |
| `team.streak` | worker → notifier | `ITeamStreakEvent` | Rachas del equipo (victorias, sin perder) tras un partido reciente, con las cuentas del club (`userIds`) |
| `totm.player` | worker → notifier | `ITotmPlayerEvent` | Un jugador vinculado sale en el TOTM del derbi o se lleva un premio de la cara B (`joke`). Lo manda un solo worker, que el once es de todos los clubes |
| `notifier.user` / `notifier.read` | notifier → notifier | — | Entre réplicas del notifier: una notificación nueva de una cuenta / lo que ha marcado como leído, para sus pestañas abiertas en cualquier réplica |

### De EA al aviso: ingest → worker

- **El ingest** (`apps/ingest`) pregunta a EA cada `INGEST_INTERVAL` y **solo guarda**: el partido con `processedAt: null` y los datos de los socios. Luego publica `match.ingested`.
  - Guardar es idempotente (`_id` = `matchId`: un repetido da clave duplicada y se salta), así que **puede haber varias réplicas**. Hoy preguntan todas a EA; si hiciera falta, se añade un turno en Mongo para que pregunte una sola.
- **El worker** procesa **todos los pendientes por orden de fecha** (`services/processor.service.ts`): socios, stats, logros, `match.new`, los avisos de las cuentas (`player.match`, `team.streak`: `services/notifyEvents.ts`), medias y logros de cuenta. Los marca con `processedAt`.
  - El aviso solo despierta: el orden lo da la base. Da igual que se pierda, se repita o llegue desordenado. Además mira los pendientes al arrancar y cada `WORKER_INTERVAL`.
  - Las rachas dependen del orden, así que **el worker es uno por club** (un solo consumidor). Se calculan con `streaks.ts` de shared sobre los últimos 200 partidos que cuentan.
  - Un recálculo da por procesado lo pendiente (lo cuenta él). Calcula todo en memoria y luego sustituye lo guardado, así que las stats no se quedan vacías mientras tanto.
  - Antes de sumar un partido se apunta que ha empezado (`processingAt`). Si se queda a medias (un error, el worker se cae), la próxima vez **se rehacen las stats enteras** en vez de sumarlo encima. Sus logros salen igual, pero sin anunciarse.
  - Al arrancar, los partidos de antes del ingest (sin el campo) se marcan como procesados, una vez.

### Los momentos del partido

Los calcula el worker al procesar el partido (`services/matchAnnouncement.ts`, con tests). Solo cuentan los jugadores con 15' o más.

| Momento | Cuándo |
|---|---|
| `debut` | Primer partido del jugador con el club |
| `games` | Partido 10, 25, 50, 75, 100, 150, 200… |
| `firstGoal` | Primer gol con el club (si no es su debut) |
| `hatTrick` | 3 goles o más (el bot lo escribe como hat-trick, póker o manita) |
| `winStreak` / `loseStreak` | Victorias / derrotas seguidas: a la 3ª, a la 5ª y luego cada 5 (no en cada partido) |
| `unbeaten` | Partidos sin perder, desde 10 y cada 5 (si no es ya racha de victorias) |

### Las colas

| Cola | De quién | Tipo |
|---|---|---|
| `discordbot` | bot | Durable: si el bot está parado, los avisos esperan |
| `worker.match-ingested` | worker | Durable: lo que guarde el ingest con el worker parado espera |
| `worker.stats-recalculate` | worker | Durable |
| *(sin nombre)* | notifier, una por club y réplica | Temporal: solo lo que pasa mientras está conectado (también `notifier.user` / `notifier.read`) |
| `notifier.inbox` | notifier, una por club | Durable y **compartida por las réplicas**: cada evento de las cuentas lo trata una sola (se guarda y se manda el push una vez) |
| `<cola>.retry.30s` / `.300s` / `.1800s` | de cada cola durable (menos `discordbot`) | Durable, sin nadie que la escuche: al caducar, el mensaje vuelve a su cola |
| `<cola>.failed` | de cada cola durable (menos `discordbot`) | Durable: lo que ha fallado todas las veces. Como mucho 1.000 y 30 días |
| `worker.rpc` / `bot.rpc` | worker / bot | RPC, exclusiva y no durable: desaparece con él |
| `api.rpc` / `ingest.rpc` | api / ingest | RPC, compartida por sus réplicas; se borra cuando no queda ninguna |
| `ingest.rpc.<réplica>` | cada réplica del ingest | RPC, exclusiva: solo `ingest.job` de sus trabajos (desaparece con ella) |

> La cola vieja `worker.sync-now` ya no la usa nadie («Sincronizar ahora» va por RPC). Se puede borrar desde la consola de RabbitMQ.

### Si algo falla: reintentos y fallidos

Vale para `worker.match-ingested`, `worker.stats-recalculate` y `notifier.inbox` (`EVENT_QUEUES` en shared, `retry.ts` en `packages/mq`). El bot sigue como estaba: lo devuelve a su cola.

```mermaid
flowchart LR
    q["cola"] -- falla --> r["espera<br/>30 s · 5 min · 30 min"]
    r -- "caduca" --> q
    q -- "falla la 4ª vez" --> f["cola.failed"]
    f -- "Reintentar (panel)" --> q
    f -- "Descartar (panel)" --> x(("fuera"))
```

- Mientras uno espera, **los demás siguen pasando**.
- Lo que no se puede ni leer (no es JSON) va directo a los fallidos.
- Los fallidos se ven en el panel → Sistema, en la tarjeta de su club ([`/admin/events/failed`](API.md)).

**Que repetir no duplique nada.** Un handler tiene que poder ejecutarse dos veces con el mismo evento. Recibe un `ctx` con:

| Campo | Para qué |
|---|---|
| `id` | El mismo en todos los intentos |
| `attempt`, `firstFailedAt`, `publishedAt` | Qué intento es, cuándo falló la primera vez y cuándo se publicó |
| `done` | Partes ya hechas: lo que el handler apunte aquí le llega en el siguiente intento |
| `manual` | Lo ha vuelto a mandar un admin |

- **Partidos y recálculo**: se rehacen desde los partidos, así que repetirlos da lo mismo.
- **Notificaciones**: cada una se guarda con el evento del que viene (`eventKey`, único), y las que ya estaban se saltan. Si entretanto ha llegado otra más nueva del mismo grupo, no la pisa.
- **Push**: sale una sola vez por evento, y no sale si es un reintento de más de 3 h. Si es el auth el que está parado, el notifier lo vuelve a intentar a los 30 s, 2 min y 10 min (en memoria).

---

## RPC

### Cómo va una llamada

```mermaid
sequenceDiagram
    participant P as panel (accounts)
    participant A as api
    participant R as RabbitMQ
    participant W as worker
    P->>A: POST /admin/recalculate
    A->>R: worker.rpc · type=worker.recalculate · correlationId · replyTo · expira en 10 s
    R->>W: la petición
    W->>R: { ok: true, data: trabajo en cola } (al replyTo)
    R->>A: la respuesta (por correlationId)
    A->>P: 200 · IWorkerJob
    Note over A,W: Si nadie escucha en worker.rpc, RabbitMQ la devuelve (mandatory)<br/>y el api contesta 503 al momento
```

- **Direct reply-to** (`amq.rabbitmq.reply-to`): no hay cola de respuestas que mantener. Quien pregunta guarda las llamadas en vuelo por `correlationId` (`PendingCalls`).
- **La petición caduca** a la vez que el timeout de quien pregunta. Si el api ya se ha rendido, el worker no la ejecuta más tarde: nada de sincronizaciones «fantasma» diez minutos después.
- **`mandatory`**: si no hay cola (el worker está parado), RabbitMQ devuelve el mensaje y se sabe al momento, sin esperar al timeout.
- **`prefetch` 4** en el que contesta: un ping no espera a que acabe otra cosa.
- Si se cae la conexión, las llamadas en vuelo fallan con `unavailable`.

Respuesta: `{ ok: true, data }` o `{ ok: false, error: { code, message } }`.

| `code` | Qué ha pasado | En el api |
|---|---|---|
| `unavailable` | Nadie escucha o no hay conexión | 503 `WORKER_UNAVAILABLE` / `INGEST_UNAVAILABLE` / `BOT_UNAVAILABLE` |
| `timeout` | No ha contestado a tiempo | 503 `WORKER_TIMEOUT` / `INGEST_TIMEOUT` / `BOT_TIMEOUT` |
| `bad_request` | La petición ya no vale (p. ej. la vista previa ha cambiado) | 409 `WORKER_CONFLICT` / `BOT_CANNOT_SEND` |
| `unknown_method` | El otro es de una versión sin ese método | 501 `WORKER_OUTDATED` / `INGEST_OUTDATED` |
| `handler_error` | Su código ha fallado | 500 `WORKER_ERROR` / `INGEST_ERROR` |

El api siempre añade `message` legible para el panel.

### Métodos

Los métodos y sus tipos se declaran en shared como un mapa `{ método: { params, result } }`, así `rpc.call("worker.ping")` sabe qué devuelve.

**api → worker** (`WorkerRpc`, cola `worker.rpc`):

| Método | Params | Respuesta |
|---|---|---|
| `worker.ping` | — | `IWorkerPing`: versión, Node, desde cuándo, qué corre en la cola y cuántas esperan, y los 5 últimos trabajos |
| `worker.recalculate` | `{ requestedBy }` | Trabajo. Resultado `{ summary }` |
| `worker.job` | `{ id }` | El trabajo, o `null` si no lo conoce (se ha reiniciado) |
| `maintenance.list` | — | Mantenimientos disponibles |
| `maintenance.preview` | `{ name }` | Cuántos partidos cambiarían y una muestra con el marcador antes y después; en un borrado (`deletes`), cuántos registros y qué son (`items`) |
| `maintenance.apply` | `{ name, expected, requestedBy }` | Trabajo; `bad_request` si ya no son `expected` partidos |
| `totm.list` | — | Los meses que ya tocaba publicar, con cuántos derbis y su estrella |
| `totm.redo` | `{ period, announce, requestedBy }` | Trabajo; rehace el TOTM del derbi de ese mes |

**api → ingest** (`IngestRpc`, cola `ingest.rpc`; contesta una de sus réplicas):

| Método | Params | Respuesta |
|---|---|---|
| `ingest.ping` | — | `IIngestPing`: versión, réplica (`instance`), desde cuándo, cada cuánto pregunta a EA, si está preguntando ahora y sus últimos trabajos |
| `ingest.sync` | `{ requestedBy }` | Trabajo («Sincronizar ahora»). Resultado `{ summary, inserted }` |
| `ingest.job` | `{ id }` | El trabajo, o `null` si esa réplica no lo conoce |

- Los trabajos del ingest viven en la memoria de su réplica: su id es `réplica~uuid`.
- Por eso el api pregunta por ellos en la cola propia de esa réplica (`ingest.rpc.<réplica>`), no en la común. Si esa cola ya no existe, 404 (la réplica se ha ido).

**api → bot** (`BotRpc`, cola `bot.rpc`):

| Método | Params | Respuesta |
|---|---|---|
| `bot.info` | — | Su usuario, servidores y canales de texto (con categoría y si puede escribir) |
| `bot.test` | `{ channelId, requestedBy }` | Manda un mensaje de prueba; `bad_request` si no encuentra el canal o le faltan permisos |

**bot → api** (`ApiRpc`, cola `api.rpc`):

| Método | Params | Respuesta |
|---|---|---|
| `settings.get` | — | Los ajustes del club. El bot los pide al arrancar (reintenta cada 30 s) |

### Añadir un método

1. Declararlo en el mapa de shared (`WorkerRpc`, `IngestRpc`, `BotRpc` o `ApiRpc` en `types/admin.ts`) con sus `params` y su `result`.
2. Contestarlo: `rpc.handle("método", (params) => …)` en quien escucha (`apps/worker/src/events/rpc.ts`, `apps/ingest/src/rpc.ts`, `apps/discordbot/src/handlers/rpc.js`, `apps/api/src/services/events.service.ts`). Si es largo, que devuelva un [trabajo](#trabajos-del-panel).
3. Llamarlo: `rpc.call("método", params, { timeoutMs })` en el api, y convertir `RpcError` en HTTP como hacen los controladores de admin.

---

## Trabajos del panel

Lo que tarda (sincronizar, recalcular, aplicar un mantenimiento, rehacer un TOTM) no deja la petición abierta: el worker (o el ingest, al sincronizar) contesta al momento con el trabajo **en cola** (`@trueno-proclub-services/shared/jobs`). El panel lo sigue con `GET /admin/jobs/:id`:

- los del ingest (`réplica~uuid`): el api pregunta en la cola de esa réplica (`ingest.rpc.<réplica>`), porque el trabajo solo lo conoce ella;
- los demás: al worker.

```mermaid
sequenceDiagram
    participant P as panel
    participant A as api
    participant I1 as ingest (réplica a)
    participant I2 as ingest (réplica b)
    P->>A: POST /admin/sync
    A->>I2: ingest.sync (cola común: contesta una)
    I2-->>A: trabajo «b~3f…» en cola
    A-->>P: 200 · IWorkerJob
    P->>A: GET /admin/jobs/b~3f…
    A->>I2: ingest.job en ingest.rpc.b (no en la común)
    I2-->>A: en marcha / hecho
    Note over A,I1: Si la réplica b ya no está, su cola no existe:<br/>RabbitMQ lo devuelve y el api contesta 404
```

```mermaid
stateDiagram-v2
    [*] --> queued: el panel lo pide
    queued --> running: le toca en la cola
    running --> done: con su resumen
    running --> failed: con el error
```

- En el worker, todo lo que toca stats va por la **cola de una en una** (`runExclusive`), con nombre (`process`, `periodic`, `recalculate`, `totm`, `maintenance`, `startup`): por eso un trabajo puede esperar «en cola» detrás de otro.
- **Pulsar dos veces no encola dos**: si ya hay uno igual esperando, se devuelve ese.
- Se guardan en memoria los 30 últimos. Si el worker o el ingest se reinicia a mitad, se pierden y el panel lo dice («no se sabe cómo acabó»).
- Cada cambio de estado se publica (`worker.job`). Con notifier, el panel lo ve al momento, también los de otro admin; sin él, lo consulta cada 2 s.

---

## Ajustes del club

La pestaña «Bot y avisos» del panel guarda un documento por club (`club_settings`): qué anuncia el bot y dónde, si el ingest sincroniza solo y el aviso de la web. Endpoints en [API](API#admin).

```mermaid
sequenceDiagram
    participant P as panel
    participant A as api
    participant B as bot
    participant N as notifier
    participant W as web
    P->>A: PUT /admin/settings
    A->>A: normalizeSettings + guardar
    A-)B: settings.changed
    A-)N: settings.changed
    N-)W: notice (solo el aviso de la web)
    Note over B: Al arrancar los pide por RPC (settings.get)
    Note over A: El ingest (pausa) los lee de la base cuando le toca
```

- Se validan siempre con `normalizeSettings` (shared, con tests): lo que falta o no vale se queda por defecto. Un campo nuevo sale con su valor por defecto sin migraciones.
- **Por defecto, todo como antes**: solo el TOTM, en los canales de `config.js` del bot. Partidos, momentos y logros salen apagados.
- Mientras el bot no tiene los ajustes (api caído), usa los de por defecto.

---

## Notifier: directo en las webs

[`apps/notifier`](https://github.com/eltrueno/TruenoProClubServices/tree/main/apps/notifier) escucha el RabbitMQ de **cada club** en una cola temporal (no le quita nada al bot ni al worker) y lo reenvía a los navegadores por **SSE** (`EventSource`).

| Ruta | Quién | Qué manda |
|---|---|---|
| `GET /events?clubs=city,united` | Cualquiera | Lo público de esos clubes (sin `clubs`, de todos). Con sesión (la cookie), además las notificaciones de la cuenta |
| `GET /events/admin` | Admins (cookie de sesión validada contra el auth; 401 / 403 si no) | Todo, de todos los clubes, más lo del worker |
| `POST /presence?client=<id>&topic=<tema>&label=<nombre>` | La web (con el `clientId` de su `ready`) | Qué se está viendo: `match:<id>`, `player:<id>` o `totm`; sin `topic`, nada. `label` («City 4-1 Rival»), solo para el panel. Sin cuerpo: no hay preflight |
| `POST /leave?client=<id>` | La web, al cerrarse o al cambiar de conexión | Fuera esa conexión ya (sin esto, Cloudflare tarda unos 25 s en avisar, y salía repetida) |
| `POST /alive?client=<id>&hidden=0\|1` | La web (si conectó con `alive=1`), cada minuto | Sigue ahí, y si está en segundo plano (`hidden`; también al cambiar): entonces sigue recibiendo todo, pero no cuenta como gente ni como mirando. Las conexiones con `alive=1` que pasan 3,5 min sin decirlo se cortan: son las que se quedan colgadas en Cloudflare cuando un móvil se duerme o cambia de red (si no, «En directo ahora» solo subía). `404`: esa conexión ya no existe, la web reconecta. La web solo lo manda si el `ready` trae `alive: true` (un notifier viejo no lo trae) |
| `GET /clients` | Admins (cookie de sesión) | Las conexiones a las webs, una a una (`ILiveClient`): cuenta, IP (`CF-Connecting-IP`), navegador, sistema, qué mira y desde cuándo. En memoria: ni se guarda ni sale en los logs |
| `POST /broadcast` `{ clubs?, text, url? }` | Admins (cookie de sesión) | Aviso puntual a quien esté ahora en la web de esos clubes (sin `clubs`, todos): texto hasta 140, enlace solo `https://`. Uno cada 5 s como mucho; contesta a cuántos ha llegado |
| `GET /notifications?club=city&before=<ISO>` | Con sesión | Las notificaciones de la cuenta (de ese club o de todas): las sin leer, de 30 en 30, y las últimas 10 leídas: `{ items, history, unread, more }` |
| `GET /notifications/history?of=&unread=1&cursor=` | Con sesión | El historial: todas, leídas o no, de la más nueva a la más vieja, de 30 en 30. `of`: un club, `market` o `account` (sin él, todo). `{ items, next, unread }`; `next` es el `cursor` de las siguientes (null: no hay más) |
| `POST /notifications/read` `{ ids }` \| `{ all: true, club? }` | Con sesión | Las marca como leídas (también en las demás pestañas y dispositivos, en directo). Devuelve `{ unread }` |
| `POST /inbox/market` `{ discordId, event, listingId, listingKind, title, who?, section?, url? }` | El bot del mercado (`Authorization: Bearer <MARKET_INBOX_TOKEN>`) | Algo de los anuncios de alguien (ver abajo, `market`). Si su Discord tiene cuenta, le llega como el resto. Contesta 202 `{ delivered }` |
| `GET /stream` | Cualquiera | El directo de Twitch de ahora (`IStreamInfo`: título, categoría, espectadores, `startedAt`, `url`, `thumbnail` con `{width}` y `{height}` por poner), o `null` si no hay. Con el formato del api: `{ status, response }` |
| `GET /health` | — | Clientes conectados, si cada club tiene su RabbitMQ y si la base de las notificaciones está conectada (`inbox`) |

### Eventos que llegan al navegador

Cada evento lleva `id` (`<arranque>-<n>`), `event` (su tipo) y `data` (`LiveEvent` de shared, con `club`). Los traduce `src/mapEvent.ts`, con tests.

| `event` | Canal | Qué es |
|---|---|---|
| `ready` | todos | Al conectar: `{ clubs, admin, clientId, missed, user }` (`clientId`, para `/presence`; nuevo en cada conexión. `user`: llegan las notificaciones de la cuenta. `alive`: hay que mandar `POST /alive`) |
| `match.new` | público | El partido con sus momentos |
| `totm.new` | público | El mes y su estrella |
| `achievement` | público | Logro conseguido, con `category`, `icon` y `at` para pintarlo sin pedir nada. **Los ocultos van sin nombre** (`name: null`): no se destripan |
| `notice` | público | Los ajustes públicos de la web han cambiado: el aviso (`null`: ya no hay) y el directo (`live`). De los ajustes solo sale esto: los canales del bot no |
| `broadcast` | público | Aviso puntual del panel. Sin `id`: no se guarda ni le llega a quien conecte después |
| `stream` | público | El directo de Twitch: `{ club: "*", stream }` (`null`: no hay). Es del canal, llega a todas las webs. Al conectar y cada vez que cambia algo; sin `id`: no se guarda |
| `worker.job` | admin | Un trabajo del panel ha cambiado de estado |
| `worker.sync` | admin | Ha terminado una sincronización |
| `live.stats` | admin | «En directo ahora»: conectados por web (aparte, los de segundo plano en `background` y los robots en `bots`) y qué miran (con su nombre). Al conectar y cada vez que cambia (como mucho cada 5 s); sin `id` |
| `notification` | esa cuenta | Una notificación nueva (`item`) y la que pisa (`replaces`). Sin `id`: la web pide la lista en cada conexión |
| `notification.read` | esa cuenta | Ha marcado como leídas unas (`ids`) o todas (`ids: null`) de `club` (`"*"`: de todos) |
| `presence` | quien mira lo mismo | `{ topic, count }`: cuántos están en esa ficha o en el TOTM. Sin `id` (no se guarda ni se repite al reconectar) y agrupado cada medio segundo |

### Que no se corte y no se pierda nada

- **Un `ping` cada 25 s** (un evento sin `id`, no un comentario): Cloudflare corta las conexiones a los 100 s sin datos, y así la web sabe que la conexión sigue viva.
- **La web vigila la conexión** (`useLiveEvents`): con la pestaña en segundo plano, el móvil bloqueado o el ordenador suspendido, el navegador puede cortarla o congelarla sin avisar.
  - Si pasan 70 s sin nada, la da por muerta y reconecta. También lo mira al volver a la pestaña y al recuperar la red.
  - Si el navegador se rinde, reintenta cada vez más espaciado (hasta 1 min).
  - Al reconectar pide lo perdido (`?lastEventId=`) y, si ha estado fuera más de 2 min o el notifier avisa de que no ha podido reponerlo todo (`missed` en `ready`), lo cargado se vuelve a pedir (`onLiveResync`). El panel de admin de accounts hace lo mismo.
  - Los avisos emergentes no empiezan a contar para irse hasta que vuelves a la pestaña.
- **Reconexión**: el navegador se reconecta solo a los 5 s (`retry`) y manda `Last-Event-ID`. El notifier le reenvía lo que se perdió, de la última hora y del mismo arranque (`src/hub.ts`, con tests). Tras reiniciar el notifier no hay nada que recuperar: el `ready` lleva `missed: true` (también si el buffer ya no llega tan atrás) y la web recarga lo que enseña.
- **Suscripción a RabbitMQ que no se queda sorda** (`packages/mq`): si se cierra el canal de un consumidor o RabbitMQ lo cancela con la conexión todavía viva, se vuelve a montar solo (antes solo se recuperaba si caía la conexión entera). Vale también para los consumidores del api y del worker.
- Cabeceras sin buffer (`Cache-Control: no-transform`, `X-Accel-Buffering: no`): cada evento sale al momento.
- CORS solo para `ALLOWED_ORIGINS`, con credenciales. Por encima de `MAX_CLIENTS`, 503 `TOO_MANY_CLIENTS`.

### En las webs

- **Web del club**: `useLiveEvents()` abre **una conexión por visita**, que sigue viva al cambiar de página.
  - **La página se pone al día sola**: con un partido nuevo, todo lo ya cargado en la visita (portada, partidos, plantilla, stats, miembros) se vuelve a pedir en silencio, sin esqueleto (`refreshLiveData` en `cachedResource.ts`). La ficha de un jugador que ha jugado y la página del TOTM (con `totm.new`) recargan lo suyo. Si una recarga falla, se queda lo que había. **Repartido en el tiempo** (`spreadLoad`, hasta 15 s al azar): el evento llega a todos a la vez y así el api no se lleva el pico entero.
  - **Avisos abajo a la derecha** (`LiveToasts`): partido nuevo, TOTM nuevo y tus logros.
  - **La campana** (`useNotifications`), dentro de la pastilla de la cuenta: tus notificaciones de este club, guardadas en el notifier ([ver abajo](#notificaciones-de-cada-cuenta-campana-y-push)). El navegador no calcula nada.
    - La lista se pide al entrar y en cada conexión del directo; lo nuevo llega con `notification`.
    - Marcar como leída (una o todas) va al notifier y desaparece al momento en tus otras pestañas y dispositivos.
    - Debajo, **«Leídas»**: las últimas 10 que has leído o descartado, en gris. El número, las que no has leído.
  - **«· N viendo ahora»** (`LiveViewers`) en la línea de datos de la ficha de un partido, de un jugador y del TOTM, solo si hay alguien más.
  - **El aviso de la web** es una barra fija abajo que se ve siempre que haya aviso, y cambia al momento.
  - **Los avisos puntuales** del panel (`broadcast`) salen como aviso emergente, con su enlace, 15 s.
  - **Interruptores** (ajustes del club › `web.live`, desde «Bot y avisos»): el directo entero (apagado, la web ni conecta y a quien esté se le corta), «N viendo» y el aviso de partido nuevo. La web los lee de `/settings/public` antes de conectar (`lib/publicSettings.ts`, una petición por visita compartida con el aviso) y le llegan en directo con `notice`.
- **Panel (accounts) › Sistema › En directo ahora** (`AdminLiveNow.vue`): conectados en cada web y qué miran, y el formulario del aviso puntual.
  - **Robots** (Googlebot, navegadores sin ventana, scripts…): se reconocen por el User-Agent (`clientInfo.ts`) y no cuentan como gente.
  - **«Ver conexiones»**: cuenta, IP y navegador de cada una. Oculto por defecto; hasta que no se pulsa, no se pide. Está contado en la política de privacidad.
- **Panel (accounts)**: la pestaña Sistema escucha `/events/admin` (insignia «En directo»). Sin notifier, sigue consultando cada 2 s.
- Sin `PUBLIC_NOTIFIER_URL`, las webs van igual, solo que sin directo.

### Notificaciones de cada cuenta: campana y push

Lo que le pasa a cada uno (sus logros, sus partidos, sus rachas…) se guarda y se manda por push. Cada cuenta elige qué y dónde en accounts › Ajustes › **Notificaciones** ([WEB.md](WEB)).

```
worker / api ──RabbitMQ (notifier.inbox)──▶ notifier ──▶ notifications (base compartida)
                                               ├──▶ sus pestañas (SSE, todas las réplicas)
                                               └──POST /api/v1/push/send──▶ auth ──Web Push──▶ móvil (sw.js)
```

| Tipo | Qué | De dónde | Grupo (se pisan) | Push por defecto |
|---|---|---|---|---|
| `achievement` | 🏆 Logro / 📈 hito | `player.achievement.unlock.*` con `userId` | — | Sí |
| `match` | Tu partido: resultado, goles, nota, MVP | `player.match` | `match`: queda el último | No |
| `streak` | Tus rachas: crecen o se cortan | `player.match` | `streak:<tipo>` | Sí (solo cuando crecen) |
| `teamStreak` | Rachas del equipo | `team.streak` | `team-streak:<tipo>` | No |
| `totm` | Sales en el TOTM del derbi o en su cara B (de todos los clubes, como el mercado) | `totm.player` | — | Sí |
| `account` | Vínculo, solicitud rechazada, foto, nivel nuevo, títulos que ganas o te quitan, votación del jugador del mes | `account.update` | `account-link` / `account-photo` / `account-level` / `title-<carrera>-<periodo>` / `month-vote` | Sí |
| `admin` | 🔗 Alguien pide vincular su cuenta, o 🙈 ocultar su jugador. Lleva a accounts › Admin › Solicitudes | `account.link.request` | `link-request:<cuenta>` / `hide-request:<cuenta>`: queda la última de cada uno | Sí, solo a los admins |
| `stream` | 🔴 Empieza un directo en Twitch | El notifier, que pregunta al auth (ver abajo) | `stream`: queda el último | **No, y tampoco en la campana**: solo a quien lo enciende |
| `market` | Tus anuncios del mercado: te escriben (`interest`), encaja uno (`match`), caduca (`expiring` / `expired`), un admin lo mueve o lo borra (`moved` / `deleted`) | El bot del mercado, por HTTP (`POST /inbox/market`) | `market-expiry:<anuncio>` / `market-mod:<anuncio>` | Sí |

- **De evento a notificación**: `src/notifications.ts` (con tests): qué se guarda, el texto del push y a dónde lleva.
- **Solicitudes**: el notifier pregunta al auth quiénes son admins (`GET /api/v1/notify/admins`); si no contesta, usa los de la última vez.
- **Primeros pasos completados**: del api, una sola vez. Dice lo que ha ganado y lleva a Editar perfil.
- **Nivel nuevo**: lo mira el worker tras cada sincronización, sumando todos los clubes y la cuenta. Apunta en `players.notifiedLevel` (base compartida) el más alto ya avisado: la primera vez no avisa, no repite si un recálculo baja y sube los CasePuntos, y con varios workers avisa uno solo.
- **Títulos en juego** ([API](API#títulos-en-juego)): el worker avisa a quien se lo lleva y a quien se lo quitan, como mucho una vez al día por título (`club_titles.notices`); si cambia antes, espera. Al acabar el mes avisa a quien lo ha ganado. La primera vez que se calculan en un club no avisa.
- **Jugador del mes** ([API](API#jugador-del-mes)): el día 1 a las 10:00, a todas las cuentas con jugador, que ya se puede votar; al día siguiente del cierre, también a las 10:00, al ganador.
  - Es de la comunidad: se guarda con `NOTIFY_COMMUNITY`, como lo del mercado, aunque llegue por el club cuyo worker lo haya mandado.
  - Lo manda un solo worker (lo apunta en `month_awards`). Si RabbitMQ no responde, se reintenta en la siguiente vuelta.
- **Qué se lee en las webs**: `notificationView` (shared, con tests), el mismo en la campana y en el historial de accounts (`/notificaciones`). Un logro lleva a ese logro en la ficha (`&logro=`) y lo del mercado sin enlace a Discord, a su anuncio (`/mercado?anuncio=`).
- **El mercado** es de la comunidad, no de un club: se guarda con `club: "community"` (`NOTIFY_COMMUNITY`) y sale en la campana de todas las webs («marcar todas» en una también las marca). El bot solo sabe el Discord: el notifier busca la cuenta en el auth (`GET /api/v1/accounts?discordIds=`, 10 min en caché, `src/accounts.ts`).
- **Qué quiere cada cuenta**: el notifier se lo pregunta al auth (`POST /api/v1/notify/prefs`, `src/prefs.ts`). Si no contesta, los valores por defecto.
- **Se guardan** en `notifications` (base compartida, `src/store.ts`): `userId`, `club`, `kind`, `group`, `data`, `createdAt`, `readAt`. Se borran solas a los 90 días.
  - Las del mismo grupo se pisan **mientras no se leen** (las leídas se quedan en el historial): la racha de 7 pasa a 8, la cortada sustituye a la que estaba en marcha, el último partido al anterior.
- **Push juntado**: lo de un partido llega seguido (tu partido, tus logros, tus rachas). Se espera 4 s por cuenta y club y sale uno solo, con el partido de título («✅ Victoria 3-1 contra Rival» · «2 goles · 🏆 Doblete · 🔥 4 victorias seguidas»). Solo logros: «🏆 3 logros nuevos». Lo de la cuenta sale al momento.
- **Varias réplicas**: los eventos de las cuentas llegan por `notifier.inbox`, durable y compartida (cada uno lo trata una réplica). Lo que va a las pestañas (`notifier.user`, `notifier.read`) se publica en RabbitMQ y cada réplica lo manda a las conexiones de esa cuenta que tenga.
- **El `userId` no sale a las webs**: `mapEvent` no lo copia y los eventos de las cuentas no se reenvían. A cada conexión solo le llega lo de su cuenta.
- **El auth** guarda las suscripciones (`push_subscriptions`), qué quiere cada cuenta (`notify_prefs`) y manda el push ([AUTH.md](AUTH#notificaciones-push-interno)).
- Sin `MONGO_URL` en el notifier no hay campana (el push sí sale). Sin `AUTH_API_TOKEN`, o sin claves VAPID en el auth, no hay push. Sin `MARKET_INBOX_TOKEN`, no llega nada del mercado.

### El directo de Twitch

`src/stream.ts` (con tests) le pregunta cada minuto al auth si el canal está en directo (`GET /api/v1/twitch/stream`, [AUTH.md](AUTH#el-directo-de-twitch)). El auth ya tiene las claves de Twitch: el notifier no necesita ninguna variable nueva, solo su `AUTH_API_TOKEN` de siempre. No hace falta permiso del canal.

- **A las webs**, el evento `stream`: al conectar y cuando empieza, acaba o cambia algo (título, espectadores…).
- **Acabado, a la segunda**: Twitch a veces lo da por acabado un momento. Si no se puede preguntar, se queda como estaba 10 min.
- **El aviso**, una sola vez por directo, a quien lo ha encendido (`GET /api/v1/notify/audience?kind=stream`): en la campana y por push.
  - Se apunta en `stream_state` (base compartida), así que avisa una sola réplica y no repite al reiniciar.
  - Si se corta y vuelve antes de una hora es el mismo directo, aunque Twitch le dé otro id.
  - Con más de 20 min empezado no se avisa (el notifier acaba de arrancar).
- **Lo que no se sabe**: quién está jugando ahora mismo. EA publica cada partido al acabar.

### Lo que no hace (todavía)

- **Avisos del panel por push** y **mensajes por Discord** (MD del bot).
- Avisos que dependen solo del auth («te han cambiado el rol»): el auth no está conectado a RabbitMQ.
- El aviso puntual queda en el registro de acciones (`notice.broadcast`) por el auth, con el mismo `AUTH_API_TOKEN`; si el auth no contesta, solo sale en el log del notifier.


---

## Despliegue y problemas típicos

**Variables**

| Servicio | Variables |
|---|---|
| api, ingest, worker, bot | `RABBITMQ_URL`: el vhost **del club**, el mismo en los cuatro |
| ingest | `MONGO_URL` (la base del club, la del worker), `CLUBID`, `PLATFORM`, `INGEST_INTERVAL` |
| notifier | `CLUBS=city=amqp://…/city;united=amqp://…/united`, `ALLOWED_ORIGINS` (las webs de los clubes y accounts), `AUTH_URL`, `PORT` (3500), `MAX_CLIENTS` (2000) |
| notifier (notificaciones) | `AUTH_API_TOKEN`: token de API creado en el panel con el nombre `notifier` (push y preferencias). `MONGO_URL`: con `readWrite` en la base compartida (`SHARED_DB_NAME`, por defecto `tpcs27_shared`). `MARKET_INBOX_TOKEN`: el del bot del mercado (lo mismo en su `TPCS_NOTIFY_TOKEN`). Opcionales: `ACCOUNTS_URL`, `CLUB_WEB_URL` (`https://{club}.casemuro.stream`) |
| auth (push) | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (`npx web-push generate-vapid-keys`, una vez), `VAPID_SUBJECT` (opcional). `PUSH_TOKEN_NAMES` (por defecto `notifier`): tokens que pueden mandar push y leer las preferencias |
| web (variables del repo, también en los repos satélite) | `PUBLIC_NOTIFIER_URL` |
| accounts (variables del build en Cloudflare) | `PUBLIC_NOTIFIER_URL` |

**Orden al desplegar**: primero el api (los ajustes salen de él), luego el worker y el bot, y el notifier cuando sea. Un api antiguo sigue funcionando con un worker nuevo: los eventos se mantienen.

**Al pasar a la bandeja** (una vez): **shared** y el **auth** primero (prefs unificadas, `/api/bell` fuera), luego el **notifier** con `MONGO_URL`, el **worker** (eventos `player.match`, `team.streak`, `totw.player`) y por último las **webs** y **accounts**. La campana empieza vacía: lo de antes no se importa. La colección `bell_state` del auth ya no la usa nadie y se puede borrar.

**Al pasar al ingest** (una vez): primero el **api** (su «Sincronizar ahora» ya va al ingest), luego el **worker** nuevo (deja de preguntar a EA y marca lo de antes como procesado) y por último el **ingest**, con las mismas `MONGO_URL`, `RABBITMQ_URL`, `CLUBID` y `PLATFORM` que tenía el worker. Mientras el ingest no está, no entran partidos; al arrancar, pregunta a EA enseguida.

| Síntoma | Causa probable |
|---|---|
| El panel dice «el worker no está escuchando» | Worker parado, sin conexión con RabbitMQ, o el api en otro vhost que el worker |
| «El worker es de una versión anterior» | El api es más nuevo que el worker: falta reconstruir el worker |
| El panel dice «el ingest no está escuchando» / no entran partidos | Ingest parado, sin RabbitMQ o en otro vhost. Los partidos de EA no se pierden: los coge en cuanto vuelva (EA da los últimos) |
| Entran partidos pero no salen stats ni avisos | El worker está parado o sin RabbitMQ: los partidos esperan en `worker.match-ingested` y en la base (`processedAt: null`); los procesa al volver |
| El panel dice «tareas sin hacer» | Algo ha fallado las cuatro veces: el motivo sale en la lista. Arreglado eso, «Reintentar» |
| El bot no da canales en el panel | Bot parado, sin `RABBITMQ_URL`, o en otro vhost |
| Los ajustes no llegan al bot | `notified: false` al guardar (RabbitMQ no contestó): los cogerá al reiniciar |
| La web no recibe nada en directo | Falta `PUBLIC_NOTIFIER_URL` en el build, o su origen no está en `ALLOWED_ORIGINS` del notifier |
| La campana no enseña nada | Notifier sin `MONGO_URL` (`/notifications` da 503 `INBOX_DISABLED`; `/health` › `inbox`), el usuario de Mongo sin permiso en la base compartida, o el worker antiguo (no publica `player.match`) |
| Notifier: `Expected ConnectionOpenOk; got <ConnectionClose>` | RabbitMQ rechaza la conexión: usuario o contraseña mal, o el usuario sin permisos en ese vhost (`rabbitmqctl list_permissions -p <vhost>`) |
| Notifier: falta un club en «clubes: …» al arrancar | Esa entrada de `CLUBS` está mal escrita: sale un aviso «CLUBS: ignorado …». En compose, `- CLUBS=a=…;b=…` sin comillas (ahora se quitan solas) |
| `/events/admin` da 401 | La cookie de sesión no llega: el notifier tiene que estar en un subdominio de `casemuro.stream` |
| Notifier: «Sin AUTH_API_TOKEN» al arrancar | Falta el token: no se manda ningún push |
| Notifier: `push … no enviado: auth respondió 403` | El token no se llama como dice `PUSH_TOKEN_NAMES` del auth (por defecto, `notifier`) |
| Notifier: `registro del aviso: el auth respondió 403` | El token no está en `AUDIT_TOKEN_NAMES` del auth (por defecto, `market,notifier`) |
| Notifier: `push … no enviado: auth respondió 503` | El auth no tiene claves VAPID (dice «Push notifications: disabled» al arrancar) |
| Llega la prueba pero no los logros | El jugador no está vinculado a esa cuenta, ese tipo está apagado en la cuenta, o el worker es anterior (no manda `userId`) |
