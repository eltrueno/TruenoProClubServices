# Trueno Pro Club Services (TPCS)

[Español <img src="https://flagcdn.com/w40/es.png" width="16" height="12" alt="ES">](#es) | [English <img src="https://flagcdn.com/w40/gb.png" width="16" height="12" alt="GB">](#en)

---

## <a id="es"></a> <img src="https://flagcdn.com/w40/es.png" width="24" height="18" alt="ES"> Español

Un sistema integral de gestión para clubes de Pro Clubs (EA FC).

### 📋 Descripción General

Trueno Pro Club Services es una plataforma completa que permite gestionar todos los aspectos de un club de Pro Clubs: miembros, partidos, estadísticas por jugador y posición, logros, equipo del mes de los derbis (TOTM), cuentas de usuario vinculadas a jugadores y anuncios en Discord.

Este proyecto es una **evolución** de [Caracantosmeaos](https://github.com/Caracantosmeaos).

### 🌐 Vista Previa (Live Demo)

Puedes ver el sistema en funcionamiento en el despliegue oficial de **Casemuro City**:
👉 **[https://city.casemuro.stream](https://city.casemuro.stream)**

<table>
  <tr>
    <td width="50%"><img src="docs/assets/screenshots/squad.webp" alt="podio, filtros por posición y habituales"><br><sub><b>Plantilla</b> · podio, filtros por posición y habituales</sub></td>
    <td width="50%"><img src="docs/assets/screenshots/player.webp" alt="posiciones, nota, victorias y números clave"><br><sub><b>Ficha de jugador</b> · posiciones, nota, victorias y números clave</sub></td>
  </tr>
  <tr>
    <td><img src="docs/assets/screenshots/player-stats.webp" alt="radar contra la media de su posición"><br><sub><b>Estadísticas</b> · radar contra la media de su posición</sub></td>
    <td><img src="docs/assets/screenshots/calendar.webp" alt="cada día coloreado por resultado"><br><sub><b>Calendario</b> · cada día coloreado por resultado</sub></td>
  </tr>
  <tr>
    <td><img src="docs/assets/screenshots/match.webp" alt="marcador real, MVP y momentos"><br><sub><b>Partido</b> · marcador real, MVP y momentos</sub></td>
    <td><img src="docs/assets/screenshots/home.webp" alt="el club en cifras"><br><sub><b>Portada</b> · el club en cifras</sub></td>
  </tr>
</table>

<p align="center">
  <img src="docs/assets/screenshots/mobile-player.webp" width="240" alt="Ficha de jugador en móvil">
  &nbsp;&nbsp;
  <img src="docs/assets/screenshots/mobile-matches.webp" width="240" alt="Lista de partidos en móvil">
  <br><sub>En el móvil también: barra de iconos, filtros plegados y todo a una mano.</sub>
</p>

### 🏗️ Arquitectura del Proyecto

**Monorepo** con [pnpm workspaces](https://pnpm.io/workspaces). Todos los servicios Node son **ESM** y se ejecutan con `tsx` en desarrollo y con `node dist/` en producción.

📚 **El detalle está en la [wiki](https://github.com/eltrueno/TruenoProClubServices/wiki)** (carpeta [`docs/`](docs)):
- [API](docs/API.md): endpoints;
- [RabbitMQ](docs/RABBITMQ.md): eventos, RPC y notifier;
- [Webs](docs/WEB.md): qué hay en cada página;
- [Estado](docs/STATUS.md): la página de estado y los bloqueos por el fútbol;
- [AUTH](docs/AUTH.md): usar las cuentas desde otra web.

#### `/packages`

| Paquete | Qué es |
|---|---|
| **shared** | Fuente de verdad del dominio: tipos, constantes (`EVENT_KEYS`, `UserRole`…), helpers puros, modelos mongoose (`shared/models`), ajustes del club y definiciones de logros |
| **eafcapi** | Cliente de la API de EA (puppeteer, necesita Chrome) y `parse.ts`: id de jugador, eventos, DNF, penaltis y marcador real |
| **mq** | RabbitMQ común: conexión con reconexión, eventos (con reintentos) y **RPC** entre api, worker y bot ([wiki](docs/RABBITMQ.md)) |
| **auth** | Instancia compartida de Better Auth (Twitch, cookies entre subdominios, campos extra) |
| **imagerenderer-client** | Cliente tipado del servicio de imágenes |

Sobre los logros:
- **De club** (`shared/achievements.definitions.ts`): una línea por logro (qué mide, cuánto, CasePuntos y apartado; la rareza sale de ellos). Cuentan todos los partidos del jugador en el club.
- **De cuenta** (`shared/achievements.account.ts`): comunes a todos los clubes, solo para cuentas vinculadas, y no se pierden.
- **CasePuntos** (`shared/levels.ts`): la suma de todos. Dan el nivel, con su marco, y el puesto en el ranking. Otros servicios lo leen ya resuelto en [`GET /styles`](docs/API.md#aspecto-para-otros-servicios).
- **Bienvenida** (`/bienvenida` en accounts): los primeros pasos de una cuenta: encontrar tu jugador, pedir la vinculación y activar los avisos ([detalle](docs/WEB.md#bienvenida-bienvenida)).
- **Primeros pasos** en la cuenta: una lista corta para conocer las webs; al completarla, un logro con su fondo y su título ([detalle](docs/WEB.md#primeros-pasos)).
- **Editar perfil** (`/perfil` en accounts): marco, fondo y título del jugador, que se desbloquean con niveles, logros o siendo sub.
- **Títulos en juego** (`shared/titles.ts`): Pichichi, Asistente, Cerebro, Mariscal, Muro, Zamora y MVP de cada club, del mes y de la temporada, y El más buscado (más rojas), solo de la temporada ([reglas](docs/API.md#títulos-en-juego)).
- **Jugador del mes** (`shared/monthAward.ts`): uno entre todos los clubes, por votación en accounts (`/votar`) del 1 al 5 de cada mes ([reglas](docs/API.md#jugador-del-mes)).

#### `/apps`

##### **api** — REST API
- Express + Mongoose: club, miembros, partidos, stats, logros, TOTM, medias por posición, vinculación cuenta ↔ jugador y el backend del panel admin.
- Las rutas protegidas validan la sesión contra el auth.
- También hace de puente con el ingest, el worker y el bot por RPC (ping, sincronizar, canales del bot…) y guarda los **ajustes del club**.
- 📖 [Endpoints](docs/API.md)

##### **ingest** — Partidos de EA
- Cada `INGEST_INTERVAL` segundos pregunta a EA y **solo guarda**: los partidos nuevos (sin procesar) y los datos de los socios.
- Avisa al worker con `match.ingested`. Se puede tener más de una réplica: guardar no duplica nada.
- Contesta al panel por RPC: estado y «Sincronizar ahora».

##### **worker** — Cálculo
- Procesa lo que guarda el ingest **por orden de fecha**: da de alta a los miembros, acumula stats y evalúa logros.
- Avisa por RabbitMQ: partidos nuevos (con sus momentos), logros y TOTM.
- **Títulos en juego**: quién va primero este mes y en la temporada, y avisa a quien gana o pierde uno.
- **Logros de cuenta**: tras procesar y cada `WORKER_INTERVAL`, con los datos de cada cuenta que da el auth (`AUTH_API_TOKEN`).
- **TOTM del derbi**: el once del mes contando solo los City vs United, el último día a las 21:00 o cuando diga el panel.
- Contesta al panel por RPC: recalcular, rehacer un TOTM y mantenimientos, como trabajos que se siguen hasta que acaban.
- Lo que toca stats va en una cola de una en una, para no pisarse.

##### **auth** — Servicio de autenticación
- Express + Better Auth + MongoDB. Login con Twitch y sincronización de follow, sub y rol.
- **Discord**: solo vincularlo a la cuenta (se entra siempre con Twitch).
- **Tokens de API** para servicios de fuera (`GET /api/v1/accounts`; ver [AUTH](docs/AUTH.md)).

##### **web** — Web del club
- Astro 7 + Vue 3 + Tailwind 4 + DaisyUI 5, **estática**, en GitHub Pages.
- **Un club por build** (`PUBLIC_CLUB`): los demás clubes tienen un repo satélite que la compila con su club.
- Portada, plantilla, partidos (lista y calendario), fichas de jugador (estadísticas, forma, logros, comparador) y de partido, ranking de títulos y TOTM.
- **SEO**: resumen sin JS con datos reales, JSON-LD e imágenes para compartir generadas en el build.
- **En directo** (con notifier): la página se pone al día sola con cada partido o TOTM, avisos, una campana con tus notificaciones (logros, partidos, rachas, TOTM) en la pastilla de la cuenta, «N viendo» en fichas y TOTM, y el aviso de la web en una barra abajo.
- **Con directo en Twitch**: arriba en la portada, con lo que lleva el club en ese directo, y «En directo» en el menú.
- La cuenta no vive aquí: login y ajustes están en accounts.
- 📖 [Qué hay en cada página](docs/WEB.md#web-del-club)

##### **accounts-front** — Cuenta y panel admin (`accounts.casemuro.stream`)
- Misma base que la web, en un Worker de Cloudflare (solo estáticos) que se publica solo con cada push a `main`.
- **Común a todos los clubes**:
  - login (con vuelta segura a la web de origen) y perfil;
  - conexiones (Discord) y **Mi jugador**;
  - **notificaciones**: qué te avisa y dónde (en la campana de las webs o por **push**, también con la web cerrada), con su historial (`/notificaciones`), privacidad (también ocultar tu jugador en las webs) y borrar la cuenta;
  - instalable como app (Android, escritorio; en iPhone, «Añadir a pantalla de inicio»);
  - páginas legales y licencias (`pnpm licenses` regenera la lista al cambiar dependencias).
- **Panel admin** (`/admin`), con un lateral: el club arriba (vale para todo) y las secciones en dos grupos:
  - **del club**: Solicitudes, Jugadores y Partidos;
  - **Bot y avisos**: qué anuncia el bot y dónde, pausar la sincronización, el aviso de la web y los interruptores del directo;
  - **Sistema**: worker en directo, quién hay ahora en las webs, mandar un aviso al momento, sincronizar o recalcular, y herramientas;
  - **comunidad**: Cuentas y Tokens de API.
- 📖 [El panel y el despliegue en Cloudflare](docs/WEB.md#accounts)

##### **market-front** — Mercado de fichajes (`mercado.casemuro.stream`)
- Lo del Discord de la comunidad, con jugadores verificados. Con tu cuenta (y Discord conectado) publicas y gestionas tus anuncios.
- Web aparte, como las de los clubes, con el estilo de accounts. Los datos, de la api del bot del mercado (repo aparte).
- 📖 [Qué tiene y cómo se publica](docs/WEB.md#mercado-de-fichajes)

##### **status** — Página de estado (`status.casemuro.stream`)
- Worker de Cloudflare aparte del servidor: cada 5 min mira webs, login, apis y partidos, y avisa en Discord si algo se cae.
- Detecta si algún operador bloquea las webs por el fútbol y se lo dice a quien lo usa.
- 📖 [Cómo va y cómo se publica](docs/STATUS.md)

##### **discordbot** — Bot de Discord
- Anuncia partidos (con sus momentos: debuts, partido 100, hat-tricks, rachas…), el TOTM del derbi y los logros.
- Qué anuncia y en qué canales se decide en el panel (**Bot y avisos**) y se aplica sin reiniciar. Por defecto, solo el TOTM en los canales de `config.js`, como siempre.
- **Menciones**: el Discord de cada jugador sale de las cuentas (api + auth con `AUTH_API_TOKEN`); sin token, pone el nombre.
- Sin comandos: al arrancar quita los que hubiera (el antiguo `/stats`).

##### **imagerenderer** — Renderizado de imágenes
- Captura páginas de la web con puppeteer para las imágenes que publica el bot.

##### **notifier** — Directo en las webs
- Escucha el RabbitMQ de **cada club** y lo reenvía a los navegadores por **SSE**.
- `/events`: público (partidos, TOTM, logros, aviso de la web).
- `/events/admin`: solo admins; trabajos y sincronizaciones del worker.
- `/presence`: quién está viendo cada ficha.
- `/alive`: la web sigue ahí; las conexiones colgadas se cortan.
- `/stream`: el directo de Twitch de ahora; avisa al empezar a quien lo haya pedido.
- **Notificaciones de cada cuenta**: logros, tu partido, tus rachas y las del equipo, el TOTM y tu cuenta.
  - Se guardan (`/notifications`, la campana) y van por **push** (por el auth), según lo que tenga encendido cada uno.
  - Lo leído se sincroniza al momento en todas tus pestañas y dispositivos.
- 📖 [Cómo funciona](docs/RABBITMQ.md#notifier-directo-en-las-webs)

### 🔑 Identidad de los jugadores

La clave de un jugador es su **`playerId`** (id de EA), no su nombre: así los datos siguen aunque cambie de gamertag. EA solo da el id en `clubs/matches`, por lo que **los miembros se crean a partir de los partidos**: quien juega, existe. `playerName` es el último nombre visto y cada miembro guarda su `nameHistory`.

Reglas relacionadas:
- **Minutos mínimos**: un jugador con menos de 15' se guarda en el partido, pero ese partido no le cuenta para stats, medias, logros ni TOTM (`MIN_SECONDS_PLAYED`).
- **Partido nulo**: si nadie llega a 15', el partido se ve (etiqueta «Nulo») pero no cuenta para nada.
  - Un admin puede marcarlo o desmarcarlo a mano y el worker recalcula al momento.
- **DNF**:
  - en liga y playoff: flag de EA + 3-0 forzado + agregado de jugadores que no cuadra;
  - en amistosos, EA no pone el flag: es abandono si además el partido se cortó antes del 80'.
  - Pierde el que se va y se guarda el marcador real.
- **Penaltis** (solo playoff y amistoso): goles de más en los dos clubes, prórroga jugada y una tanda con ganador. Si no, los goles de más son en propia.
  - Se guardan el marcador real y `penaltiesScore` por club.
  - Los guardados con la detección antigua se arreglan desde el panel (Sistema › Herramientas).

## 📊 Diagrama de la aplicación

<p align="center"><img src="docs/assets/architecture.svg" alt="Arquitectura: EA → ingest → MongoDB ← api ← webs; el ingest avisa por RabbitMQ y el worker procesa en orden y publica los eventos, que escuchan el bot y el notifier; el api habla con el ingest, el worker y el bot por RPC; el notifier guarda las notificaciones de cada cuenta en MongoDB y pide al auth el push y el registro de avisos"></p>

**Qué pasa cuando se juega un partido:**

```mermaid
sequenceDiagram
    autonumber
    participant EA as EA Pro Clubs
    participant I as ingest
    participant W as worker
    participant DB as MongoDB
    participant MQ as RabbitMQ
    participant B as bot de Discord
    participant N as notifier
    participant Web as web del club
    I->>EA: ¿partidos nuevos?
    EA-->>I: partido 4-1
    I->>DB: guarda el partido (sin procesar)
    I->>MQ: match.ingested
    MQ->>W: despierta
    W->>DB: procesa los pendientes por fecha: stats y logros
    W->>MQ: match.new + logros + tu partido y tus rachas
    par Discord
        MQ->>B: anuncio con imagen y momentos
    and Navegadores
        MQ->>N: evento
        N-->>Web: SSE: aviso «nuevo partido»
    and Tu cuenta
        MQ->>N: player.match (cola notifier.inbox)
        N->>DB: guarda tus notificaciones
        N-->>Web: SSE: a tu campana (y push al móvil)
    end
```

Más detalle en la wiki: [RabbitMQ](docs/RABBITMQ.md) y [Home](docs/Home.md).

### 🚀 Primeros Pasos

#### Requisitos Previos
- Node.js 22+ (recomendado 24)
- pnpm 10+
- Google Chrome (para `eafcapi` / `imagerenderer`)
- MongoDB y RabbitMQ

#### Instalación

```bash
git clone <repository-url>
cd TruenoProClubServices

pnpm install

# Compila packages y apps (respeta el orden de dependencias: shared → resto)
pnpm build
```

### 📦 Scripts

Todos los servicios Node (`api`, `worker`, `auth`, `notifier`) comparten los mismos scripts:

```bash
pnpm --filter @trueno-proclub-services/api dev     # tsx watch (recarga en caliente)
pnpm --filter @trueno-proclub-services/api start   # tsx sin watch
pnpm --filter @trueno-proclub-services/api build   # tsc → dist/
pnpm --filter @trueno-proclub-services/api serve   # node dist/…
```

Sustituye `api` por `worker`, `authservice` o `notifier`. Los packages (`shared`, `mq`, `auth`, `eafcapi`) se compilan con `build`; si cambias algo en `shared` recuerda recompilarlo (o `pnpm --filter @trueno-proclub-services/shared dev` para watch).

Web:

```bash
pnpm --filter @trueno-proclub-services/web dev      # http://localhost:4321
pnpm --filter @trueno-proclub-services/web build    # → apps/web/dist (estático)
pnpm --filter @trueno-proclub-services/web preview
pnpm --filter @trueno-proclub-services/web check    # astro check
```

Para desarrollar contra un api local, `apps/web/.env` con `PUBLIC_API_URL=http://localhost:3999`.

#### ✅ Pruebas: `pnpm test`

`pnpm test` compila `shared` y `auth` y pasa todas las pruebas del monorepo con [Vitest](https://vitest.dev) (`apps/*/test`, `packages/*/test`; `pnpm test:watch` para dejarlas mirando). Entre otras cosas:

- **auth**: sincronización con Twitch, modelo de usuario y hooks de Better Auth (contra un Mongo en memoria), login de desarrollo, limpieza de vínculos y la vuelta del login de accounts;
- **worker**: penaltis, mantenimientos, trabajos del panel y momentos del partido;
- **mq y notifier**: el RPC (respuestas, timeouts, caídas) y el reparto de eventos en directo;
- **web**: la lógica pura de plantilla, partidos, calendario, radares, comparaciones de stats y el historial de los partidos;
- **shared**: los ajustes del club.

Las que usan Mongo tiran de `mongodb-memory-server`: la primera vez descarga el binario de Mongo (~100 MB).

#### 🧪 Probar las cuentas en local: `pnpm dev:local`

Con los servicios de producción no se puede probar el login desde localhost (CORS, cookies de `.casemuro.stream` y la URL de vuelta de Twitch). `pnpm dev:local` ([`scripts/dev-local.mjs`](scripts/dev-local.mjs)) arranca todo en localhost con la configuración buena, sin tocar los `.env`:

| Servicio | URL |
|---|---|
| accounts | http://localhost:4323/login |
| web (city) | http://localhost:4321 |
| api (city) | http://localhost:3010 |
| auth | http://localhost:3001 |

- **Twitch:** usa las credenciales de `apps/auth/.env`; si ahí no está `TWITCH_CHANNEL_ID`, busca el id del canal de `mr_casemuro` (o `DEV_TWITCH_CHANNEL`).
- **Entrar sin Twitch:** en el login de accounts aparecen botones para entrar como usuario de prueba (nueva, visitante, seguidor, sub, admin). Es un login de desarrollo del auth (`/api/dev/*`) que solo existe con `DEVMODE=true`, `DEV_LOGIN=true` **y** `BETTER_AUTH_URL` en localhost a la vez; en producción no existe. Para probar el login real con Twitch, añade `http://localhost:3001/api/auth/callback/twitch` a las redirect URLs de la app de Twitch.
- **Bases de datos:** saca la conexión de `apps/api/.env` (`MONGO_URL`). El auth usa su propia base de desarrollo (`tpcs_auth_dev`). La base del club es la de `apps/api/.env` (casi solo lectura). La compartida (vínculos, solicitudes, fotos globales) es por defecto una **copia de desarrollo** (`tpcs27_shared_dev`), para que lo que pruebes no aparezca en el `/admin` de verdad; con `pnpm dev:local --real-shared` se usa la real. Las subidas de fotos a R2 van desactivadas y la limpieza de vínculos huérfanos no corre en `DEVMODE`.
- `--only=auth,api` arranca solo algunos. Ctrl+C lo para todo.

### 🔧 Configuración

Cada app tiene un `.env.example` con todas sus variables comentadas:

- [`apps/api/.env.example`](apps/api/.env.example)
- [`apps/ingest/.env.example`](apps/ingest/.env.example)
- [`apps/worker/.env.example`](apps/worker/.env.example)
- [`apps/auth/.env.example`](apps/auth/.env.example)
- [`apps/notifier/.env.example`](apps/notifier/.env.example)
- [`apps/discordbot/.env.example`](apps/discordbot/.env.example)
- [`apps/web/.env.example`](apps/web/.env.example) (`PUBLIC_CLUB`, `PUBLIC_SITE_URL`, `PUBLIC_API_URL`, `PUBLIC_AUTH_URL`, `PUBLIC_ACCOUNTS_URL`, `PUBLIC_NOTIFIER_URL`; en el deploy se leen de las *repository variables*)
- [`apps/accounts-front/.env.example`](apps/accounts-front/.env.example) (`PUBLIC_SITE_URL`, `PUBLIC_AUTH_URL` y, en local, el api de cada club). En producción las variables se ponen en el Worker de Cloudflare (variables del build)

Las más importantes:

| Variable | Apps | Descripción |
|---|---|---|
| `MONGO_URL` / `MONGODB_URI` | api, ingest, worker / auth | Conexión a MongoDB (en api, ingest y worker, la base del club) |
| `SHARED_DB_NAME` | api, worker | Base común a todos los clubes (vínculos, fotos globales, solicitudes). Por defecto `tpcs27_shared`. El usuario de `MONGO_URL` necesita `readWrite` también sobre ella |
| `CLUBID` | api, ingest, worker | Id del club en EA. **Cambia con cada entrega** (FC27 = club nuevo) |
| `PLATFORM` | api, ingest | `common-gen5`, `common-gen4` o `nx` |
| `ALLOWED_ORIGINS` | api, auth | Orígenes permitidos (CORS / trustedOrigins), separados por coma. Tienen que incluir `https://accounts.casemuro.stream`: en el auth para que el login de Twitch pueda volver allí, y en el api de cada club para que accounts pueda consultar el jugador y pedir la vinculación |
| `AUTH_URL` | api | URL del auth service para validar sesiones en rutas protegidas |
| `IDENTITY_CLEANUP_HOURS` | api | Cada cuántas horas se liberan los jugadores vinculados a cuentas borradas (24) |
| `WEB_URL` | api | Web del club: a dónde llevan los enlaces para compartir y de dónde se lee `/club.json` (`https://city.casemuro.stream`) |
| `DEVMODE` | api, auth | CORS abierto y cookies sin dominio, solo para desarrollo |
| `RABBITMQ_URL` | ingest, worker, discordbot, api | Conexión a RabbitMQ: el vhost **del club**, el mismo en los tres (eventos y RPC) |
| `CLUBS` | notifier | El RabbitMQ de cada club: `id=url` separados por `;` (`city=amqp://…;united=amqp://…`) |
| `ALLOWED_ORIGINS`, `AUTH_URL`, `PORT`, `MAX_CLIENTS` | notifier | Webs que pueden escuchar (CORS), auth para validar a los admin, puerto (3500) y conexiones como mucho (2000) |
| `AUTH_API_TOKEN` | notifier | Token de API del auth creado con el nombre `notifier`: para el push, saber qué notificaciones quiere cada cuenta y apuntar los avisos en el registro. Sin él, ni push ni registro (y las preferencias, las de por defecto) |
| `MONGO_URL` | notifier | MongoDB con acceso a la base compartida (`SHARED_DB_NAME`, por defecto `tpcs27_shared`): ahí se guardan las notificaciones. Sin ella, no hay campana (el push sí sale) |
| `MARKET_INBOX_TOKEN` | notifier | Token que usa el bot del mercado para mandar lo de los anuncios de cada uno (`POST /inbox/market`). Sin él, no llega nada del mercado |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | auth | Claves del push (`npx web-push generate-vapid-keys`, una vez: si cambian, hay que volver a activarlo en cada dispositivo). Sin ellas, no hay push |
| `PUSH_TOKEN_NAMES` | auth | Nombres de los tokens de API que pueden mandar push y leer qué notificaciones quiere cada cuenta (por defecto `notifier`) |
| `AUDIT_TOKEN_NAMES` | auth | Nombres de los tokens de API que pueden apuntar en el registro de acciones (por defecto `market,notifier`) |
| `PUBLIC_NOTIFIER_URL` | web, accounts-front | URL pública del notifier (p. ej. `https://events.casemuro.stream`). Sin ella, sin directo |
| `PUBLIC_MARKET_API_URL` | market-front | Api del bot del mercado (`https://marketbot.casemuro.stream`; en un subdominio de casemuro.stream para que llegue la cookie). Sin ella, dice que no está disponible |
| `PUBLIC_MARKET_URL` | web, accounts-front | Web del mercado (por defecto, `https://mercado.casemuro.stream`) |
| `PUBLIC_STATUS_URL` / `PUBLIC_STATUS_BACKUP_URL` | web, accounts-front, market-front | [Página de estado](docs/STATUS.md) y su segunda dirección (`workers.dev`). Opcionales |
| `DISCORD_WEBHOOK` | status | Secreto del Worker: a dónde avisa en Discord. Sin él, no avisa |
| `INGEST_INTERVAL` | ingest | Segundos entre preguntas a EA (sin él, usa `WORKER_INTERVAL`; por defecto 300) |
| `WORKER_INTERVAL` | worker | Segundos entre vueltas del worker: lo que quede por procesar y los logros de cuenta |
| `FORCE_RECALCULATE` | worker | Recalcula todas las stats y logros desde el histórico al arrancar (también lo hace solo si cambian las condiciones de algún logro) |
| `CLUB_CACHE_MS`, `CLUB_RETRY_MS` | api | TTL de la caché de `/club` y espera tras un fallo de EA |
| `CLUB_API_URL` | auth | Api de un club cualquiera (por defecto `https://api.casemuro.stream`): de ahí saca el jugador vinculado a cada cuenta para `GET /api/v1/accounts` |
| `API_TOKEN_RATE_LIMIT` | auth | Peticiones por minuto y token de API (120 por defecto) |
| `TWITCH_CLIENT_ID/SECRET`, `TWITCH_CHANNEL_ID` | auth | Proveedor Twitch y canal a seguir (`TWITCH_CHANNEL_ID` es el id **numérico** del canal) |
| `DISCORD_CLIENT_ID/SECRET` | auth | App de Discord para **vincular** Discord a la cuenta (opcional; vale la del bot). En la app hay que añadir el redirect `<BETTER_AUTH_URL>/api/auth/callback/discord`. Sin ellas no se puede vincular |
| `AUTH_URL`, `AUTH_API_TOKEN` | discordbot, worker | Auth service y token de API (se crea en `/admin` de accounts). Bot: para saber el Discord de cada jugador (sin token pone nombres en vez de menciones). Worker: datos de cada cuenta para los logros de cuenta (sin token solo evalúa los que dependen del juego) |
| `TWITCH_SYNC_INTERVAL_MINUTES`, `TWITCH_SYNC_STALE_MINUTES`, `TWITCH_SYNC_RETRY_MINUTES` | auth | Cada cuánto pasa el repaso de follow/sub (60), a partir de cuándo se consideran viejos los datos (360) y espera tras un intento fallido (10) |
| `BETTER_AUTH_SECRET` | auth | Firma las sesiones y cifra los tokens de Twitch guardados. Si cambia, los usuarios tendrán que volver a conectar Twitch |
| `PUPPETEER_EXECUTABLE_PATH` | api, ingest, imagerenderer | Ruta a Chrome si no está en la ubicación por defecto |

#### Servicios Externos

```bash
docker run -d -p 27017:27017 --name mongodb mongo:7
docker run -d -p 5672:5672 -p 15672:15672 --name rabbitmq rabbitmq:3-management
```

### 📂 Estructura de Carpetas

```
packages/
├── shared/src/
│   ├── constants.ts              # Enums / constantes de dominio
│   ├── helpers.ts                # Helpers puros (validación de datos de EA, minutos mínimos, partidos nulos…)
│   ├── achievements.definitions.ts
│   ├── types/                    # Interfaces
│   └── models/                   # Esquemas mongoose (api + worker)
├── eafcapi/src/
│   ├── core/                     # Llamadas a EA + parse.ts
│   └── model/                    # Tipos de la respuesta de EA
├── mq/src/                       # RabbitMQ común: conexión, eventos y RPC (api, worker, bot, notifier)
├── auth/src/                     # createAuth() de Better Auth
├── ui/src/                       # Componentes de Vue e iconos comunes a las webs y a accounts (sin compilar)
└── image-renderer-client/

apps/
├── api/src/
│   ├── controllers/  routes/  services/  middleware/  database/
│   └── app.ts
├── ingest/src/
│   ├── dtos/                     # MatchDTO, MatchPlayerDTO, MemberInfoDTO
│   ├── matches.ts  members.ts    # lo que se guarda de EA
│   ├── sync.ts  rpc.ts  index.ts # intervalo, «Sincronizar ahora» y arranque
├── worker/src/
│   ├── services/                 # processor, member, playerStats, achievement, totm, averageStats
│   ├── jobs/  events/  config/  utils/
│   └── index.ts
├── auth/src/
│   ├── routes/                   # twitch, public, admin
│   ├── services/  middleware/  models/  db/
│   └── index.ts
├── accounts-front/src/          # accounts.casemuro.stream (Worker de Cloudflare)
│   ├── pages/                    # / (cuenta), /login, /privacidad, /aviso-legal, /licencias, 404
│   ├── components/account/       # Tarjetas: perfil, conexiones, mi jugador, privacidad, borrar
│   ├── components/admin/         # Panel admin: una pestaña por componente
│   ├── lib/                      # auth.ts, api.ts (auth + api de cada club), redirect.ts (vuelta segura)
│   └── config/site.ts            # URL del auth y clubes
├── market-front/src/            # mercado.casemuro.stream: los estilos y la sesión, de accounts-front
├── web/src/
│   ├── pages/                    # Una página por ruta (sin [params]: query string)
│   ├── components/  layouts/  composables/
│   ├── lib/                      # api.ts (cliente tipado), auth.ts, query.ts (rutas)
│   ├── services/  model/         # FetchService + entidades de vista
│   └── styles/global.css         # Tailwind 4 + temas DaisyUI
├── status/src/                   # status.casemuro.stream (Worker de Cloudflare)
├── discordbot/src/               # hook/ (avisos), handlers/ (eventos y RPC), settings.js
├── imagerenderer/src/
└── notifier/src/                # SSE: index.ts (servidor), mapEvent.ts, hub.ts, config.ts; notifications.ts, store.ts, prefs.ts y push.ts (notificaciones de cada cuenta); stream.ts (directo de Twitch)
```

### 🔌 Endpoints

Documentados en **[docs/API.md](docs/API.md)** (REST API y auth service); los eventos, el RPC y el notifier, en **[docs/RABBITMQ.md](docs/RABBITMQ.md)**. La API también expone un índice en `GET /`.

Para usar las cuentas desde otra web (login compartido y sesión dentro de `casemuro.stream`, tokens de API desde fuera): **[docs/AUTH.md](docs/AUTH.md)**.

### 🗓️ Base de Datos

**Motor**: MongoDB. Nombres de colección explícitos en `packages/shared/src/models`:

| Colección | Contenido |
|---|---|
| `clubs` | Caché de info + stats globales del club |
| `members` | Miembros (`playerId` único, `playerName`, `nameHistory`, `pro*`, `imageUrl` = foto propia del club) |
| `matches` | Partidos normalizados (`_id` = `matchId`) |
| `member_stats_officials` / `member_stats_friendlies` | Stats acumuladas por jugador y posición |
| `player_average_stats` | Medias del club por posición |
| `achievements_definitions` / `achievements_unlocked` | Definiciones y desbloqueos de los logros de club |
| `achievements_progress` | Estado por jugador para los logros de rachas y calendario |
| `player_club_totals` / `account_achievements_unlocked` (base compartida) | Resumen de cada jugador en cada club y desbloqueos de los logros de cuenta |
| `club_settings` | Ajustes del club (bot, worker, aviso de la web) desde el panel |
| `worker_status` / `worker_tasks` | Estado del worker para el panel y migraciones hechas |

Cada club tiene su base (la de `MONGO_URL`). Además hay una **base compartida** entre clubes (`SHARED_DB_NAME`, por defecto `tpcs27_shared`) para lo que es de la persona y no del club:

| Colección | Contenido |
|---|---|
| `players` | Identidad global por `playerId`: cuenta vinculada (`userId`, una cuenta = un jugador en todos los clubes) y foto por defecto (`imageUrl`) |
| `link_requests` | Solicitudes de vinculación cuenta ↔ jugador |
| `club_titles` | Títulos en juego de cada club, por mes y temporada |
| `month_votes`, `month_awards` | Votos (60 días) y ganadores del jugador del mes |
| `derby_matches`, `derby_totms`, `derby_totm_settings` | Derbis, el TOTM de cada mes y cuándo sale |

La foto que ve la web es la del club si la tiene y, si no, la global. El api migra solo (una vez por base de club, al arrancar) el vínculo y las fotos que antes vivían en `members`; ver [docs/API.md](docs/API.md).

La base de datos de auth (Better Auth) es independiente: `user`, `session`, `account`, `verification`.

### 🚦 Comprobaciones

Cada PR (y cada push a `dev`) pasa en GitHub las pruebas y compila los servicios y las tres webs (`.github/workflows/checks.yml`). Para que nada roto llegue a `main`, su protección exige el job **Todo bien**.

### 🐳 Docker

Cada push a `main` o `dev` publica las imágenes de `api`, `worker`, `ingest`, `auth`, `discordbot`, `imagerenderer` y `notifier` en GHCR (`.github/workflows/publish-images.yml`): `ghcr.io/eltrueno/tpcs-<app>:main` | `:dev` | `:<sha>` (y `:latest` en main), multi-arquitectura (`linux/amd64` + `linux/arm64`). Si los paquetes salen privados, en el servidor hay que hacer `docker login ghcr.io` con un PAT `read:packages`.

Cada servicio tiene su `Dockerfile` (build multi-stage desde la raíz del repo):

```bash
docker build -f apps/<app>/Dockerfile -t tpcs-<app> .   # api, worker, ingest, auth, discordbot, imagerenderer, notifier
```

### 🔐 Seguridad

- **CORS** con `credentials` y lista de orígenes (`ALLOWED_ORIGINS`).
- **Sesiones** en cookie de dominio `.casemuro.stream`; las rutas admin del api validan sesión y rol `admin` contra el auth service.
- **Error handling** centralizado y tipos fuertes desde `shared`.

### 📝 Tecnologías Principales

| Componente | Tecnologías |
|-----------|------------|
| **API / Ingest / Worker / Auth / Notifier** | Node ESM, TypeScript, tsx, Express, Mongoose / MongoDB, Better Auth, RabbitMQ (eventos + RPC), SSE |
| **EA** | puppeteer |
| **Frontend Web** | Astro 7, Vue 3, Tailwind CSS 4, DaisyUI 5, Chart.js · GitHub Pages y Cloudflare Workers |
| **Tooling** | pnpm workspaces, Docker, GitHub Actions (Pages + wiki) |

### 👨‍💻 Autor

**el_trueno**

### 📄 Licencia

[PolyForm Noncommercial 1.0.0](LICENSE): se puede usar, modificar y compartir sin fines comerciales, citando al autor.

### 🤝 Contribuciones

1. Fork el repositorio
2. Crea una rama para tu feature (`git checkout -b feature/AmazingFeature`)
3. Commit tus cambios
4. Push a la rama y abre un Pull Request

---

## <a id="en"></a> <img src="https://flagcdn.com/w40/gb.png" width="24" height="18" alt="GB"> English

A comprehensive management system for Pro Clubs (EA FC).

### 📋 Overview

Trueno Pro Club Services manages every aspect of a Pro Club: members, matches, per-player and per-position stats, achievements, a derby team of the month (TOTM), user accounts linked to players and Discord announcements.

This project is an **evolution** of [Caracantosmeaos](https://github.com/Caracantosmeaos).

### 🌐 Live Demo

👉 **[https://city.casemuro.stream](https://city.casemuro.stream)** (Casemuro City deployment)

<table>
  <tr>
    <td width="50%"><img src="docs/assets/screenshots/squad.webp" alt="podium, position filters and regulars"><br><sub><b>Squad</b> · podium, position filters and regulars</sub></td>
    <td width="50%"><img src="docs/assets/screenshots/player.webp" alt="positions, rating, win rate and key numbers"><br><sub><b>Player page</b> · positions, rating, win rate and key numbers</sub></td>
  </tr>
  <tr>
    <td><img src="docs/assets/screenshots/player-stats.webp" alt="radar against the average for their position"><br><sub><b>Stats</b> · radar against the average for their position</sub></td>
    <td><img src="docs/assets/screenshots/calendar.webp" alt="every day coloured by result"><br><sub><b>Calendar</b> · every day coloured by result</sub></td>
  </tr>
  <tr>
    <td><img src="docs/assets/screenshots/match.webp" alt="real score, MVP and match moments"><br><sub><b>Match</b> · real score, MVP and match moments</sub></td>
    <td><img src="docs/assets/screenshots/home.webp" alt="the club in numbers"><br><sub><b>Home</b> · the club in numbers</sub></td>
  </tr>
</table>

<p align="center">
  <img src="docs/assets/screenshots/mobile-player.webp" width="240" alt="Player page on mobile">
  &nbsp;&nbsp;
  <img src="docs/assets/screenshots/mobile-matches.webp" width="240" alt="Match list on mobile">
  <br><sub>Mobile too: icon navbar, collapsible filters, everything one-handed.</sub>
</p>

### 🏗️ Project Architecture

**Monorepo** with [pnpm workspaces](https://pnpm.io/workspaces). Every Node service is **ESM**, run with `tsx` in development and `node dist/` in production.

📚 **Details live in the [wiki](https://github.com/eltrueno/TruenoProClubServices/wiki)** (the [`docs/`](docs) folder, in Spanish):
- [API](docs/API.md): endpoints;
- [RabbitMQ](docs/RABBITMQ.md): events, RPC and notifier;
- [Webs](docs/WEB.md): what each page has;
- [Status](docs/STATUS.md): the status page and the football blocks;
- [AUTH](docs/AUTH.md): using the accounts from another site.

#### `/packages`

| Package | What it is |
|---|---|
| **shared** | Domain source of truth: types, constants (`EVENT_KEYS`, `UserRole`…), pure helpers, mongoose models (`shared/models`), club settings and achievement definitions |
| **eafcapi** | EA API client (puppeteer, needs Chrome) and `parse.ts`: player id, events, DNF, penalties and real score |
| **mq** | Shared RabbitMQ: auto-reconnecting connection, events (with retries) and **RPC** between api, worker and bot ([wiki](docs/RABBITMQ.md)) |
| **auth** | Shared Better Auth instance (Twitch, cross-subdomain cookies, extra fields) |
| **imagerenderer-client** | Typed client for the image renderer |

About achievements:
- **Club** ones (`shared/achievements.definitions.ts`): one line each (what it measures, how much, points and category; rarity comes from points, called CasePuntos). They count every match the player played for the club.
- **Account** ones (`shared/achievements.account.ts`): shared across clubs, only for linked accounts, never lost.
- **CasePuntos** (`shared/levels.ts`): the sum of them all. They set the level, with its frame, and the ranking position. Other services can read it all resolved from [`GET /styles`](docs/API.md#aspecto-para-otros-servicios).
- **Welcome** (`/bienvenida` in accounts): an account's first steps: find your player, ask to link it and turn on notifications ([details](docs/WEB.md#bienvenida-bienvenida)).
- **First steps** in the account: a short list to get to know the sites; finishing it gives an achievement with its own background and title ([details](docs/WEB.md#primeros-pasos)).
- **Edit profile** (`/perfil` in accounts): the player's frame, background and title, unlocked with levels, achievements or by being a sub.
- **Live titles** (`shared/titles.ts`): top scorer, assists, passes, best defender, clean sheets (defenders and keepers) and MVP of each club, per month and per season, plus most red cards, per season only ([rules](docs/API.md#títulos-en-juego)).
- **Player of the month** (`shared/monthAward.ts`): one across all clubs, voted in accounts (`/votar`) from the 1st to the 5th of each month ([rules](docs/API.md#jugador-del-mes)).

#### `/apps`

- **api** — REST API.
  - Express + Mongoose: club, members, matches, stats, achievements, TOTM, position averages, account ↔ player linking and the admin panel backend.
  - Protected routes validate the session against auth.
  - Bridges to the ingest, the worker and the bot over RPC, and stores the **club settings**.
  - 📖 [Endpoints](docs/API.md)
- **ingest** — EA matches.
  - Every `INGEST_INTERVAL` seconds it asks EA and **only stores**: new matches (unprocessed) and member data.
  - Wakes the worker with `match.ingested`. It can run as several replicas: storing never duplicates.
  - Answers the panel over RPC: status and "Sync now".
- **worker** — Computation.
  - Processes what the ingest stored **in date order**: registers members, accumulates stats and evaluates achievements.
  - Announces over RabbitMQ: new matches (with their moments), achievements and the TOTM.
  - Works out who holds the live titles and notifies whoever wins or loses one.
  - Opens the player of the month vote, counts it and announces the winner.
  - Account achievements are evaluated after processing and every `WORKER_INTERVAL`.
  - Derby TOTM: the best XI of the month counting only City vs United matches, on the last day at 21:00 (Madrid) or whenever the panel says.
  - Answers the panel over RPC: recalculate, redo a TOTM and maintenance, as jobs followed until they finish.
  - Anything touching stats runs one at a time.
- **auth** — Express + Better Auth + MongoDB.
  - Twitch login and follow/sub/role sync.
  - Discord linking (link only).
  - **API tokens** for external services ([AUTH](docs/AUTH.md)).
- **web** — Club site.
  - Astro 7 + Vue 3 + Tailwind 4 + DaisyUI 5, **static**, on GitHub Pages.
  - **One club per build** (`PUBLIC_CLUB`); other clubs have a satellite repo that builds it with their club.
  - Pages: home, squad, matches (list and calendar), player pages (stats, form, achievements, compare), match pages, titles ranking and TOTM.
  - **SEO**: no-JS summary with real data, JSON-LD and build-time share images.
  - **Live** (with the notifier): the page updates itself on each match or TOTM, toasts, a bell with your notifications (achievements, matches, streaks, TOTM) in the account pill, "N watching" on match/player pages and the TOTM, and the site notice in a bottom bar.
  - **While live on Twitch**: the stream on top of the home page with the club's results during it, and an "En directo" badge in the menu.
  - 📖 [What each page has](docs/WEB.md#web-del-club)
- **accounts-front** — Account and admin panel (`accounts.casemuro.stream`).
  - Same stack, on a static-assets Cloudflare Worker that deploys itself on every push to `main`.
  - Shared by every club: sign-in (with a safe redirect back), profile, connections (Discord), **Mi jugador**, notifications, privacy, account deletion, legal pages and licenses (`pnpm licenses` regenerates the list).
  - **Notifications**: what reaches you and where (the sites' bell or **push**, even with the site closed), the full history (`/notificaciones`), and installable as an app (Android, desktop; on iPhone, "Add to Home Screen").
  - **Admin panel** (`/admin`), with a sidebar: the club on top (applies to everything) and the sections in two groups:
    - **club**: requests, players and matches;
    - **Bot & notices**: what the bot announces and where, pausing the sync, the site notice and the live switches;
    - **System**: live worker, who is on the sites right now, sending a one-off notice, sync or recalculate, and tools;
    - **community**: accounts and API tokens.
  - 📖 [The panel and the Cloudflare setup](docs/WEB.md#accounts)
- **market-front** — Transfer market (`mercado.casemuro.stream`).
  - The community Discord's listings, with verified players; with your account (and Discord connected) you post and manage yours.
  - A site of its own, like the clubs', styled like accounts. Data comes from the market bot's API (separate repo).
  - 📖 [What it has and how to publish it](docs/WEB.md#mercado-de-fichajes)
- **status** — Status page (`status.casemuro.stream`).
  - A Cloudflare Worker apart from the server: every 5 min it checks the sites, sign-in, APIs and matches, and posts to Discord if something breaks.
  - Detects when a Spanish ISP blocks the sites because of football, and tells whoever uses it.
  - 📖 [How it works and how to publish it](docs/STATUS.md)
- **discordbot** — Discord bot.
  - Announces matches (with their moments), the derby TOTM and achievements.
  - What and where is set in the panel (**Bot & notices**) and applied without restarts; by default only the TOTM in the `config.js` channels.
  - Mentions come from the accounts.
  - No commands: on startup it removes any registered ones (the old `/stats`).
- **imagerenderer** — Captures site pages with puppeteer for the images the bot posts.
- **notifier** — Live updates on the sites.
  - Listens to **every club's** RabbitMQ and forwards it to browsers over **SSE**.
  - `/events` is public; `/events/admin` is for admins only.
  - `/presence`: who is watching each page.
  - `/alive`: the web is still there; stuck connections get dropped.
  - `/stream`: the current Twitch stream; notifies those who asked when one starts.
  - **Per-account notifications**: achievements, your match, your and your team's streaks, the TOTM and your account.
    - Stored (`/notifications`, the bell) and sent as **push** (through auth), as each user chose.
    - Read state syncs live across your tabs and devices.
  - 📖 [How it works](docs/RABBITMQ.md#notifier-directo-en-las-webs)

### 🔑 Player identity

A player is keyed by its **`playerId`** (EA id), never by name, so data survives gamertag changes. EA only exposes the id in `clubs/matches`, so **members are created from matches**: whoever plays, exists. `playerName` is the last seen name and each member keeps a `nameHistory`.

Related rules:
- **Minimum minutes**: a player with less than 15' is stored in the match, but it doesn't count for their stats, averages, achievements or TOTM (`MIN_SECONDS_PLAYED`).
- **Void match**: if nobody reaches 15', the match is shown ("Nulo") but counts for nothing.
  - An admin can mark or unmark it by hand, and the worker recalculates right away.
- **DNF**:
  - in league and playoff: EA flag + forced 3-0 + a player aggregate that doesn't match;
  - in friendlies, EA sets no flag: it's a DNF if the match also ended before minute 80.
  - The team that left loses and the real score is stored.
- **Penalties** (playoff and friendly only): extra goals on both clubs, extra time played and a shootout with a winner. Otherwise the extra goals are own goals.
  - The real score and per-club `penaltiesScore` are stored.
  - Matches saved with the old detection are fixed from the panel (System › Tools).

## 📊 Application Diagram

<p align="center"><img src="docs/assets/architecture.svg" alt="Architecture: EA → ingest → MongoDB ← api ← sites; the ingest notifies over RabbitMQ and the worker processes in order and publishes the events, read by the bot and the notifier; the api talks to the ingest, the worker and the bot over RPC; the notifier stores each account's notifications in MongoDB and asks auth for push and the audit log"></p>

**What happens when a match is played:**

```mermaid
sequenceDiagram
    autonumber
    participant EA as EA Pro Clubs
    participant I as ingest
    participant W as worker
    participant DB as MongoDB
    participant MQ as RabbitMQ
    participant B as Discord bot
    participant N as notifier
    participant Web as club site
    I->>EA: any new matches?
    EA-->>I: a 4-1 match
    I->>DB: store the match (unprocessed)
    I->>MQ: match.ingested
    MQ->>W: wake up
    W->>DB: process pending by date: stats and achievements
    W->>MQ: match.new + achievements + your match and streaks
    par Discord
        MQ->>B: post with image and moments
    and Browsers
        MQ->>N: event
        N-->>Web: SSE: "new match" toast
    and Your account
        MQ->>N: player.match (notifier.inbox queue)
        N->>DB: store your notifications
        N-->>Web: SSE: to your bell (and push to your phone)
    end
```

More in the wiki (Spanish): [RabbitMQ](docs/RABBITMQ.md) and [Home](docs/Home.md).

### 🚀 Getting Started

- Node.js 22+ (24 recommended), pnpm 10+, Google Chrome (for `eafcapi` / `imagerenderer`), MongoDB and RabbitMQ.

```bash
git clone <repository-url>
cd TruenoProClubServices
pnpm install
pnpm build   # builds packages and apps in dependency order (shared first)
```

### 📦 Scripts

All Node services (`api`, `worker`, `authservice`, `notifier`) share the same scripts:

```bash
pnpm --filter @trueno-proclub-services/api dev     # tsx watch
pnpm --filter @trueno-proclub-services/api start   # tsx
pnpm --filter @trueno-proclub-services/api build   # tsc → dist/
pnpm --filter @trueno-proclub-services/api serve   # node dist/…
```

Packages (`shared`, `mq`, `auth`, `eafcapi`) are built with `build`; rebuild `shared` after changing it (or run its `dev` watch).

#### ✅ Tests: `pnpm test`

`pnpm test` builds `shared` and `auth` and runs every test in the monorepo with [Vitest](https://vitest.dev) (`apps/*/test`, `packages/*/test`; `pnpm test:watch` to keep watching). Among others:

- **auth**: Twitch sync, user model and Better Auth hooks (against an in-memory Mongo), dev login, orphan-link sweep and the accounts login redirect;
- **worker**: penalties, maintenance, panel jobs and match moments;
- **mq and notifier**: RPC (replies, timeouts, disconnects) and live event delivery;
- **web**: pure logic for squad, matches, calendar, radars, stat comparisons and match history;
- **shared**: club settings.

Mongo-backed tests use `mongodb-memory-server`, which downloads a Mongo binary (~100 MB) on first run.

#### 🧪 Testing accounts locally: `pnpm dev:local`

The production services can't be used for sign-in from localhost (CORS, `.casemuro.stream` cookies, Twitch redirect URL). `pnpm dev:local` ([`scripts/dev-local.mjs`](scripts/dev-local.mjs)) starts everything on localhost with the right config, without touching any `.env`: accounts on `:4323`, web (city) on `:4321`, api (city) on `:3010`, auth on `:3001`.

- **Sign in without Twitch:** the accounts login shows buttons to sign in as a test user (new, visitor, follower, sub, admin). It's an auth dev login (`/api/dev/*`) that only exists when `DEVMODE=true`, `DEV_LOGIN=true` **and** a localhost `BETTER_AUTH_URL` are all set. For the real Twitch login, add `http://localhost:3001/api/auth/callback/twitch` to the Twitch app redirect URLs.
- **Databases:** the connection comes from `apps/api/.env`. Auth uses its own dev database (`tpcs_auth_dev`); the club database is the one in `apps/api/.env` (mostly read-only); the shared database defaults to a **dev copy** (`tpcs27_shared_dev`) so your tests don't show up in the real `/admin` (`--real-shared` to use the real one). R2 uploads are disabled and the orphan-link sweep doesn't run under `DEVMODE`.
- `--only=auth,api` starts a subset. Ctrl+C stops everything.

### 🔧 Configuration

Each app ships a commented `.env.example`: [`apps/api`](apps/api/.env.example), [`apps/ingest`](apps/ingest/.env.example), [`apps/worker`](apps/worker/.env.example), [`apps/auth`](apps/auth/.env.example), [`apps/notifier`](apps/notifier/.env.example), [`apps/discordbot`](apps/discordbot/.env.example), [`apps/web`](apps/web/.env.example), [`apps/accounts-front`](apps/accounts-front/.env.example). Key variables:

| Variable | Apps | Description |
|---|---|---|
| `MONGO_URL` / `MONGODB_URI` | api, ingest, worker / auth | MongoDB connection (for api, ingest and worker, the club's database) |
| `SHARED_DB_NAME` | api, worker | Database shared by all clubs (links, global photos, link requests). Defaults to `tpcs27_shared`. The `MONGO_URL` user also needs `readWrite` on it |
| `CLUBID` | api, ingest, worker | EA club id. **Changes every game release** (FC27 = new club) |
| `PLATFORM` | api, ingest | `common-gen5`, `common-gen4` or `nx` |
| `ALLOWED_ORIGINS` | api, auth | Comma-separated allowed origins (CORS / trustedOrigins). Must include `https://accounts.casemuro.stream`: in auth so the Twitch login can return there, and in every club api so accounts can read the player and request the link |
| `AUTH_URL` | api | Auth service URL used to validate sessions on protected routes |
| `IDENTITY_CLEANUP_HOURS` | api | How often (hours) players linked to deleted accounts are released (24) |
| `WEB_URL` | api | The club website: where share links lead and where `/club.json` is read from (`https://city.casemuro.stream`) |
| `DEVMODE` | api, auth | Open CORS and host-only cookies, development only |
| `RABBITMQ_URL` | ingest, worker, discordbot, api | RabbitMQ connection: the **club's** vhost, the same for all three (events and RPC) |
| `CLUBS` | notifier | Each club's RabbitMQ: `id=url` separated by `;` (`city=amqp://…;united=amqp://…`) |
| `ALLOWED_ORIGINS`, `AUTH_URL`, `PORT`, `MAX_CLIENTS` | notifier | Sites allowed to listen (CORS), auth to validate admins, port (3500) and max open connections (2000) |
| `AUTH_API_TOKEN` | notifier | Auth API token named `notifier`: push, per-account notification settings and the audit log |
| `MONGO_URL` | notifier | MongoDB with access to the shared database (`SHARED_DB_NAME`): notifications are stored there. Without it, no bell (push still works) |
| `MARKET_INBOX_TOKEN` | notifier | Token the market bot uses to send each user's listing notifications (`POST /inbox/market`). Without it, nothing from the market |
| `PUBLIC_NOTIFIER_URL` | web, accounts-front | Public notifier URL (e.g. `https://events.casemuro.stream`). Without it, no live updates |
| `PUBLIC_MARKET_API_URL` | market-front | Market bot API (`https://marketbot.casemuro.stream`; on a casemuro.stream subdomain so the cookie reaches it). Without it, the page says it is unavailable. |
| `PUBLIC_MARKET_URL` | web, accounts-front | Market site (defaults to `https://mercado.casemuro.stream`). |
| `PUBLIC_STATUS_URL` / `PUBLIC_STATUS_BACKUP_URL` | web, accounts-front, market-front | [Status page](docs/STATUS.md) and its second address (`workers.dev`). Optional. |
| `DISCORD_WEBHOOK` | status | Worker secret: where it posts on Discord. Without it, no alerts. |
| `INGEST_INTERVAL` | ingest | Seconds between EA polls (falls back to `WORKER_INTERVAL`; default 300) |
| `WORKER_INTERVAL` | worker | Seconds between worker rounds: anything left to process and account achievements |
| `FORCE_RECALCULATE` | worker | Recompute all stats and achievements from match history on startup (also happens on its own when an achievement's conditions change) |
| `CLUB_CACHE_MS`, `CLUB_RETRY_MS` | api | `/club` cache TTL and cooldown after an EA failure |
| `TWITCH_CLIENT_ID/SECRET`, `TWITCH_CHANNEL_ID` | auth | Twitch provider and channel to follow (`TWITCH_CHANNEL_ID` is the **numeric** channel id) |
| `DISCORD_CLIENT_ID/SECRET` | auth | Discord app used to **link** Discord to an account (optional; the bot's app works). Add the redirect `<BETTER_AUTH_URL>/api/auth/callback/discord` to the app. Without them linking is unavailable |
| `AUTH_URL`, `AUTH_API_TOKEN` | discordbot, worker | Auth service and API token (created in accounts `/admin`). Bot: resolves each player's Discord (names instead of mentions without it). Worker: account data for account achievements (only game-based ones are evaluated without it) |
| `TWITCH_SYNC_INTERVAL_MINUTES`, `TWITCH_SYNC_STALE_MINUTES`, `TWITCH_SYNC_RETRY_MINUTES` | auth | How often the follow/sub sweep runs (60), when data counts as stale (360) and the wait after a failed attempt (10) |
| `BETTER_AUTH_SECRET` | auth | Signs sessions and encrypts stored Twitch tokens. Changing it forces users to reconnect Twitch |
| `PUPPETEER_EXECUTABLE_PATH` | api, ingest, imagerenderer | Chrome path if not in the default location |

### 🔌 Endpoints

See **[docs/API.md](docs/API.md)** (REST API and auth service); events, RPC and the notifier are in **[docs/RABBITMQ.md](docs/RABBITMQ.md)**. The API also serves an index at `GET /`.

To use the accounts from another website (shared login and session inside `casemuro.stream`, API tokens from outside): **[docs/AUTH.md](docs/AUTH.md)** (Spanish).

### 🗓️ Database

MongoDB. Explicit collection names live in `packages/shared/src/models`.

| Database | Collections |
|---|---|
| Each club's (`MONGO_URL`) | `clubs`, `members`, `matches`, `member_stats_officials` / `member_stats_friendlies`, `player_average_stats`, `achievements_*`, `club_settings`, `worker_status`, `worker_tasks` |
| Shared (`SHARED_DB_NAME`, default `tpcs27_shared`) | What belongs to the person rather than the club: `players` (global identity per `playerId`: linked account and default photo), `link_requests`, account achievements, live titles (`club_titles`), the player of the month (`month_votes`, `month_awards`) and the derby TOTM (`derby_matches`, `derby_totms`, `derby_totm_settings`) |
| Auth (Better Auth) | `user`, `session`, `account`, `verification` |

A club can override a player's photo with its own (`members.imageUrl`).

### 🚦 Checks

Every PR (and every push to `dev`) runs the tests on GitHub and builds the services and the three sites (`.github/workflows/checks.yml`). To keep broken code out of `main`, its protection requires the **Todo bien** job.

### 🐳 Docker

Every push to `main` or `dev` publishes the `api`, `worker`, `auth`, `discordbot`, `imagerenderer` and `notifier` images to GHCR (`.github/workflows/publish-images.yml`): `ghcr.io/eltrueno/tpcs-<app>:main` | `:dev` | `:<sha>` (plus `:latest` on main), multi-arch (`linux/amd64` + `linux/arm64`). If the packages are private, run `docker login ghcr.io` on the server with a `read:packages` PAT.

```bash
docker build -f apps/<app>/Dockerfile -t tpcs-<app> .   # api, worker, ingest, auth, discordbot, imagerenderer, notifier
```

### 👨‍💻 Author

**el_trueno**

### 📄 License

[PolyForm Noncommercial 1.0.0](LICENSE): free to use, modify and share for noncommercial purposes, with attribution.
