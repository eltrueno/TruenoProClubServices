# TPCS — Endpoints

Referencia de los dos servicios HTTP del monorepo:

- **REST API** (`apps/api`) — una por club: `https://api-city.casemuro.stream`, `https://api-united.casemuro.stream` (y en `/api` de cada web)
- **Auth service** (`apps/auth`) — `https://auth.casemuro.stream`

Los tipos de todas las respuestas están en `packages/shared` (`IClubMember`, `IMatch`, `IPlayerStats`, `ITotm`, `IAchievementUnlocked`, `IPlayerProfile`, `ApiResponse<T>`…).

---

## Conceptos

- **`playerId`**: id del jugador en EA (personaId). Es la clave de todo lo relacionado con un jugador y no cambia aunque cambie de nombre. Sale de `clubs/matches` de EA (clave del objeto `players[clubId]`).
- **`playerName`**: último gamertag visto para ese `playerId`. Solo para mostrar. Los miembros guardan además `nameHistory[]`.
- **Sesión**: la pone el auth service en una cookie de dominio `.casemuro.stream`. Las rutas protegidas del api la validan reenviándola a `AUTH_URL/api/auth/get-session`; la web tiene que hacer `fetch(..., { credentials: "include" })`.
- **Minutos mínimos**: un jugador con menos de 15' (`secondsPlayed < 900`, `MIN_SECONDS_PLAYED`) se guarda en el partido, pero ese partido no cuenta para sus stats, medias, logros ni TOTM.
- **Partido nulo** (`voided: true`): nadie de ninguno de los dos equipos llega a 15'. Se guarda y se devuelve como cualquier otro, pero no cuenta para nada (stats, logros, medias, TOTM, rachas de la web). `voidedBy`: `auto` (por los minutos) o `admin` (marcado o desmarcado a mano, ver `PUT /admin/matches/:matchId/voided`).
- **Abandono en amistosos**: EA no marca `winnerByDnf` en amistosos, pero sí fuerza el 3-0 al que se va. El worker lo pone si el partido se cortó antes del minuto 80 **y** hay ese 3-0 forzado que no cuadra con los goles de los jugadores; pierde el que se fue y se guarda el marcador real, como en liga.
- **Base compartida** (`SHARED_DB_NAME`, por defecto `tpcs27_shared`): además de la base de cada club (`MONGO_URL`), hay una común a todos los clubes para lo que es de la persona y no del club. Cuelga de la misma conexión (`useDb`), así que el usuario de Mongo de cada club solo necesita `readWrite` también sobre ella. Colecciones `players` (`IPlayerIdentity`: `playerId, userId, imageUrl`), `link_requests`, `club_titles`, `month_votes` y `month_awards`.
- **Vinculación cuenta ↔ jugador** (`IPlayerIdentity.userId`, global): la misma cuenta es el mismo jugador en todos los clubes. La hace un admin, bien directamente (`PATCH /admin/members/:playerId`), bien aprobando una **solicitud** que el propio usuario crea desde "Mi jugador" en accounts.casemuro.stream (`POST /members/me/link-request`, en el api de un club donde aparece el jugador). Colección `link_requests` en la base compartida (`ILinkRequest`: `id, userId, userName, userImage, playerId, playerName, status: pending|approved|rejected, createdAt, resolvedAt, resolvedBy`). Un usuario solo puede tener una solicitud pendiente y una cuenta solo puede estar vinculada a un jugador (índice único en la base compartida). Cada api solo devuelve las pendientes de jugadores de su plantilla; el panel admin (accounts.casemuro.stream/admin) pide las de cada club al api de ese club.
- **Cuentas borradas:** las cuentas están en la base del auth y la vinculación en la compartida, así que borrar una cuenta no toca la vinculación por sí solo. accounts desvincula el jugador antes de borrar (`DELETE /members/me/identity`) y, como red de seguridad, cada api repasa cada `IDENTITY_CLEANUP_HOURS` (24 por defecto) los vínculos: pregunta al auth (`GET /api/public/users`, en lotes de 50) qué cuentas existen y, de las que no, libera el jugador y borra lo que quede de ellas en la base compartida: solicitudes (también las resueltas), notificaciones, votos, logros de cuenta y, en `players`, lo que eligió o hizo esa cuenta (`style`, `steps`, `sub`). Eso último no se borra en el `DELETE`, porque va antes de borrar la cuenta y podría fallar. Si el auth falla, si no aparece ninguna de las cuentas consultadas o si de golpe faltaran más de la mitad (3 o más), no toca nada y lo deja en el log.
- **Jugadores ocultos** (`IPlayerIdentity.hidden`, global): quien no quiere salir en las webs.
  - Con jugador vinculado, lo pide desde su cuenta (`PUT /members/me/visibility`) y lo aprueba un admin, como la vinculación. A cualquier otro, también un rival, lo oculta un admin (`PUT /admin/players/:playerId/hidden`).
  - No tiene ficha (`404`) ni sale en `/members`, `/ranking`, `/styles` ni entre los candidatos a jugador del mes. En partidos, TOTM y títulos queda con sus números y `playerName: "Jugador oculto"`, sin foto ni `userId`.
  - Lo aplica un solo sitio, delante de todas las rutas (`middleware/hidePlayers.ts`): una ruta nueva no tiene que hacer nada, siempre que el objeto con el nombre lleve `playerId`. Quedan fuera `/admin` y `/members/me`. Las páginas y las imágenes de compartir lo hacen en `routes/share.ts`.
  - El worker publica sus partidos y TOTM ya sin su nombre, y no anuncia sus logros (tampoco se le avisa a él).
  - Los textos para buscadores de las webs se hacen al publicarlas: el nombre desaparece de ellos en la siguiente publicación.
- **Fotos** (híbrido): cada jugador tiene una foto **global** (`IPlayerIdentity.imageUrl`, la ven todos los clubes) y cada club puede taparla con **la suya** (`members.imageUrl`). El api devuelve en `IClubMember.imageUrl` la efectiva (la del club si la hay, si no la global) e `imageSource: "club" | "global" | null` para saber de dónde sale.
- **Migración**: al arrancar, el api pasa una sola vez el vínculo y las fotos de `members` a la base compartida y copia allí las `link_requests` (marca `shared-player-identity-v1` en la colección `migrations` de la base del club). Lo que ya haya en la global no se pisa; si la global ya tiene otra foto, la del club se conserva como propia.

---

## REST API (`apps/api`)

### Formato de respuesta

```json
{ "status": { "code": 200, "message": "Ok" }, "response": … }
```

Errores: `{ "status": { "code": 400 | 401 | 403 | 404 | 500 | 502, "message": "ERROR_…" } }`.

Excepción: `GET /club` devuelve `{ "status": 200, "response": … }` o `{ "status": 400 }` (formato heredado).

### Club

| Método | Ruta | Descripción |
|---|---|---|
| `GET` | `/club` | Info + stats globales del club (`IClub`). Caché en Mongo con TTL `CLUB_CACHE_MS`: caducada, se sirve igual y se refresca por detrás (solo espera a EA si no hay nada guardado). Si EA falla se sirve la caché aunque esté caducada y no se reintenta hasta `CLUB_RETRY_MS`. Nunca pisa datos buenos con una respuesta vacía de EA. |

### Miembros

| Método | Ruta | Auth | Descripción |
|---|---|---|---|
| `GET` | `/members` | — | Lista de miembros (`IClubMember[]`), ordenada por nombre. |
| `GET` | `/members/stats` | — | `{ official: IPlayerStats[], friendly: IPlayerStats[] }` de todos los jugadores. Un doc por jugador **y posición**. |
| `GET` | `/members/stats/:type` | — | `type` = `official` \| `friendly`. |
| `GET` | `/health` | — | Si el api funciona (lo mira la [página de estado](STATUS)): `{ clubId, db, sync: { at, ok, intervalSec } \| null }`. `sync`: la última vez que se preguntó a EA. 503 si la base no contesta. Sin caché. |
| `GET` | `/settings/public` | — | Lo público de los ajustes del club: `{ notice: { text, tone } \| null, live: { enabled, viewers, matchToasts } }` (el aviso de la web y el directo; ver `/admin/settings`). Cacheado 1 min. |
| `GET` | `/members/me` | sesión | Miembro vinculado a la cuenta con sesión (`IClubMember` o `null`). `null` también si la cuenta tiene jugador pero no ha jugado en este club. |
| `GET` | `/members/me/identity` | sesión | Jugador de la cuenta en una sola petición: `{ playerId: string \| null, member: IClubMember \| null }`. `playerId` es el EA ID vinculado (global, juegue o no en este club) y `member` su miembro aquí si juega en este club. Distingue "sin vincular" de "vinculado, pero sin partidos aquí". |
| `DELETE` | `/members/me/identity` | sesión | La cuenta suelta su jugador y retira su solicitud pendiente: `{ unlinked: boolean }`. Lo llama accounts justo antes de borrar la cuenta. Volver a vincularlo exige una solicitud aprobada por un admin. |
| `GET` | `/members/me/link-request` | sesión | Solicitud de vinculación pendiente de la cuenta (`ILinkRequest` o `null`). |
| `POST` | `/members/me/link-request` | sesión | Body `{ "playerId": string }`. Crea la solicitud (sustituye a la pendiente anterior si la había). `404` si el jugador no existe, `409 ALREADY_LINKED` si la cuenta ya tiene jugador, `409 PLAYER_TAKEN` si el jugador ya tiene cuenta. Avisa a los admins (`account.link.request`). |
| `DELETE` | `/members/me/link-request` | sesión | Cancela la solicitud pendiente. `{ cancelled: boolean }`. |
| `GET` | `/members/me/visibility` | sesión | Si mi jugador está oculto en las webs: `IMyVisibility` = `{ hidden, request }` (`request`: la solicitud pendiente de ocultarlo, o `null`). |
| `PUT` | `/members/me/visibility` | sesión | Body `{ "hidden": boolean }`. `true` crea la solicitud (y avisa a los admins); `false` la retira o vuelve a enseñar el jugador al momento. Devuelve lo mismo que el `GET`. `409 NOT_LINKED` sin jugador, `409 ALREADY_HIDDEN` si ya lo está. |
| `GET` | `/members/me/style` | sesión | Marco, fondo y título de mi jugador, lo que tengo para elegir en este club y mis meses de sub (`IMyPlayerStyle`; `subMonths` es `null` si no lo soy). `null` sin jugador vinculado. |
| `PATCH` | `/members/me/style` | sesión | Body `{ "frame"?, "background"?, "title"? }`. Los cambia (`null` = automático o ninguno; lo que no venga no se toca). 403 `STYLE_LOCKED` si no está desbloqueado, 409 `NOT_LINKED` sin jugador. |
| `GET` | `/members/me/steps` | sesión | Primeros pasos de mi cuenta (`IFirstSteps`): `{ done, completedAt }`. `done`: los hechos (`link`, `card`, `chemistry`, `compare`, `month`); vacío sin jugador vinculado. |
| `POST` | `/members/me/steps` | sesión | Body `{ "step": "chemistry" \| "compare" \| "month" }`: los que son visitar un sitio. Los demás los apunta el api. 409 `NOT_LINKED` sin jugador, 409 `VOTE_OPEN` si es `month` y se está votando (cuenta al votar). |
| `GET` | `/members/by-user?ids=a,b` | — | Jugador vinculado a cada cuenta: `[{ userId, playerId }]`, solo las que tienen uno (las demás no vienen). Máx. 100 ids; `400` sin ids o con más. La vinculación es global: responde lo mismo el api de cualquier club. Lo usa el auth service para `GET /api/v1/accounts`. |
| `GET` | `/members/:playerId` | — | Perfil completo (`IPlayerProfile`): `{ member, stats: { official, friendly }, achievements, progress, account, totm }`. `totm`, los TOTM del derbi en los que ha salido, del último al primero (`ITotmAppearance[]`). `achievements` son sus logros de club en este club; `account`, sus logros de cuenta y puntos (`IAccountAchievements`), o `null` si no tiene cuenta vinculada o la base compartida no responde. 404 si no existe. |

`progress` (y `account.progress`) dice cuánto le falta para cada logro acumulativo que aún no tiene, o para el siguiente escalón de un hito: `{ [achievementId]: { current, target } }` (`achievementProgress` en shared). No lo tienen los de un partido, los de clavar un valor (`exact`), los de sí/no ni, en los de cuenta, los que dependen de Twitch o Discord. Los ocultos también lo traen: ocultarlos es cosa de la web.

`achievements` y `account.achievements` vienen con la definición embebida: `{ playerId, playerName, achievementId, reached?, unlockedAt, matchId?, definition }` (ver [Logros](#logros)).

### Partidos

| Método | Ruta | Descripción |
|---|---|---|
| `GET` | `/matches?view=list` | Todos los partidos (`IMatch[]`), del más antiguo al más reciente. Con `view=list`, aligerados (ver abajo). |
| `GET` | `/matches/ordered?limit=N&view=list` | Más recientes primero. También admite `view=list`. |
| `GET` | `/matches/ordered/:type?limit=N` | `type` = `league` \| `playoff` \| `friendly`. |
| `GET` | `/matches/player/:playerId?limit=N` | Partidos en los que aparece el jugador (incluye los de menos de 15' y los nulos). Lista vacía si no ha jugado ninguno. |
| `GET` | `/matches/:id` | Un partido por `matchId` de EA (objeto, 404 si no existe). El único que lleva los eventos de cada jugador. |

Las **listas** van sin `matchEvents` ni `matchEventsRaw` de los jugadores: eran dos tercios de lo que se bajaba y solo hacen falta en un partido concreto.

**`view=list`** (`IMatchListItem[]`): lo justo para enseñar una lista; pesa como un tercio. Es lo que usan la portada y `/partidos`.

- De los nuestros van todos, sin los campos que una lista no usa (posición, tipos de parada, rojas…; los que van, en `MATCH_LIST_PLAYER_FIELDS`).
- Del rival, solo quienes marcaron y el MVP. Sus totales están en `matchStats`.
- `extraTime`: si hubo prórroga, ya resuelto con los minutos de los dos equipos.

Cada `IMatch` lleva `localClub`/`awayClub` con `matchStats`, `players[]` (`IMatchPlayer`: `playerId`, `playerName`, `secondsPlayed`, `rating`…; y en `/matches/:id`, `matchEvents`), `penaltiesScore` si hubo tanda, y a nivel de partido `result`, `winnerByDnf`, `winnerByPen`, `localTeam`, `voided` y `voidedBy`.

### Logros

| Método | Ruta | Auth | Descripción |
|---|---|---|---|
| `GET` | `/achievements` | — | Definiciones de los logros **de club** (`IAchievementDefinitionWithStats[]`: la definición más `unlockedCount` y `unlockedPercent`, cuántos jugadores del club con algún partido que cuente lo tienen). Salen de la DB, que el worker deja igual que `packages/shared/src/achievements.definitions.ts` al arrancar. |
| `GET` | `/achievements/account` | — | Definiciones de los logros **de cuenta** (`packages/shared/src/achievements.account.ts`; no pasan por la DB), con `unlockedCount` y `unlockedPercent` sobre las cuentas vinculadas a un jugador. Iguales en el api de cualquier club. |
| `GET` | `/members/me/achievements` | sesión | Logros de cuenta y puntos de la cuenta con sesión: `{ playerId, clubId, userId, achievements, points }` (`IAccountAchievements` más `playerId` —jugador vinculado o `null`— y `clubId` —el id de EA de ESTE club, para saber de qué club es cada entrada de `points.clubs`—). |

**Definición** (`IAchievementDefinition`): `_id`, `name`, `description`, `type` (`club` \| `account`), `category` (apartado en el que se enseña: `milestones`, `matches`, `attack`, `performance`, `defense`, `discipline`, `team`, `streaks`, `expert`, `curiosities`, y para los de cuenta `account`, `global`, `collection`; etiquetas en `ACHIEVEMENT_CATEGORY_LABELS`), `points`, `rarity` (`common` ≤ 10 puntos, `rare` ≤ 25, `epic` ≤ 50, `legendary` por encima: sale de los puntos con `rarityFromPoints`), `hidden` (logro oculto: mientras no se consigue, la web enseña que existe pero no qué es; lo son las curiosidades y los legendarios, `isHiddenAchievement`. Es solo visual: la API devuelve la definición completa), `metric` (qué se mide, `ACHIEVEMENT_METRICS`), `scope` (`cumulative` \| `match`), `mode` (`unique` \| `infinite`) y `step` / `threshold` / `exact`.

**Logros de club.** Cuentan todos los partidos del jugador en el club, oficiales y amistosos juntos (menos los nulos y los de menos de 15'). Hay de cuatro clases según de dónde sale la métrica:

- totales del jugador (goles, partidos, victorias…),
- un partido concreto, del jugador (5 goles, portero que marca, 100% de pases…) o del equipo (ganar por 5, 10 goles, tanda de penaltis, 11 del club…); los de equipo se los lleva cada jugador del club que juega ese partido,
- rachas (victorias seguidas, partidos marcando, sequía de delantero…),
- calendario, en la hora local del club (`TZ`): partidos en un día, días distintos, semanas seguidas, fin de semana, fechas señaladas…

Para rachas y calendario el worker guarda un estado por jugador (`achievements_progress`, `IAchievementProgress`) que avanza con cada partido que cuenta, **en orden cronológico** (por eso los partidos nuevos se insertan ordenados por fecha). Los hitos (`mode: "infinite"`) dan un desbloqueo por cada escalón (`reached`: 25, 50…), cada uno con sus `points`.

Si al arrancar el worker ve que ha desaparecido un logro, que le han cambiado las condiciones (`metric`, `scope`, `type`, `mode`, `step`, `threshold`, `exact`) o que hay uno nuevo, rehace stats, estado y logros desde el historial, en silencio y con la fecha del partido en que se consigue cada uno. Cambiar nombre, descripción, apartado o puntos no rehace nada.

**Logros de cuenta.** Comunes a todos los clubes y solo para cuentas vinculadas a su jugador. Al vincularse se reciben de golpe los que ya se cumplan y **no se pierden nunca** (ni al dejar de ser sub, ni al desconectar Discord, ni al desvincularse). Viven en la base compartida:

- `player_club_totals` (`IPlayerClubTotals`): lo que lleva cada jugador en cada club (partidos, victorias, goles, asistencias, último día jugado, logros de club y sus puntos). Cada worker escribe solo las filas de su club; juntas dan los totales "entre clubes" sin que un club lea la base de otro.
- `account_achievements_unlocked` (`IAccountAchievementUnlocked`: `userId, playerId, achievementId, reached?, unlockedAt`), con índice único para que dos workers no dupliquen.
- Los **primeros pasos** (`players.steps`: `{ userId, done }`, solo valen los de la cuenta que los hizo) dan `account_firstSteps`. El api lo desbloquea al hacer el último, sin esperar al worker, que también lo mira.

Cada worker, al arrancar y después de cada sincronización (`WORKER_INTERVAL`), actualiza su resumen y evalúa a todas las cuentas vinculadas. Los datos de la cuenta (Discord, follow, sub y nivel, antigüedad) los pide al auth con un token de API (`AUTH_URL`, `AUTH_API_TOKEN`, `GET /api/v1/accounts?ids=`). Sin token, o si el auth no responde, se evalúan solo los que dependen del juego y los de la cuenta se dejan para la siguiente (no se da por hecho que alguien no es sub).

**CasePuntos** (`IAccountAchievements.points`): `account` (logros de cuenta), `clubs[]` (`{ clubId, points, achievements }` de los logros de club en cada club) y `total`. Dan estatus (nivel y ranking) y no se gastan. En los textos, siempre «20 CasePuntos» (`casePoints()` en shared), sin abreviar.

### CasePuntos y ranking

- **Cada jugador** (`IRankingPlayer`): `total` (todos los clubes más su cuenta), `club` (este club), `month` (este mes en este club, hora de Madrid) y `standing`.
- **`standing`**: su puesto por `total` entre los jugadores de todos los clubes y lo que le falta para el de encima (`{ rank, next: { rank, left } }`). Los empatados comparten puesto. `null` si aún no tiene CasePuntos.
- **El mes** solo cuenta logros de club: los de cuenta llegan todos de golpe al vincularla.
- **Niveles** (`packages/shared/src/levels.ts`): salen del `total`. Bronce 0, Plata 100, Oro 300, Élite 750 y Leyenda 1.500, más uno secreto. Funcionan sin cuenta vinculada.
- **Aspecto** (`style`; claves en `packages/shared/src/playerStyle.ts`): marco, fondo y título.
  - Uno para todos los clubes, guardado con la vinculación: si la cuenta cambia de jugador, deja de valer.
  - Se desbloquea por nivel, con un logro concreto o siendo sub del canal. Cada api solo comprueba los logros de su club, así que cada cosa se guarda en el api del club donde se consiguió.
  - **Lo de sub** (el fondo «Directo» y el título «Sub · N meses») solo se ve mientras lo es. La elección se guarda: si vuelve, sale sola.
  - **Los meses** (`subMonths`) los cuenta la web desde que sabe que es sub (Twitch no los da), sin los ratos en que no lo ha sido. Lo apunta el worker en `players.sub` (base compartida), también si la cuenta retira el permiso de Twitch. Puede tardar unas 7 horas: lo que tarda el auth en volver a preguntar.
- **Caché**: se calcula como mucho una vez por minuto. Si la base compartida no responde, el total es solo lo de este club.

### Títulos en juego

Ocho carreras en cada club (`TITLE_RACES` en `shared/titles.ts`), del mes y de la temporada:

| Título | Clave | Qué cuenta |
|---|---|---|
| **Pichichi** | `goals` | Goles |
| **Asistente** | `assists` | Asistencias |
| **Cerebro** | `passes` | Pases buenos, solo jugando de medio |
| **Mariscal** | `defending` | Nota media, solo jugando de defensa |
| **Muro** | `cleanSheets` | Porterías a cero, solo de defensa |
| **Zamora** | `keeping` | Porterías a cero, solo de portero |
| **MVP** | `motm` | Veces mejor del partido |
| **El más buscado** | `redCards` | Tarjetas rojas, solo de la temporada (en los meses va vacía) |

- **De uno solo**: lo lleva quien va primero y lo pierde si alguien le pasa. El empate se lo queda quien ya lo tenía.
- **Qué cuenta**: oficiales y amistosos no nulos con 15' o más. Para optar, 5 partidos en el mes o 20 en la temporada, y haber sumado algo. En los de una posición cuentan solo los jugados en ella: 5 y 10.
- **Al acabar el mes** (hora de Madrid), quien lo tiene se lo queda para siempre con su mes: «Pichichi de diciembre · City».
- **La temporada** es el juego entero (`SEASON`, hoy `fc27`): cada FC empieza con una base nueva.
- **Quién lo calcula**: el worker de cada club, desde los partidos, tras procesar, recalcular o cambiar de mes. Lo deja en `club_titles` (base compartida), una fila por club y periodo.

Respuesta de cada carrera (`TitleStanding`):

- `holder`: quién lo lleva (`playerId`, `playerName`, `value`, `gamesPlayed` y `since`), o `null`;
- `table[]`: hasta 30, de más a menos. Incluye a quien aún no llega al mínimo de partidos (en Mariscal, que es una media, van al final). `gamesPlayed` son los de esa posición, si el título es de una. En `winners[]` no viene.

**Para llevarlo puesto** (`style.title`), la clave es `<carrera>:<month|season|YYYY-MM>:<clubId>`:

- solo se lo puede poner quien lo tiene; si no, `STYLE_LOCKED`;
- **el fondo `wanted`** («Se busca») va con El más buscado: `STYLE_LOCKED` si no lo lleva y, si se lo quitan, `background` viene a `null` hasta que lo recupere;
- si se lo quitan, el api enseña el último mes que lo ganó en ese club o, si no hay, el título que llevaba antes. Si lo recupera, vuelve solo;
- `GET /ranking` da su nombre en `style.titleName`.

### Jugador del mes

Uno al mes entre todos los clubes, elegido por votación. Las reglas están en `shared/monthAward.ts`.

- **Cuándo**: del 1 al 5 de cada mes (hora de Madrid) se vota el del mes anterior.
- **Candidatos**: quien haya jugado 8 partidos ese mes, sumando los clubes: oficiales y amistosos, no nulos y con 15' o más.
- **Quién vota**: las cuentas con jugador vinculado. Un voto por cuenta, que se puede cambiar hasta el cierre, y no a uno mismo.
- **Secreto**: mientras se vota se sabe cuánta gente ha votado y cómo se reparten los votos, sin decir de quién es cada parte. Al cerrar, el ganador y sus votos.
- **Empate**: más veces MVP ese mes y, si siguen igual, mejor nota media.
- **Premio**: el título «Jugador del mes de diciembre», para siempre (clave `vote:2026-12`), y el marco `monthPlayer`, solo hasta que se cierra la votación siguiente.

| Método | Ruta | Auth | Descripción |
|---|---|---|---|
| `GET` | `/player-of-the-month` | — | `IMonthAward` (abajo). Caché de 30 s. |
| `GET` | `/player-of-the-month/candidates` | — | `IMonthDetails` (abajo): los números de cada candidato por puesto y por club. Caché de 30 s. |
| `GET` | `/player-of-the-month/vote` | sesión | Mi voto (`IMyMonthVote`): `period` (`null` si no se está votando), `playerId`, `candidateId` y `voters`. |
| `PUT` | `/player-of-the-month/vote` | sesión | `{ "playerId": "…" }`: vota o cambia el voto. `409` con `VOTE_CLOSED`, `NOT_LINKED`, `SELF_VOTE` o `NOT_A_CANDIDATE`. |

- `voting`: la votación abierta (`period`, `opensAt`, `closesAt`, `voters` y `candidates[]`), o `null`. Los candidatos van por orden alfabético, con sus números del mes, `clubs[]`, foto y aspecto (`look`).
- `voting.split`: el reparto anónimo, `{ shares[], voters, at }`: el % de cada candidato con votos, de más a menos, cuántos votos son y de cuándo. `null` con menos de 5 votos o si van todos a uno.
  - **No es en directo**: se guarda en `month_awards` y se renueva una vez al día como mucho, y solo con 3 votos nuevos o más. Si no, bastaría con cambiar el voto y mirar qué parte se mueve para saber de quién es.
- `next`: qué mes se vota después y desde cuándo.
- `counting`: el mes que ya ha cerrado y aún no tiene resultado (unos minutos), o `null`.
- `current`: el vigente, o `null`. `winners[]`: todos, del último al primero, con `votes` y `voters`.

**`/candidates`**: `{ period, candidates[] }`, los mismos que `voting.candidates` y en el mismo orden. Sin votación abierta, `period` es `null` y la lista va vacía. De cada uno:

- `total`: partidos, victorias, empates, derrotas, minutos, goles, asistencias, tiros, pases, entradas, porterías a cero, encajados, paradas, rojas, veces MVP y nota media (`IMonthStats`). Además, `keeperGames` y `keeperConceded` (partidos y goles encajados de portero) y `backGames` (partidos de portero o defensa), para repartir bien las paradas y las porterías a cero.
- `positions[]` y `clubs[]`: lo mismo en cada puesto y en cada club, primero donde más ha jugado.
- `best`: su partido con mejor nota (`matchId`, `clubId`, rival, marcador, nota, goles y asistencias).
- Las porterías a cero solo cuentan de portero y de defensa, como en EA.
- Los guarda el worker de cada club en `club_titles` y se rehacen solos al arrancar. Quien tenga un club sin rehacer no sale: serían números a medias.

Responde lo mismo el api de cualquier club: votos (`month_votes`, se borran a los 60 días) y ganadores (`month_awards`) están en la base compartida. Cuenta los votos el worker que llegue primero.

### Aspecto para otros servicios

Para pintar el nivel, el marco, el fondo y el título de un jugador **sin usar `packages/shared`**: nombres ya resueltos y los dibujos como SVG con URL. Público, y responde lo mismo el api de cualquier club (los textos y los dibujos salen del código; el resto, de la base compartida).

| Método | Ruta | Descripción |
|---|---|---|
| `GET` | `/styles` | Todo lo que hay (`IStyleCatalog`): `levels[]`, `frames[]` (los que no son de nivel: por un logro o por ser jugador del mes), `backgrounds[]` (`group`: `country`, `team` o `null`) y `titles[]`, con cómo se consigue cada cosa (`unlock` para programas, `how` para personas). Los secretos no salen. Caché de 1 h. |
| `GET` | `/styles/players?ids=a,b` | Cómo se pinta cada jugador (`IPlayerAppearance[]`): `points`, `level`, `next`, `frame`, `background`, `title` y `held[]` (los títulos en juego que lleva y los meses que ha ganado, se los ponga o no). Vale para quien no juega en ese club. Máx. 100; los que no existen no vienen. Caché de 1 min. |
| `GET` | `/styles/players?users=a,b` | Lo mismo por id de cuenta. Solo vienen las que tienen jugador. `400` si se mandan `ids` y `users` a la vez, ninguno o más de 100. |
| `GET` | `/styles/art/level/:kind/:key.svg` | Dibujo de un nivel o de un marco de logro (estos, sin `badge`). Caché de 1 día. |
| `GET` | `/styles/art/background/:shape/:key.svg` | Dibujo de un fondo. Caché de 1 día. |

```json
{
  "playerId": "440316267", "userId": "…", "points": 1532,
  "level": { "key": "legend", "name": "Leyenda" }, "next": null,
  "frame": { "key": "legend", "name": "Leyenda", "color": "#…", "images": { "ring": "https://…/styles/art/level/ring/legend.svg", "frame": "…" } },
  "background": { "key": "flames", "name": "Llamas", "images": { "face": "https://…/styles/art/background/face/flames.svg", "card": "…" } },
  "title": { "key": "scoringStreak10_achievement", "name": "On fire", "rarity": "epic" }
}
```

**Qué imagen usar**

| `frame.images` | Para | `background.images` | Para |
|---|---|---|---|
| `ring` | Avatar redondo: la foto ocupa el 76 % del centro | `face` | Avatar o foto pequeña (1:1) |
| `tile` | Foto pequeña casi cuadrada (100×117) | `card` | Carta vertical (3:4) |
| `frame` | Carta vertical (3:4) | `panel` | Tarjeta apaisada (480×350) |
| | | `cardTop` | Carta 3:4 con texto abajo: pegado arriba, a todo el ancho; acaba en negro (300×312) |
| | | `panelTop`, `bannerTop` | `panel` y `banner` con datos abajo: el dibujo entero en la parte de arriba (480×310 y 1200×308) |
| `edge` | Caja de cualquier tamaño, con `border-image` y corte de 90 | `banner` | Cabecera (1200×340) |
| `badge` | Escudo junto al nombre (1:1) | `share` | Imagen para compartir (1200×630) |

- **Orden de las capas**: fondo, foto y marco encima. Los fondos generales son semitransparentes: cogen el color que tengan debajo.
- **`frame` puede ser menor que `level`**: es el que ha elegido llevar. Para el nivel, `level`.
- **`frame` puede no ser de un nivel** (`wreath`, `ice`, `barbedWire`, `year2026`, `monthPlayer`): no lo compares con los niveles. Su `badge` es el escudo del nivel del jugador.
- **`unlock`**: `{ "level": … }`, `{ "achievement": … }`, `{ "sub": true }`, `{ "monthAward": true }` o `{ "race": "redCards" }` (mientras lleve ese título en juego).
- **Lo de sub** llega ya resuelto: si ha dejado de serlo, `background` y `title` vienen a `null`. El nombre del título («Sub · 7 meses») cambia cada mes.
- **Claves**: `key` no cambia; los nombres y los dibujos sí pueden. Guarda la clave o el `playerId`, no la URL ni el nombre.
- **De Discord o Twitch al aspecto**: `GET /api/v1/accounts?discordIds=` en el auth (con token de API) y, con esas cuentas, `/styles/players?users=`.
- **Desde el navegador**: el origen del servicio tiene que estar en `ALLOWED_ORIGINS` del api. De servidor a servidor y en `<img>` no hace falta nada.
- **Para cambiarlo**: `PATCH /members/me/style`, con la sesión de la persona.
- **Subidas de nivel**: evento `account.update` con `kind: "level"` ([RabbitMQ](RABBITMQ#eventos)).

### TOTM del derbi

El once del mes contando **solo los partidos City vs United**. Es uno para todos los clubes: responde lo mismo el api de cualquiera.

| Método | Ruta | Descripción |
|---|---|---|
| `GET` | `/totm` | `ITotmOverview`: `now` (el mes en juego: `period`, `opensAt`, `closesAt` y `totm`, un adelanto), `counting` (acaba de cerrar y se está calculando), `latest` (el último publicado) y `months` (los publicados, del último al primero). |
| `GET` | `/totm/:period` | El de un mes (`2027-01`), publicado o en juego. 404 si no hay. |

- **Mes**: va del último día del mes anterior a las 21:00 (Madrid) al último día del mes a las 21:00, que es cuando se publica. El día (hasta tres antes o después) y la hora se cambian en el panel. El primero es enero de 2027.
- **Once** (`eleven`): un 1-3-5-2 mezclando a los dos clubes, por nota media en ese puesto. Si empatan con un decimal, quien haya jugado más derbis.
- **Para optar** (`minGames`): uno de cada cinco derbis del mes en el mismo puesto, con un mínimo de 2 y un máximo de 5. Con menos de 4 derbis no hay once ese mes.
- **Mes en juego**: `closedAt` es `null` y solo se da un adelanto: el marcador y, en `eleven`, quien va primero en defensa, medio y ataque. `secret` dice cuántos del once faltan por enseñar; la estrella y la cara B tampoco salen.
- **Estrella** (`star`): quien más le saca a la media de su puesto.
- **Cara B** (`jokes`): El colador, Escopeta de feria y El gafe. Uno por persona y nunca a quien está en el once. Cada uno da su título de ese mes («El colador de enero»), para siempre y solo si se lo pone; no da marco ni logros.
- **No cuentan** los derbis nulos ni los jugadores con menos de 15'.
- Cada jugador lleva su foto, sus puntos y su aspecto (`imageUrl`, `points`, `look`), ya resueltos.
- **Una vez publicado no cambia**, salvo que se rehaga desde el panel. Un derbi que llega después de cerrar cuenta para el mes siguiente.
- **Premios**: el marco «Once del derbi» hasta que salga el siguiente, el título «En el once de enero» para siempre (y «Estrella del derbi de enero» para la estrella), tres logros de cuenta (1, 3 y 6 veces) y el fondo «Bengalas» con el primero.
- **Datos**: los derbis en `derby_matches` y los onces en `derby_totms` (base compartida). Los escribe el worker que llegue primero. Cuándo sale, en `derby_totm_settings`: cada cambio vale desde su mes y los de antes no se mueven.

### Medias por posición

| Método | Ruta | Descripción |
|---|---|---|
| `GET` | `/playeraverages` | Medias del club por posición (`IAverageStats[]`). |
| `GET` | `/playeraverages/:position` | `goalkeeper` \| `defender` \| `midfielder` \| `forward` \| `general`. |
| `GET` | `/titles` | Títulos en juego del club (`IClubTitles`): `month`, `season` y `winners[]`. Ver «Títulos en juego». Caché de 1 min. |
| `GET` | `/titles/:period` | Un periodo entero (`ITitlePeriod`): un mes (`2026-11`) o la temporada (`fc27`). `404` si no se jugó. |
| `GET` | `/ranking` | CasePuntos de los jugadores del club (`IRanking`): `{ month, players[] }`, de más a menos. Ver «CasePuntos y ranking». |

### Admin

Requieren sesión **y** rol `admin`. Devuelven `401` sin sesión, `403` sin rol, `502` si el auth service no responde.

| Método | Ruta | Body | Descripción |
|---|---|---|---|
| `PATCH` | `/admin/members/:playerId` | `{ "imageUrl"?: string \| null, "userId"?: string \| null, "imageScope"?: "global" \| "club" }` | Foto y cuenta vinculada del miembro. `null` (o `""`) desvincula / quita; un campo ausente no se toca. `imageUrl` debe ser `http(s)`. `imageScope` (por defecto `global`): `global` guarda la foto de todos los clubes y quita la propia de este para que se vea; `club` guarda solo la de este club (`null` la quita y vuelve a verse la global). El vínculo es siempre global; una cuenta solo puede estar en un jugador: al asignarla se libera del anterior. Devuelve el miembro actualizado. |
| `POST` | `/admin/members/:playerId/image` | `{ "image": "data:image/png;base64,…", "scope"?: "global" \| "club" }` | Sube la foto del jugador (PNG ≤ 4 MB, la web la manda ya encuadrada a **400×450**) a Cloudflare R2, convertida a **WebP** (unas 8 veces menos), y la asigna con el mismo alcance que el `PATCH`. Claves en el bucket (común a todos los clubes): global `players/<playerId>.webp`, de club `players/club-<CLUBID>/<playerId>.webp`. Devuelve el miembro. `503 IMAGE_STORAGE_NOT_CONFIGURED` si faltan las variables `R2_*`. |
| `POST` | `/admin/image-proxy` | `{ "url": string }` | Devuelve los bytes de una imagen remota para que el editor la pinte en canvas sin CORS. Solo `http(s)` en puertos estándar, hosts públicos (se resuelve el DNS y se rechazan IPs privadas/loopback/link-local), ≤ 3 redirecciones revalidadas, ≤ 10 MB, y el tipo se decide por la firma del fichero (png/jpeg/gif/webp; nunca SVG). Es `POST` para que exija preflight de CORS. |
| `GET` | `/admin/link-requests` | — | Solicitudes pendientes de jugadores de este club (`ILinkRequest[]`, más antiguas primero): de vincular (`kind: "link"`, o sin `kind` las antiguas) y de ocultar (`kind: "hide"`). |
| `POST` | `/admin/link-requests/:id/approve` | — | Aprueba: vincula la cuenta al jugador (misma regla que el `PATCH`) y descarta las demás pendientes del mismo usuario o jugador. Una de ocultar oculta el jugador, y devuelve `member: null`. Devuelve `{ request, member }`. 404 si no existe o ya no está pendiente; `409 NOT_LINKED` si era de ocultar y el jugador ya no es de esa cuenta. |
| `POST` | `/admin/link-requests/:id/reject` | — | Rechaza la solicitud. Devuelve la solicitud actualizada. |
| `GET` | `/admin/link-requests/history?playerId=` | — | Solicitudes ya resueltas (aprobadas o rechazadas) de un jugador, la más reciente primero: quién la pidió, quién la resolvió (`resolvedBy`, id del admin) y cuándo. Las vinculaciones hechas a mano por un admin no dejan solicitud. |
| `GET` | `/admin/hidden-players` | — | Los jugadores ocultos (`IHiddenPlayer[]`), con su nombre y, si juegan en este club, su miembro (`member`). |
| `GET` | `/admin/players/search?name=` | — | Quién ha salido en los partidos del club con ese nombre exacto (sin distinguir mayúsculas), también los rivales: `IFoundPlayer[]` = `{ playerId, playerName, games, hidden }`. |
| `PUT` | `/admin/players/:playerId/hidden` | `{ "hidden": boolean }` | Oculta a un jugador en las webs o lo vuelve a mostrar. Vale para rivales. 404 si no ha salido en ningún partido de este club. |
| `GET` | `/admin/status` | — | Estado del club (`IAdminStatus`): `worker` (última sincronización con EA —`lastSyncAt`, `lastSyncOk`, `lastSyncError`, `lastSyncInserted`—, último recálculo `lastRecalcAt`, `intervalSec`, `startedAt`; lo escribe el worker en `worker_status`), `matches` y `members` (cuántos hay), `lastMatch` (`matchId`, `timestamp`), `events` (hay `RABBITMQ_URL`) y `serverTime`. |
| `GET` | `/admin/worker` | — | Ping al worker del club por RPC (5 s como mucho). Siempre 200 con `IAdminWorkerHealth`: `{ alive: true, latencyMs, clubId, version, node, startedAt, uptimeSec, queue: { running, runningSince, waiting } }` (`queue`: lo que corre ahora en la cola de una en una —`process`, `periodic`, `recalculate`, `totm`, `maintenance`, `startup`— y cuántas tareas esperan), o `{ alive: false, reason, message }` con `reason` `disabled` (sin `RABBITMQ_URL`), `unavailable` (el worker no escucha: parado o sin RabbitMQ), `timeout` (no contesta) o `error`. El panel lo consulta cada 10 s. |
| `GET` | `/admin/ingest` | — | Lo mismo con el ingest (RPC `ingest.ping`): `IAdminIngestHealth` = `{ alive: true, latencyMs, clubId, version, node, instance, startedAt, uptimeSec, intervalSec, syncing, jobs }` (`instance`: la réplica que ha contestado; `syncing`: preguntando a EA ahora) o `{ alive: false, reason, message }`. |
| `POST` | `/admin/sync` | — | Pide al ingest (RPC `ingest.sync`) que pregunte ya a EA. Devuelve el trabajo (`IWorkerJob`: `id`, `kind`, `label`, `state` `queued` \| `running` \| `done` \| `failed`, `queuedAt`, `startedAt`, `finishedAt`, `result.summary`, `error`), que se sigue con `/admin/jobs/:id`. Si ya hay una sincronización en marcha, se suma a esa. 503 `INGEST_UNAVAILABLE` / `INGEST_TIMEOUT` si el ingest no está o no contesta. Lo que guarde lo procesa el worker después (`match.ingested`). |
| `POST` | `/admin/recalculate` | — | Pide al worker (RPC `worker.recalculate`) que rehaga stats, logros y medias. Devuelve el trabajo (`IWorkerJob`), como `/admin/sync`. 503 si el worker no está. |
| `GET` | `/admin/jobs/:id` | — | Cómo va un trabajo (`IWorkerJob`): se pregunta al worker y al ingest. 404 `JOB_NOT_FOUND` si ninguno lo conoce (los guardan en memoria: tras un reinicio se pierden). |
| `GET` | `/admin/events/failed` | — | Eventos que han fallado todas las veces (`IFailedEvent[]`, del último al primero, 100 como mucho): `id`, `service` (`worker` \| `notifier`), `key`, `label` y `detail` ya escritos, `error`, `tries`, `publishedAt`, `failedAt`. Cuántos hay va también en `/admin/status` (`failedEvents`; `null` si no se ha podido mirar). |
| `POST` | `/admin/events/failed/retry` | `{ ids }` o `{ all: true }` | Los vuelve a mandar, con sus tres reintentos por delante. Devuelve `{ count }`. 503 `EVENTS_UNAVAILABLE` sin RabbitMQ. |
| `POST` | `/admin/events/failed/discard` | `{ ids }` o `{ all: true }` | Los borra sin hacerlos. Devuelve `{ count }`. |
| `GET` | `/admin/maintenance` | — | Mantenimientos disponibles (`IMaintenanceTask[]`: `name`, `title`, `description`, `recalculates`): arreglos de partidos ya guardados y borrados de lo que ya no se usa (`deletes: true`). Hoy: `old-totw` (vacía `totw` y `member_totw_appearances`, los equipos de la semana de antes), `penalties` (penaltis mal detectados por la detección antigua) y `friendly-dnf` (amistosos con abandono y el 3-0 de EA). |
| `POST` | `/admin/maintenance/:name/preview` | — | Vista previa sin tocar nada (`IMaintenancePreview`): `scanned` (partidos revisados), `affected` (cuántos cambiarían) y `changes` (los 50 más recientes: `matchId`, `timestamp`, `rival`, `before` y `after`, p. ej. `1–2 (pen. 1–1) · empate` → `2–3 · derrota`). |
| `POST` | `/admin/maintenance/:name/apply` | `{ "expected": number }` | Lo aplica si siguen siendo `expected` partidos (los `affected` de la vista previa); si no, 409 `WORKER_CONFLICT` con el motivo en `message`. Devuelve el trabajo (`IWorkerJob`); si cambia algo y el mantenimiento lo pide, el worker recalcula stats, logros y medias. Queda en el registro (`worker.maintenance`). |
| `GET` | `/admin/totm` | — | Los meses que ya tocaba publicar, el más reciente primero (`IAdminTotm[]`: `period`, `closedAt`, `matches`, `players` y `star`). |
| `GET` | `/admin/totm/schedule` | — | Cuándo sale el del mes en juego (`ITotmScheduleInfo`: `period`, `schedule`, `closesAt` y `changes`). Es de todos los clubes. |
| `PUT` | `/admin/totm/schedule` | `{ "day": number, "hour": number, "minute": number }` | Lo cambia desde el mes en juego, en hora de Madrid. `day`: días desde el último del mes, de -3 a 3 (0, el último; 1, el día 1 del siguiente). 409 `TOTM_TOO_SOON` si faltarían menos de 10 minutos. Queda en el registro (`totm.schedule`). |
| `POST` | `/admin/totm/:period/redo` | `{ "announce"?: boolean }` | Rehace el TOTM del derbi de ese mes, para todos los clubes. Solo se avisa a quien entra nuevo. Con `announce: true` publica otra vez `totm.new` (el bot de este club lo anuncia en Discord); por defecto no. Devuelve el trabajo (`IWorkerJob`). Queda en el registro (`worker.totm`). |
| | | | Errores comunes de las rutas que hablan con el worker: 503 `WORKER_UNAVAILABLE` (no escucha) / `WORKER_TIMEOUT` (no contesta), 501 `WORKER_OUTDATED` (worker de una versión sin ese método), 500 `WORKER_ERROR`, siempre con `message` legible. |
| `GET` | `/admin/audit?limit=&before=` | — | Registro de acciones de admin (`IAdminAuditEntry[]`, más recientes primero, máx. 500): las de este club (nulos, sincronizar, recalcular) y las globales (vínculos, fotos globales, solicitudes). `before` (ISO) para paginar. Se guarda en la base compartida (`admin_audit`, se borra a los 180 días). Lo apuntan el `PATCH` y la subida de foto de miembros, aprobar / rechazar solicitudes, el nulo de partidos y `/admin/sync` / `/admin/recalculate`. |
| `GET` | `/admin/settings` | — | Ajustes del club (`IClubSettings`, colección `club_settings`): `bot` (`enabled` —silenciar todo—, `mentions`, y por tipo de aviso `{ enabled, channels }`: `matches` con `scope` `all` \| `official` \| `derby`, `moments`, `totm` y `achievements` con `minRarity`, `unique` y `milestones`), `worker` (`syncPaused`), `web.notice` (`enabled`, `text`, `tone` `info` \| `warning`), `updatedAt` y `updatedBy`. Sin nada guardado, los de por defecto (`DEFAULT_CLUB_SETTINGS`: solo el TOTM, como antes). |
| `PUT` | `/admin/settings` | `IClubSettings` | Los guarda enteros (se validan con `normalizeSettings`: lo que no vale se queda por defecto; canales, solo IDs de Discord, sin repetir y como mucho 5; el texto del aviso, 280 caracteres) y publica `settings.changed` para que el bot y el worker los apliquen sin reiniciar. Devuelve `{ settings, notified }` (`notified: false`: RabbitMQ no contestó; el bot los cogerá al arrancar). Queda en el registro (`settings.update`, con las rutas cambiadas). |
| `GET` | `/admin/bot` | — | El bot del club en directo por RPC (`IAdminBotHealth`): `{ alive: true, latencyMs, tag, guilds, channels }` (`channels`: sus canales de texto con servidor, categoría y si puede escribir) o `{ alive: false, reason, message }`. Siempre 200. |
| `POST` | `/admin/bot/test` | `{ "channelId": string }` | El bot manda un mensaje de prueba a ese canal. `{ channelName }`; 409 `BOT_CANNOT_SEND` (no lo encuentra o le faltan permisos, con el motivo en `message`), 503 `BOT_UNAVAILABLE` / `BOT_TIMEOUT`. Queda en el registro (`bot.test`). |
| `PUT` | `/admin/matches/:matchId/voided` | `{ "voided": true \| false \| null }` | Marca (`true`) o desmarca (`false`) el partido como nulo a mano (`voidedBy: "admin"`); `null` lo devuelve al criterio automático. Avisa al worker por RabbitMQ (`stats.recalculate`) y este recalcula stats, logros y medias al momento. Devuelve `{ match, recalculation: "queued" \| "unavailable" }` (`unavailable`: RabbitMQ no respondió o falta `RABBITMQ_URL`; el cambio queda guardado, pero sin recalcular). 404 si no existe. |

#### Fotos subidas antes en PNG

Se pasan a WebP una vez, dentro del contenedor del api de cada club:

- `node apps/api/dist/scripts/photosToWebp.js` solo enseña cuántas hay y lo que se ahorra.
- Con `--apply` sube las WebP y cambia las URL. Los PNG se quedan en el bucket.

### Compartir (vistas previas de fichas, partidos, química, comparador y logros)

La web es estática y los bots de las vistas previas (WhatsApp, Discord, Twitter…) no ejecutan JS: una ficha o un partido compartidos enseñaban la imagen general del club. Estas páginas del api las usan el botón «Compartir» de la web y el Worker `apps/share-preview`, que se las da a los bots cuando piden la URL normal (`/jugador?id=…`). Código en `routes/share.ts` y `services/share*.service.ts` (`shareImage`: lo común, la ficha y la química).

| Método | Ruta | Descripción |
|---|---|---|
| `GET` | `/share/jugador/:playerId` | HTML mínimo con las etiquetas og/twitter de la ficha (nombre, posición y números) que lleva a `WEB_URL/jugador?id=…`. Si el jugador no existe, redirige sin más. |
| `GET` | `/share/partido/:matchId` | Lo mismo para un partido (marcador, tipo, fecha, goleadores y MVP), hacia `WEB_URL/partido?id=…`. |
| `GET` | `/share/quimica/:playerId[/:mateId]` | Lo mismo para la química de un jugador con otro (hacia `WEB_URL/jugador?id=…&tab=chemistry&con=…`). Sin `mateId`, con su mejor socio (o con quien más ha jugado). `?tipo=official` \| `friendly`: solo esos partidos. Si no han coincidido, la de la ficha. |
| `GET` | `/share/comparar/:playerId/:otherId` | Uno contra otro (hacia `WEB_URL/jugador?id=…&tab=compare&vs=…`). Admite `?tipo=`. Si el otro no existe, la de la ficha. |
| `GET` | `/share/logro/:playerId/:achievementId` | Un logro, de club o de cuenta, en la ficha de un jugador (hacia `WEB_URL/jugador?id=…&tab=achievements&logro=…`). Si no existe, o es de cuenta y el jugador no la tiene vinculada, la de la ficha. |
| `GET` | `/share/ranking[/:periodo[/:titulo]]` | El ranking de títulos (hacia `WEB_URL/ranking?ver=…&titulo=…`). `periodo`: `mes` (el de ahora, por defecto), `temporada` o `2026-11`; `titulo`: `pichichi`, `asistente`, `cerebro`, `mariscal`, `muro`, `zamora`, `mvp` o `jugador-del-mes` (quien ganó la votación de ese mes; con `mes`, el vigente). Si no existe, redirige al ranking. |
| `GET` | `/share/totm[/:mes]` | El TOTM del derbi de un mes (hacia `WEB_URL/totm?mes=…`). Sin mes, el último publicado. El que se está jugando no tiene imagen propia: redirige a la web. |
| `GET` | `/og/jugador/:playerId.jpg` | La imagen de la ficha (1200×630, JPEG: en PNG pasaba de 500 KB, el límite de WhatsApp): su carta (foto de cintura para arriba, fondo y marco, como en la plantilla), nivel y título, media, posiciones y partidos, goles, asistencias, MVP y victorias. `.png` sigue valiendo para enlaces viejos. |
| `GET` | `/og/partido/:matchId.jpg` | La del partido: marcador, resultado, goleadores, resumen (tiros, pase y entradas) y nuestro once en el campo, con caras, notas, goles y asistencias. |
| | *(derbi)* | Si el rival es otro club de la comunidad, una especial: los dos equipos frente a frente en un campo a todo lo ancho, los dos escudos (también de fondo) y una luz del color de cada club. |
| `GET` | `/og/quimica/:playerId/:mateId.jpg` | La de la química: los dos bustos con su nivel y su título, un corazón (o roto), el % de victorias juntos y la diferencia frente a cuando no está el otro, en verde, rojo o gris. Admite `?tipo=`. |
| `GET` | `/og/comparar/:playerId/:otherId.jpg` | La del comparador: los dos bustos con su nivel y su título, el marcador de ventajas y seis stats enfrentadas (con un portero, también paradas y porterías a 0). Admite `?tipo=`. |
| `GET` | `/og/logro/:playerId/:achievementId.jpg` | La del logro: la medalla con el color de su rareza junto al jugador, con su nivel y su título. Si no lo tiene, apagada, con el aro hasta donde va y lo que le falta. |
| `GET` | `/og/ranking/:periodo[/:titulo].jpg` | La del ranking: todos los podios o, con título, uno en grande, con el aro del nivel de cada uno. Con `jugador-del-mes`, su carta con el marco, los votos y sus números. |
| `GET` | `/og/totm/:mes.jpg` | La del TOTM: el once en el campo, la estrella y el marcador del mes. |

- **Química**: usa el mismo cálculo que la pestaña de la ficha (`chemistry`, en `packages/shared`), así que la imagen y la web dicen lo mismo.
- **Comparador**: mismas filas y mismo marcador que la pestaña (`compareMetrics` y `compareRow`, en `packages/shared`).
- **Logros ocultos**: ni la página ni la imagen dicen cuál es, aunque el jugador lo tenga; solo su rareza.
- **Caras en el campo**: la foto del jugador en el club o la suya global (así salen también las del rival en el derbi); sin foto, sus iniciales.
- **`?url=`** en `/share/…`: la URL normal de la web, que va como `og:url` y canónica (solo si empieza por `WEB_URL`). La manda el Worker.
- **Datos del club**: nombre, color y escudos salen del `/club.json` que publica la web en su build (desde `config/club.ts`); se leen de `WEB_URL` y se guardan una hora.
- **Caché**: las imágenes se guardan en memoria (200 como mucho) por versión de los datos: partidos jugados, foto y nombre del jugador; los números de la pareja en la química; última edición del partido y las fotos de quienes lo jugaron; lo que se ve en el comparador y en el logro. El `og:image` lleva `?v=` con esa versión para que los bots no tiren de una vieja.
- **Escudos de un solo color** (United) salen en blanco, como en las imágenes de la web.

### Variables de entorno

Ver [`apps/api/.env.example`](../apps/api/.env.example). `WEB_URL` es la web del club (por defecto `https://city.casemuro.stream`; con `DEVMODE`, `http://localhost:4321`): a dónde llevan los enlaces para compartir y de dónde sale `/club.json`.

---

## Auth service (`apps/auth`)

Better Auth con proveedor social de **Twitch**. Cookie de sesión con dominio `COOKIE_DOMAIN` (`.casemuro.stream`).

> Para integrar otra web con las cuentas (alta del origen, login, leer la sesión, tokens de API para servicios de fuera, ejemplos), ver la guía **[AUTH](AUTH)**.

### Better Auth

Todo lo que cuelga de `/api/auth/*` lo maneja Better Auth (sign-in social, callback, `get-session`, sign-out, delete-user…). Lo habitual desde la web se hace con el cliente (`better-auth/vue`) apuntando a `PUBLIC_AUTH_URL`. `update-user` está bloqueado (403).

Campos extra del usuario: `role` (`visitor` \| `follower` \| `subscriber` \| `vip` \| `mod` \| `admin`), `twitchId`, `twitchFollowing`, `twitchSub`, `twitchSubTier` (`"1000"` / `"2000"` / `"3000"` o `null`), `twitchSyncedAt` (última sincronización correcta), `twitchSyncAttemptAt` (último intento, haya salido bien o no), `twitchNeedsReauth` (el token de Twitch ya no sirve: hay que volver a iniciar sesión), `discordId` y `discordName` (Discord vinculado, ver abajo) (solo los escribe el servidor: `input: false`), los de privacidad `showPublicName` / `showPublicImage` (booleanos, por defecto `true`) y los de las webs: `notifyToasts` (avisos emergentes, por defecto `true`) y `notifyAchievements`, `notifyStreaks`, `notifyTeamStreaks` (de antes: qué notificaciones llegan va ahora en `/api/notify/prefs`, ver [AUTH.md](AUTH#notificaciones-push-interno)). `POST /api/auth/update-user` solo admite esos seis campos: cualquier otro (nombre, imagen…) devuelve `403 Not allowed`, porque el perfil viene de Twitch.

| Método | Ruta | Descripción |
|---|---|---|
| `GET` | `/api/auth/get-session` | `{ session, user }` o `null`. Es lo que usa el api para validar sesiones. |

#### Discord vinculado

Se entra siempre con Twitch; Discord solo se **vincula** a una cuenta que ya existe, para que el bot sepa a quién mencionar. Hace falta `DISCORD_CLIENT_ID` / `DISCORD_CLIENT_SECRET` (si no, no hay proveedor) y el redirect `<BETTER_AUTH_URL>/api/auth/callback/discord` en la app de Discord.

- **Vincular:** `POST /api/auth/link-social` con `{ provider: "discord", callbackURL, errorCallbackURL }` (sesión). Devuelve la URL de Discord. Solo se pide el permiso `identify` (id y nombre, sin email); por eso mismo no se puede crear ni abrir una cuenta con Discord. Al volver, el usuario tiene `discordId` y, un momento después, `discordName` (nombre de usuario de Discord). Si esa cuenta de Discord ya está en otra cuenta, vuelve a `errorCallbackURL` con `error=account_already_linked_to_different_user`.
- **Desvincular:** `DELETE /api/discord/link` (abajo). Borra la cuenta enlazada con sus tokens y deja `discordId` / `discordName` a `null`.
- **Cerrado a propósito** (`403`): `sign-in/social` con un proveedor que no sea `twitch`, `link-social` con uno que no sea `discord`, y `unlink-account` entero (por ahí se podría soltar Twitch y dejar la cuenta sin forma de entrar).

#### Sincronización con Twitch

Follow, sub (con nivel) y rol se refrescan solos, sin que el usuario tenga que pulsar nada:

- **Al iniciar sesión**, en cada login (no solo el primero).
- **Al leer la sesión** (`get-session`), si la última sincronización tiene más de `TWITCH_SYNC_STALE_MINUTES` (6 h por defecto). Va en segundo plano: esa respuesta trae los datos de antes y la siguiente ya los nuevos.
- **Un repaso periódico** cada `TWITCH_SYNC_INTERVAL_MINUTES` (60 por defecto) para quien no entra en la web: hasta 200 usuarios por pasada, primero los que llevan más tiempo sin intentarse.
- **A mano**, con `GET /api/twitch/sync` (como mucho una vez cada 30 s).

Si un intento falla (Twitch caído, cuenta sin token…), ni el segundo plano ni el repaso lo reintentan hasta pasados `TWITCH_SYNC_RETRY_MINUTES` (10 por defecto): así una caída de Twitch no se convierte en tres peticiones a Twitch por cada carga de página.

El rol se guarda con condición: solo si el rol que hay en la base de datos en ese momento no es `admin`, `mod` ni `vip`. Si un admin cambia un rol mientras dura una sincronización, gana el cambio del admin.

Los tokens de Twitch (`accessToken`, `refreshToken` de la colección `account`) se guardan **cifrados** (`account.encryptOAuthTokens`, clave `BETTER_AUTH_SECRET`). Los que ya existían en claro se siguen leyendo y se cifran solos en el siguiente login o renovación. Si cambia `BETTER_AUTH_SECRET`, los tokens cifrados dejan de poder leerse y esas cuentas pasan a `twitchNeedsReauth` hasta que vuelvan a entrar.

El follow se da por bueno si la respuesta de `channels/followed?broadcaster_id=<canal>` trae ese canal en `data` (su `total` es cuántos canales sigue el usuario en total, no si sigue este). `TWITCH_CHANNEL_ID` tiene que ser el id numérico del canal: vacío o inválido devuelve `MISSING_CHANNEL_ID` sin consultar nada.

Los permisos de Twitch (`user:read:follows`, `user:read:subscriptions`) los pide el servidor en todos los logins (`TWITCH_SCOPES` en `packages/auth`). Si Twitch falla en una de las dos consultas se conserva el valor anterior (antes un error contaba como "no es sub"). Si el token no tiene esos permisos o sigue dando 401 después de renovarlo, se marca `twitchNeedsReauth` y no se vuelve a intentar hasta el siguiente login. Los roles `admin`, `mod` y `vip` nunca se tocan.

### Rutas propias

Formato: `{ "status": "success", "data": … }` o `{ "status": "error", "message": "…" }`.

| Método | Ruta | Auth | Descripción |
|---|---|---|---|
| `GET` | `/api/public/users?ids=a,b,c` | — | Datos públicos de usuarios (`IPublicUser[]`: `id`, `name`, `image`). `name` / `image` vienen a `null` si el usuario los ha ocultado (`showPublicName` / `showPublicImage`). Máx. 50 ids; 400 si ninguno es válido. Para mostrar la cuenta vinculada a un jugador. |
| `GET` | `/api/twitch/sync` | sesión | Re-sincroniza follow / sub / rol del usuario con Twitch. Devuelve `twitchFollowing`, `twitchSub`, `twitchSubTier`, `role`, `twitchSyncedAt` y `partial` (`true` si Twitch falló en una consulta y se conservó el valor anterior). Errores: `NO_TWITCH_ACCOUNT` (404), `TWITCH_TOKEN_EXPIRED` (401: token caducado, revocado o sin permisos; hay que volver a iniciar sesión), `TWITCH_UNAVAILABLE` (el código de Twitch, o 502: fallaron las dos consultas y no se cambió nada), `TWITCH_SYNC_TOO_SOON` (429 con `Retry-After` y `retryAfterSeconds`: menos de 30 s desde la anterior), `MISSING_CHANNEL_ID` (500). |
| `GET` | `/api/discord` | sesión | `{ enabled, discordId, discordName }`: si se puede vincular Discord (hay credenciales) y qué tiene vinculado la cuenta. |
| `DELETE` | `/api/discord/link` | sesión | Desvincula Discord de la cuenta. `{ unlinked: boolean }` (`false` si no había nada). No exige sesión reciente. |
| `GET` | `/api/admin/users?q=texto` | sesión + `admin` | Lista de usuarios (`id`, `name`, `image`, `role`, `twitchId`, `twitchFollowing`, `twitchSub`, `twitchSubTier`, `twitchSyncedAt`, `twitchNeedsReauth`, `discordId`, `discordName`, `createdAt`) filtrada por nombre o nombre de Discord, máx. 200. Para el panel admin (selector de cuenta y pestaña Cuentas). |
| `PATCH` | `/api/admin/users/:id/role` | sesión + `admin` | Body `{ "role": "visitor" \| "vip" \| "mod" \| "admin" }`. Pone el rol a mano (la sincronización con Twitch no toca vip / mod / admin); `visitor` quita el puesto a mano y Twitch le volverá a poner `follower` / `subscriber` si toca. Un admin no puede quitarse el suyo (`400 CANNOT_DEMOTE_SELF`). `400 INVALID_ROLE`, `404 NOT_FOUND`. Se nota en la siguiente lectura de la sesión. |
| `GET` | `/api/admin/audit?limit=&before=` | sesión + `admin` | Acciones de admin hechas en el auth (cambios de rol y tokens creados / revocados) y las que mandan otros servicios por `POST /api/v1/audit` (moderación del mercado, avisos a las webs; ver AUTH.md), en su colección `admin_audit` (se borra a los 180 días). Mismo formato que `/admin/audit` del api; el panel junta las dos. |
| `GET` | `/api/admin/tokens` | sesión + `admin` | Tokens de API (`id`, `name`, `hint` —principio del token—, `createdAt`, `createdBy`, `lastUsedAt`). Nunca devuelve el token. |
| `POST` | `/api/admin/tokens` | sesión + `admin` | Body `{ "name": string }` (máx. 60). Crea un token y lo devuelve en `token` **solo en esta respuesta** (`201`); en la base queda su hash SHA-256 (colección `api_tokens`). `400 INVALID_NAME`. |
| `DELETE` | `/api/admin/tokens/:id` | sesión + `admin` | Revoca (borra) el token: deja de valer en el acto. `404 NOT_FOUND`. |
| `GET` | `/api/v1/accounts?twitchIds=&twitchLogins=&discordIds=&ids=` | token de API | Para servicios externos (`Authorization: Bearer tpcs_…`), de servidor a servidor. Cuentas por id de Twitch, nombre de usuario de Twitch (sin distinguir mayúsculas), id de Discord o id de cuenta; máx. 100 valores. Devuelve `id`, `name`, `image`, `role`, `twitchId`, `twitchFollowing`, `twitchSub`, `twitchSubTier`, `twitchSyncedAt`, `twitchNeedsReauth`, `discordId`, `discordName`, `createdAt` y `playerId` (jugador vinculado, lo pide a `CLUB_API_URL/members/by-user`). Las que no existen no vienen. Sin email y sin aplicar `showPublicName` / `showPublicImage`. Errores: `401 INVALID_TOKEN`, `400 NO_VALID_PARAMS` / `TOO_MANY`, `429 RATE_LIMITED` (`API_TOKEN_RATE_LIMIT` por minuto y token, 120 por defecto; en memoria), `502 PLAYERS_UNAVAILABLE`. Guía de uso en **[AUTH](AUTH#fuera-de-casemurostream-tokens-de-api)**. |
| `GET` | `/health` | — | `{ "status": "ok" }`. |
| `GET` | `/api/dev/status` | — | **Solo en desarrollo** (`DEVMODE=true` + `DEV_LOGIN=true` + `BETTER_AUTH_URL` en localhost; si no, la ruta no existe). Usuarios de prueba disponibles. |
| `POST` | `/api/dev/login` | — | **Solo en desarrollo.** Body `{ "preset": "visitante" \| "seguidor" \| "sub" \| "admin" }`. Crea (o reutiliza) ese usuario de prueba y deja la cookie de sesión, sin Twitch. Lo usa `pnpm dev:local`. |

### Variables de entorno

Ver [`apps/auth/.env.example`](../apps/auth/.env.example).

---

## Eventos, RPC y notifier

Cómo hablan entre sí los servicios por RabbitMQ y cómo llega lo que pasa a las webs en directo: **[RabbitMQ: eventos, RPC y notifier](RABBITMQ)**.

- **Eventos** (exchange `events`): `match.new`, `player.achievement.unlock.onetime` / `.milestone`, `totm.new`, `settings.changed`, `stats.recalculate`, `worker.job` y `worker.sync`.
- **RPC**: api → worker (`worker.rpc`), api → bot (`bot.rpc`) y bot → api (`api.rpc`), con sus métodos y errores.
- **Notifier** (`apps/notifier`, SSE): `GET /events?clubs=…` (público; con sesión, también tus notificaciones), `GET /events/admin` (admins), `GET /notifications`, `GET /notifications/history` y `POST /notifications/read` (con sesión) y `GET /health`.
