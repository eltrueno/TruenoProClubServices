# Trueno Pro Club Services

Sistema de gestión para clubes de Pro Clubs (EA FC): miembros, partidos, estadísticas, logros, equipo del mes de los derbis (TOTM), cuentas vinculadas y anuncios en Discord. Multi-club: un mismo código se compila por club (`PUBLIC_CLUB`), hoy **Casemuro City** en [city.casemuro.stream](https://city.casemuro.stream).

> Esta wiki se genera desde la carpeta [`docs/`](https://github.com/eltrueno/TruenoProClubServices/tree/main/docs) del repositorio. Para cambiar algo, edita ahí y abre un PR; no edites la wiki a mano.

## Páginas

| Página | Contenido |
|---|---|
| **[API](API)** | Endpoints de la REST API y del servicio de auth, formato de respuesta y códigos de error |
| **[RabbitMQ](RABBITMQ)** | Cómo hablan los servicios: eventos, RPC (api ↔ ingest, worker y bot), trabajos del panel, ajustes del club y el notifier (directo en las webs) |
| **[Webs](WEB)** | Qué hay en cada página de la web del club y de accounts (panel admin y mercado de fichajes incluidos) y cómo se despliegan |
| **[Estado](STATUS)** | La página de estado: qué se mira, los bloqueos por el fútbol, los avisos y cómo publicarla |
| **[AUTH](AUTH)** | Guía para usar las cuentas desde otra web: login compartido y sesión dentro de `casemuro.stream`, y tokens de API para servicios de fuera |
| **[README](https://github.com/eltrueno/TruenoProClubServices#readme)** | Arquitectura, instalación, scripts, variables de entorno, estructura de carpetas y base de datos |

## Servicios

| Servicio | URL | Código |
|---|---|---|
| Web (GitHub Pages, estática) | https://city.casemuro.stream | `apps/web` |
| REST API (una por club) | https://api-city.casemuro.stream, https://api-united.casemuro.stream (y `/api` en cada web) | `apps/api` |
| Auth | https://auth.casemuro.stream | `apps/auth` |
| Ingest (pregunta a EA y guarda los partidos; replicable) | — | `apps/ingest` |
| Worker (procesa los partidos: stats, logros, TOTM) | — | `apps/worker` |
| Bot de Discord | — | `apps/discordbot` |
| Renderizado de imágenes | — | `apps/imagerenderer` |
| Notifier (directo en las webs, SSE) | p. ej. https://events.casemuro.stream | `apps/notifier` |
| Cuenta y panel admin (Cloudflare, estática) | https://accounts.casemuro.stream | `apps/accounts-front` |
| [Mercado de fichajes](WEB#mercado-de-fichajes) (Cloudflare, estática) | https://mercado.casemuro.stream | `apps/market-front` |
| Vistas previas de fichas (y su química, comparador y logros) partidos y ranking (Cloudflare Worker) | `/jugador*`, `/partido*` y `/ranking*` de cada web | `apps/share-preview` |
| [Página de estado](STATUS) (Cloudflare Worker) | https://status.casemuro.stream | `apps/status` |

Paquetes compartidos: `packages/shared` (tipos, constantes, modelos, definiciones de logros, ajustes del club), `packages/eafcapi` (cliente de EA + parseo de partidos), `packages/mq` (RabbitMQ: conexión, eventos y RPC), `packages/auth` (Better Auth), `packages/ui` (componentes de Vue e iconos comunes a las webs y a accounts), `packages/image-renderer-client`.

## Conceptos clave

- **`playerId`**: los jugadores se identifican por su id de EA, no por el nombre. Los miembros se crean a partir de los partidos (única fuente del id) y guardan su histórico de nombres.
- **Minutos mínimos**: un jugador con menos de 15' en un partido se guarda, pero ese partido no cuenta para sus stats, medias, logros ni TOTM. Si nadie llega a 15', el partido es **nulo** y no cuenta para nada.
- **DNF / penaltis**: se detectan a partir del payload de EA (`packages/eafcapi/src/core/parse.ts`); se guarda el marcador real y los goles de la tanda.
- **Logros**: de dos tipos, cada uno con CasePuntos, rareza y apartado. **De club** (`packages/shared/src/achievements.definitions.ts`): cuentan todos los partidos del jugador en el club, oficiales y amistosos juntos; el worker los evalúa con cada partido (totales, un partido, rachas y calendario). **De cuenta** (`achievements.account.ts`): comunes a todos los clubes, solo para cuentas vinculadas, y no se pierden; se guardan en la base compartida.
- **CasePuntos y niveles**: la suma de los logros de un jugador en todos los clubes y en su cuenta. Da el nivel (con su marco) y el puesto en el [ranking](https://accounts.casemuro.stream/ranking). Ver [API](API#casepuntos-y-ranking) y, para usarlo desde otro servicio, [Aspecto para otros servicios](API#aspecto-para-otros-servicios).
- **Editar perfil** ([accounts/perfil](https://accounts.casemuro.stream/perfil)): el marco, el fondo y el título de tu jugador, que se desbloquean con niveles, logros o siendo sub. Ver [WEB](WEB#editar-perfil).
- **Títulos en juego**: Pichichi, Asistente, Cerebro, Mariscal, Muro, Zamora y MVP de cada club, del mes y de la temporada, y El más buscado (más rojas), solo de la temporada. Se pueden perder; quien acaba el mes con uno se lo queda para siempre. Se ven en `/ranking` de cada web. Ver [API](API#títulos-en-juego).
- **Jugador del mes**: uno entre todos los clubes, por votación, del 1 al 5 de cada mes en [accounts/votar](https://accounts.casemuro.stream/votar). Ver [API](API#jugador-del-mes).
- **Discord**: cada usuario conecta su Discord en accounts; el bot saca de ahí (auth, con token de API) a quién mencionar. Ya no hay fichero de jugadores en el bot.
- **Sesión**: cookie de dominio `.casemuro.stream` emitida por el auth service; las rutas protegidas del api la validan contra `get-session`.

## Flujo de datos

```mermaid
flowchart LR
    ea["EA (proclubs.ea.com)"] --> ingest
    ingest --> mongo[("MongoDB")]
    ingest -- "match.ingested" --> rabbit
    rabbit --> worker
    worker --> mongo
    api --> mongo
    web["web del club<br/>(GitHub Pages)"] --> api
    accounts["accounts<br/>(panel admin)"] --> api
    api -. "valida la sesión" .-> auth
    auth --> mongo
    worker -- "eventos" --> rabbit(("RabbitMQ<br/>del club"))
    api <-. "RPC: ingest, worker, bot" .-> rabbit
    rabbit --> bot["bot de Discord"]
    rabbit --> notifier
    bot --> imagerenderer --> web
    notifier -- "SSE" --> web
    notifier -- "SSE" --> accounts
    notifier -- "notificaciones<br/>de cada cuenta" --> mongo
    notifier -- "push, preferencias y registro<br/>(token de API)" --> auth
    market["bot del mercado<br/>(otro repo)"] -. "registro de moderación<br/>(token de API)" .-> auth
```

Detalle de RabbitMQ, el RPC y el notifier en **[RabbitMQ](RABBITMQ)**.
