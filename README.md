# Trueno Pro Club Services (TPCS)

[Español <img src="https://flagcdn.com/w40/es.png" width="16" height="12" alt="ES">](#es) | [English <img src="https://flagcdn.com/w40/gb.png" width="16" height="12" alt="GB">](#en)

---

## <a id="es"></a> <img src="https://flagcdn.com/w40/es.png" width="24" height="18" alt="ES"> Español

Un sistema integral de gestión para clubes de Pro Clubs (EA FC).

### 📋 Descripción General

Trueno Pro Club Services es una plataforma completa que permite gestionar todos los aspectos de un club de Pro Clubs: miembros, partidos, estadísticas por jugador y posición, logros, equipo de la semana (HOF / HOS), cuentas de usuario vinculadas a jugadores y anuncios en Discord.

Este proyecto es una **evolución** de [Caracantosmeaos](https://github.com/Caracantosmeaos).

### 🌐 Vista Previa (Live Demo)

Puedes ver el sistema en funcionamiento en el despliegue oficial de **Casemuro City**:
👉 **[https://city.casemuro.stream](https://city.casemuro.stream)**

### 🏗️ Arquitectura del Proyecto

**Monorepo** con [pnpm workspaces](https://pnpm.io/workspaces). Todos los servicios Node son **ESM** y se ejecutan con `tsx` en desarrollo y con `node dist/` en producción.

#### `/packages`

##### **shared** — Tipos, constantes y modelos
- Fuente de verdad del dominio: interfaces (`IClubMember`, `IMatch`, `IPlayerStats`, `ITOTW`…), constantes (`PLAYER_POSITIONS`, `MATCH_TYPES`, `EVENT_KEYS`, `UserRole`…), contratos de la API (`ApiResponse`, `IPlayerProfile`), payloads de eventos y helpers puros.
- `@trueno-proclub-services/shared/models`: esquemas mongoose que comparten api y worker.
- `achievements.definitions.ts`: los logros **de club** (una línea por logro: qué mide, cuánto hace falta, puntos y apartado; la rareza sale de los puntos). Cuentan todos los partidos del jugador en el club, oficiales y amistosos juntos. El worker deja la DB igual al arrancar y, si aparece, desaparece o cambia de condiciones alguno, rehace los desbloqueados desde el historial.
- `achievements.account.ts`: los logros **de cuenta**, comunes a todos los clubes y solo para cuentas vinculadas a su jugador (cuenta, entre clubes y colección). No se pierden nunca.

##### **eafcapi** — Cliente de la API de EA
- Llamadas a `proclubs.ea.com` vía puppeteer (necesita Chrome).
- `parse.ts`: helpers puros sobre la respuesta cruda de partidos: id de jugador, eventos del partido, detección de DNF, penaltis y marcador real.

##### **auth** — Configuración de Better Auth
- Instancia compartida de Better Auth (proveedor Twitch, cookies cross-subdomain, campos extra del usuario).

##### **imagerenderer-client** — Cliente tipado del servicio de imágenes

#### `/apps`

##### **api** — REST API
- **Stack**: Express + Mongoose.
- Club, miembros, partidos, stats, logros, HOF/HOS, medias por posición, solicitudes de vinculación cuenta ↔ jugador y panel admin (foto —editor de encuadre a 400×450 con subida a Cloudflare R2—, cuenta vinculada y aprobación de solicitudes).
- Rutas protegidas validando la sesión contra el servicio de auth.
- 📖 **Endpoints: [docs/API.md](docs/API.md)**

##### **worker** — Sincronización y cálculo
- Cada `WORKER_INTERVAL` segundos trae los partidos nuevos de EA, los normaliza (`MatchDTO`), da de alta a los miembros que aparecen, acumula stats, evalúa logros y publica eventos en RabbitMQ.
- **Logros**: los de club se evalúan con cada partido (totales, hazañas de un partido —del jugador o del equipo—, rachas y calendario); después de cada sincronización deja en la base compartida el resumen de sus jugadores y evalúa los logros de cuenta, pidiendo al auth los datos de cada cuenta con un token de API (`AUTH_API_TOKEN`).
- Job semanal del equipo de la semana (HOF / HOS).
- Enriquecimiento de miembros (`proName`, `proOverall`…) desde `members/stats` de EA sin pisar datos buenos con valores vacíos.

##### **auth** — Servicio de autenticación
- **Stack**: Express + Better Auth + MongoDB.
- Login social con Twitch, sincronización de follow/sub/rol (al entrar, en segundo plano cuando los datos son viejos y con un repaso periódico), **vinculación de Discord** a la cuenta (solo vincular: se entra siempre con Twitch), endpoint público de usuarios, listado admin y **tokens de API** para servicios externos (`GET /api/v1/accounts`: de una cuenta de Twitch a su cuenta y su jugador vinculado; se crean y revocan en el panel admin).

##### **web** — Frontend
- **Stack**: Astro 7 + Vue 3 + Tailwind CSS 4 + DaisyUI 5.
- **100% estática** (`output: "static"`) y **multi-club**: el club se elige en tiempo de build con `PUBLIC_CLUB` (`city` | `united`, ver [`src/config/club.ts`](apps/web/src/config/club.ts)), que define nombre, logo, colores, redes y metadatos, y opcionalmente el estilo de la cabecera (`headerStyle`: color del club o fondo del tema) y fondos propios por tema (`surfaces`). La imagen de las vistas previas de enlaces (`/og.png`, PNG 1200×630) se genera en el build con el escudo sobre el `themeColor` del club. Se despliega en **GitHub Pages** (`.github/workflows/deploy-web.yml`), que publica **un club por repositorio**: el dominio sale de `PUBLIC_SITE_URL` y el workflow genera el `CNAME`. Los demás clubes tienen un repo propio con solo un workflow que clona este y compila con su `PUBLIC_CLUB`; cuando este despliegue sale bien, avisa a esos repos (`repository_dispatch`, variable `CLUB_PAGES_REPOS` y secret `CLUB_PAGES_DISPATCH_TOKEN`) para que publiquen el mismo commit. Las islas Vue llaman al api (`PUBLIC_API_URL`) y al auth (`PUBLIC_AUTH_URL`) desde el navegador. Para los buscadores, el build también lee el api del club ([`src/lib/buildData.ts`](apps/web/src/lib/buildData.ts)) y mete en el HTML, dentro de `<noscript>`, un resumen con datos reales (balance y últimos partidos en la portada, partidos y plantilla): solo lo ven quienes no ejecutan JS, así que para los usuarios la web no cambia; si el api no responde, el build sigue y la página sale sin resumen. Las fichas de jugador y de partido siguen en `noindex`. La URL canónica va sin `.html` (la misma que el sitemap) y "Nuestra historia" de la portada (línea de tiempo + objetivo) lleva el nombre de cada club (`story` en `club.ts`; sin ella no sale esa sección). La parte baja de la portada (`components/home/`: `ClubNumbers`, `ClubStory`, `JoinClubCta`) va sobre un fondo animado propio (`HomeBackdrop`) y se anima con el scroll (`animation-timeline`, sin JS; quieta con `prefers-reduced-motion`). Cada página lleva datos estructurados JSON-LD (`SportsTeam` y `WebSite` en la portada, `BreadcrumbList` en las internas; ver [`src/lib/structuredData.ts`](apps/web/src/lib/structuredData.ts)), título y descripción propios generados desde el club, y el sitemap no lleva `lastmod`. Todas las etiquetas para buscadores y vistas previas del `<head>` están en `SeoHead.astro` (props `breadcrumb`, `jsonLd`, `ogImage` y `ogImageAlt` del `Layout`). Plantilla, partidos y TOTW tienen su propia imagen para compartir (`/og/<página>.png`, escudo + nombre de la página y del club, generada en el build con [`src/lib/ogImage.ts`](apps/web/src/lib/ogImage.ts)). Las imágenes de la portada están en `src/assets` y salen en AVIF/WebP con `<Picture>`. La plantilla (`/plantilla`, [`components/squad/`](apps/web/src/components/squad) con la lógica en [`src/lib/squad.ts`](apps/web/src/lib/squad.ts), probada en `test/squad.test.ts`) es una cuadrícula de cartas con la foto de fondo y, detrás, en grande, el dato por el que se ordena (partidos, goles, asistencias, G+A, valoración, % de victorias, MVP, porterías a cero o rojas); los tres primeros van solos en la primera fila (en escritorio) con halo y puesto en oro, plata y bronce, y las cartas llevan un parallax sutil con Atropos. Va paginada (20 cartas por página, con el paginador genérico [`components/Paginator.vue`](apps/web/src/components/Paginator.vue), que también usan los partidos; la lógica, en [`src/lib/pagination.ts`](apps/web/src/lib/pagination.ts), probada en `test/pagination.test.ts`) y se filtra por posición (chips: una o varias, contando cualquiera en la que haya jugado, no solo la principal), por oficiales/amistosos/todos y por habituales (10 partidos o más; el resto va plegado en "Han pasado por el club"), y el estado va en la URL (`?orden=&dir=&pos=&tipo=&todos=&pagina=`; el antiguo `?id=` lleva a la ficha). Con sesión se marca tu jugador y, si no está a la vista, una burbuja lleva hasta él. En la pestaña Logros de la ficha de jugador, los logros ocultos solo se desvelan a quien también los tiene: en el perfil de otro, uno oculto que él tiene y tú no sale como «Logro oculto», conseguido pero sin decir cuál (los admins pueden verlos todos con «Ver ocultos»). Es para no destripar: el api los manda igual. La pestaña Estadísticas de la ficha (`PlayerDetailStats.vue`) tiene periodo (histórico, últimos 5 o 10) y referencia (la media de su posición, la del club o su otro periodo): un radar él contra la referencia, con la tabla de sus ocho ejes enlazada y «dónde más destaca / flojea» y sus números por bloques (partidos, ataque, con el balón, defensa y portería) con total y por partido, barra, raya de la referencia, diferencia y tooltip. Los dos radares tienen escala completa o ajustada (cada eje hasta el mayor valor que se pinta en él; `apps/web/src/lib/radarScale.ts`, probado en `test/radarScale.test.ts`). Todas las comparaciones de stats (Estadísticas, Comparador, la ficha del jugador en el partido y el cara a cara) deciden quién gana, el empate y la diferencia con los valores tal y como se escriben, y dan más decimales a las tasas pequeñas ([`src/lib/statCompare.ts`](apps/web/src/lib/statCompare.ts), probado en `test/statCompare.test.ts`). La pestaña Comparador (`PlayerDetailCompare.vue`, `?vs=<playerId>` para compartirla) lo enfrenta a otro jugador del club con el mismo filtro de oficiales / amistosos: marcador de «ventajas» (en cuántas stats gana cada uno), radar superpuesto con la tabla de sus ejes, barras enfrentadas stat a stat (por partido o totales), lo que han jugado juntos (récord, goles y nota de cada uno) y partido a partido (quién tuvo mejor nota en cada uno), una barra compacta pegada con las caras y el tanto a tanto al bajar y sus logros (por rareza, puntos y los que tiene uno y el otro no), con avisos si alguno tiene pocos partidos o juegan en posiciones distintas. La ficha de partido (`/partido`, [`components/match/detail/`](apps/web/src/components/match/detail)) sigue el esquema de la ficha de jugador: cabecera con el marcador (escudos solo en el derbi), KPIs y anterior / siguiente, y pestañas pegadas (Resumen, Equipo y Jugadores; `?tab=`) con momentos del partido (rachas, récords e hitos de jugadores como debuts, partido N o primer gol), cara a cara de equipo, historial contra ese rival, destacados, ranking de notas de los dos equipos, quién llevó el peso y, por jugador, campo y lista de los dos equipos con su forma en los últimos 5 partidos y sus números comparados con su media, con la de su posición o con el equipo ese día. Lo que sale del historial se calcula en [`src/lib/matchInsights.ts`](apps/web/src/lib/matchInsights.ts), probado en `test/matchInsights.test.ts`. En la navbar, el escudo grande de la cabecera de la portada vuela hasta el disco de la barra al bajar (animación ligada al scroll; el script de `Mainheader` mide el origen y el destino), el escudo se inclina con un brillo al pasar el ratón, la sección actual se marca con una pastilla que se desliza de un enlace a otro al cambiar de página (`view-transition-name`) y, al bajar, la barra se compacta: casi opaca, con desenfoque y esquinas de abajo redondeadas, sin cambiar de alto (hay barras pegadas debajo). En móvil y tablet (por debajo de `lg`) se esconde al bajar y vuelve al subir: el script de `Navbar.astro` pone `data-nav-hidden` en `<html>` y mide su alto en `--nav-h`, y las barras pegadas debajo (pestañas de las fichas, filtros de plantilla y partidos) usan `--nav-top` en CSS (el alto o 0) o, en JS, [`src/lib/navOffset.ts`](apps/web/src/lib/navOffset.ts). Piezas comunes de la interfaz en `components/ui/`: `OptionToggle` (el selector de opciones de toda la web, con icono o SVG, tono primario y teclado), `SectionCard` (tarjeta con título, pista y acciones), `EmptyState` (icono o ilustración, título, frase y acción para cualquier vacío o error) e `InfoDot` (la (i) diminuta junto a lo que tiene tooltip); las páginas interiores llevan la cabecera común `components/layout/PageHeader.astro` (migas, las mismas del JSON-LD, y título), y cualquier elemento enfocable con el teclado saca un anillo del color del club (`global.css`). El TOTW de siempre está desactivado en la web: `/totw` (enlace "TOTW" de la navbar) enseña un "Próximamente" del **TOTW del derbi** (el once de la semana contando solo los partidos City vs United). El componente anterior (`components/totw/TotwContainer.vue`) sigue en el código para recuperarlo. El footer enlaza a la cuenta, a la política de privacidad, al aviso legal y a los créditos de accounts. Para promocionar el proyecto sin ser invasivo: un bloque "Hecho por" al final de la portada y el footer de las dos webs llevan botones de estrella y fork del repositorio con su número (API pública de GitHub, cacheada una hora en el navegador; datos en `src/config/developer.ts`), accounts enseña una tarjeta descartable de apoyo en las dos primeras semanas de la cuenta, el menú de cuenta sin sesión explica qué ganas al entrar y la ficha de un jugador sin cuenta vinculada invita a vincularla ("¿Eres tú?"), solo a quien aún no tiene jugador.
- Las páginas "dinámicas" van por query string y se leen en cliente: `/jugador?id=<playerId>&tab=…`, `/partido?id=<matchId>&player=<playerId>`, `/totw?semana=<iso>&tipo=best|worst`, `/partidos?q=…&orden=recent|oldest|goals|biggestWin|worstLoss&tipo=liga,playoff,amistoso&derbi=1&resultado=v,e,d&prorroga=1&penaltis=1&jugadores=<id>,<id>&desde=…&hasta=…&min=…&vista=calendario&pagina=…` (siguen valiendo los de antes: `?id`, `?liga`, `?playoff`, `?amistoso`, `?player`). La página de partidos ([`components/match/MatchesContainer.vue`](apps/web/src/components/match/MatchesContainer.vue), lógica en [`lib/matchList.ts`](apps/web/src/lib/matchList.ts), probada en `test/matchList.test.ts`) va como la plantilla: barra de filtros pegada al bajar (rival o id, tipo en chips, «Derbi» para ver solo los partidos contra el otro club de la comunidad, jugadores que estuvieron todos, fechas, orden (por fecha, más goles, mayores goleadas o peores derrotas; por fecha se agrupa por meses) y, en «+», resultado, solo con prórroga, solo a penaltis y el mínimo de jugadores nuestros; en móvil, en un panel; pegada, lleva debajo el mes por el que vas y su balance), un resumen de lo filtrado (balance, goles, % de victorias y racha) y los partidos agrupados por mes (cada mes con su balance), en filas compactas (`MatchRow.vue`: casilla con la letra del resultado, rival, tipo con su icono y «Derbi», goleadores y asistentes, MVP, «Jugaste» si estuviste y avisos de nulo, penaltis, desconexión o prórroga) que llevan al detalle de cada partido. Con «Lista / Calendario» (`?vista=calendario`) se cambia a un calendario de días como el de contribuciones de GitHub ([`components/match/MatchCalendar.vue`](apps/web/src/components/match/MatchCalendar.vue), lógica en [`lib/matchCalendar.ts`](apps/web/src/lib/matchCalendar.ts), probada en `test/matchCalendar.test.ts`): semanas de lunes a domingo con los partidos filtrados, cada día del color de su balance (más victorias, igualado o más derrotas) y más intenso cuantos más partidos; al pasar el ratón, el resumen del día, y al pulsarlo (o con las flechas), sus partidos debajo.
- `/admin` redirige al panel admin de accounts (`accounts.casemuro.stream/admin?club=<id>`), común a todos los clubes.
- **La cuenta no vive aquí:** iniciar sesión y los ajustes están en **accounts** (ver abajo). En la web del club solo quedan el tema (en el menú de la cuenta) y el botón **Mi jugador**: lleva a la ficha del jugador vinculado en este club, sale desactivado si la cuenta tiene jugador pero no ha jugado en este club, y lleva a accounts para pedir la vinculación si no tiene. `/micuenta` y `/login` se mantienen solo como redirecciones a accounts.
- Config por variables `PUBLIC_*` (ver `apps/web/.env.example`).

##### **accounts-front** — Web de la cuenta (`accounts.casemuro.stream`)
- **Stack**: Astro 7 + Vue 3 + Tailwind CSS 4 + DaisyUI 5, **100% estática**, en **Cloudflare Workers** (solo archivos estáticos, conectado al repo desde el panel de Cloudflare; config en [`wrangler.jsonc`](apps/accounts-front/wrangler.jsonc)).
- Común a todos los clubes: **login** (`/login?redirect=<url>`), perfil y sincronización con Twitch, conexiones (**conectar / desconectar Discord**, para que el bot sepa a quién mencionar), **Mi jugador** (de todos los clubes a la vez, porque una cuenta = un EA ID), privacidad, borrar la cuenta, la política de privacidad (`/privacidad`), el aviso legal y descargo de responsabilidad (`/aviso-legal`) y los créditos y licencias de terceros (`/licencias`), comunes a todas las webs de la comunidad. La lista de librerías de `/licencias` sale de `src/data/licenses.json`, que genera `pnpm licenses` ([`scripts/generate-licenses.mjs`](scripts/generate-licenses.mjs)) leyendo los `package.json` del monorepo: hay que volver a ejecutarlo y commitear el JSON al añadir, quitar o actualizar dependencias.
- **Panel admin** en `/admin` (solo rol `admin`), común a todos los clubes, por pestañas (`?tab=`): **Solicitudes** de vinculación pendientes; **Jugadores** (una sola lista con los de todos los clubes, cada uno una vez y con los escudos de dónde ha jugado; su ventana tiene foto, cuenta vinculada, los datos de esa cuenta, las solicitudes que tuvo —quién la aprobó o rechazó y cuándo— y su historial de logros de club y de cuenta); **Cuentas** (todas, también sin jugador, con rol, Twitch, Discord y jugador; desde su ficha se cambia el rol: vip, mod, admin o quitar el puesto a mano); **Partidos** (los últimos de cada club para marcarlos como nulos, quitárselo o devolverlos al automático, con un filtro «Para revisar»: nulos, desconexiones, penaltis y partidos cortos); **Bot y avisos** (por club: silenciar el bot, mencionar o no a los jugadores, y cada aviso —partidos (todos, solo oficiales o solo derbis), momentos del partido, TOTW mejor y peor, logros (desde una rareza, de una vez y/o hitos)— con sus canales elegidos de los del bot en directo y «Probar» para mandar un mensaje de prueba; pausar la sincronización con EA y el TOTW automático; y un aviso que sale arriba en la web del club; se guarda todo junto y se aplica sin reiniciar); **Sistema** (estado de cada club —el worker en directo por RPC (vivo, versión y qué está haciendo, cada 10 s), última sincronización, último partido, último recálculo, RabbitMQ— con botones «Sincronizar ahora» y «Recalcular stats» que se siguen hasta que acaban (en cola, en marcha, hecho con su resumen o fallido), un desplegable de **Herramientas** (rehacer el TOTW de una semana, con el mismo número y sin volver a anunciarlo salvo que se pida, y mantenimientos: arreglos de partidos ya guardados —penaltis mal detectados, amistosos con abandono— con vista previa de qué partidos cambiarían, marcador antes y después, y aplicar) y el registro de acciones de admin de los clubes y del auth); y **Tokens de API**. Las pestañas de club solo filtran (`?club=city|united`). Foto y cuenta vinculada son globales: el vínculo se guarda con el api de un club donde está el jugador y la foto se manda a todos los suyos (`/admin/*`); las cuentas salen del auth (`/api/admin/users`).
- Las webs de los clubes mandan aquí para iniciar sesión y, al terminar, se vuelve a la página de origen. La vuelta (`redirect`) solo se acepta hacia rutas propias o webs `https://*.casemuro.stream`, para que el enlace de login no sirva para mandar a nadie a una web de fuera.
- La sesión es la de Better Auth: la cookie es de `.casemuro.stream`, así que una sesión iniciada aquí vale en todas las webs. Las solicitudes de vinculación se crean en el api del club donde aparece el jugador.
- Colores: el rojo del City (`#c80d0d`) funde con el granate del United (`#b90a34`) de izquierda a derecha en todo lo que lleva color de marca.
- Config por variables `PUBLIC_*` (ver `apps/accounts-front/.env.example`).
- **Despliegue en Cloudflare Workers**, conectado al repo desde el panel: Cloudflare compila y publica solo con cada push a `main` (no hay Action ni secrets en GitHub). Puesta en marcha, una vez:
  1. `ALLOWED_ORIGINS` del auth y de los dos api: añadir `https://accounts.casemuro.stream` (y desplegarlos).
  2. Cloudflare → *Workers & Pages → Create → Workers → Import a repository* → este repo. El Worker se tiene que llamar como el `name` de [`wrangler.jsonc`](apps/accounts-front/wrangler.jsonc) (`casemuro-accounts`).
     - **Build command:** `pnpm --filter @trueno-proclub-services/shared build && pnpm --filter @trueno-proclub-services/auth build && pnpm --filter @trueno-proclub-services/accounts-front build`
     - **Deploy command:** `npx wrangler deploy --config apps/accounts-front/wrangler.jsonc`
     - **Root directory / Path:** vacío (la raíz del repo). **Production branch:** `main`, sin builds de otras ramas.
     - **Variables del build:** `NODE_VERSION=24`, `PNPM_VERSION=10.32.1`, `PUPPETEER_SKIP_DOWNLOAD=true` (Cloudflare instala todo el monorepo; sin esto se descargaría Chrome para `eafcapi`), `PUBLIC_SITE_URL=https://accounts.casemuro.stream` y, si algún club aún no tiene api, `PUBLIC_CLUBS=city`.
     - **Build watch paths:** `apps/accounts-front/*`, `packages/shared/*` y `packages/auth/*`, para que un cambio en la web o el api no la recompile.
  3. *Settings → Domains & Routes → Add → Custom domain* → `accounts.casemuro.stream` (como `casemuro.stream` ya está en Cloudflare, el DNS y el certificado se crean solos).

##### **discordbot** — Bot de Discord
- Consume los eventos de RabbitMQ y anuncia partidos (con sus momentos: debuts, partido 100, primer gol, hat-tricks, rachas), el TOTW (mejor y peor) y los logros. Qué anuncia y en qué canales sale de los **ajustes del club**, que se cambian desde el panel (pestaña «Bot y avisos»): los pide al api por RPC al arrancar (`settings.get`) y se actualizan solos con `settings.changed` (`src/settings.js`). Mientras no llegan, solo el TOTW en los canales de `config.js` (lo de siempre); un aviso sin canales elegidos también usa los de `config.js` si los tiene.
- Contesta por RPC al api (`bot.rpc`, `src/handlers/rpc.js`): sus canales de texto, para elegirlos en el panel, y mensajes de prueba. `packages/mq` es ESM: el bot (CommonJS) lo carga con `require(esm)` (Node 22+).
- Sin comandos: al arrancar quita los que hubiera registrados en Discord (el antiguo `/stats`).
- **Menciones**: el Discord de cada jugador sale de las cuentas (`src/utils/players.js`): el api dice qué cuenta tiene cada jugador (`GET /members`) y el auth qué Discord tiene cada cuenta (`GET /api/v1/accounts`, con un token de API en `AUTH_API_TOKEN`). Se guarda 5 minutos; sin token, o si el jugador no tiene Discord conectado, sale su nombre. Ya no existe `players.database.js`.

##### **imagerenderer** — Renderizado de imágenes
- Captura páginas de la web con puppeteer para generar las imágenes que publica el bot.

### 🔑 Identidad de los jugadores

La clave de un jugador es su **`playerId`** (id de EA), no su nombre. Así los datos persisten aunque el jugador cambie de gamertag. El id solo lo da EA en `clubs/matches` (clave del objeto `players[clubId]`), por lo que **los miembros se crean a partir de los partidos**: quien juega, existe. `playerName` es siempre el último nombre visto y cada miembro guarda su `nameHistory`.

Reglas relacionadas:
- Un jugador con **menos de 15'** en un partido se guarda en el partido pero ese partido no cuenta para sus stats, medias, logros ni TOTW (`MIN_SECONDS_PLAYED` en shared).
- **Partido nulo** (`voided`): si nadie de ninguno de los dos equipos llega a 15', el partido se guarda y se ve (con la etiqueta "Nulo"), pero no cuenta para nada: stats, logros, medias, TOTW ni rachas/récords de la web. Un admin puede marcarlo o desmarcarlo a mano desde el detalle del partido (`voidedBy: "admin"`, el automático ya no lo toca); el api avisa al worker por RabbitMQ (`stats.recalculate`) y este recalcula stats, logros y medias al momento. Al arrancar, el worker marca una sola vez los partidos ya guardados y recalcula todo (marca de la migración en `worker_tasks`). Sincronización, recálculo y TOTW van en cola, de uno en uno, para no pisarse.
- **DNF**: en liga/playoff, flag de EA + marcador forzado 3-0 + agregado de jugadores discordante. En **amistosos** EA no pone el flag pero sí fuerza el 3-0: es abandono si además el partido se cortó antes del minuto 80 (`detectFriendlyDnf`). Pierde el que se va y se guarda el marcador real (el de los jugadores).
- **Penaltis**: solo en playoff / amistoso; `clubs.goals − aggregate.goals > 0` en los dos clubes, prórroga jugada, y que, quitando los goles en propia que igualan el marcador, quede una tanda con goles en los dos lados y ganador (si no, los goles de más son en propia y vale `clubs.goals`). Los guardados con la detección antigua se arreglan con `apps/worker/src/scripts/fix-fake-penalties.ts` (simula; `--apply` escribe y recalcula). Se guarda el marcador real y `penaltiesScore` por club.

## 📊 Diagrama de la aplicación

[![Diagrama de la arquitectura](https://gitdiagram.com/eltrueno/truenoproclubservices/diagram.png)](https://gitdiagram.com/eltrueno/truenoproclubservices?utm_source=readme&utm_medium=picture)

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

Todos los servicios Node (`api`, `worker`, `auth`) comparten los mismos scripts:

```bash
pnpm --filter @trueno-proclub-services/api dev     # tsx watch (recarga en caliente)
pnpm --filter @trueno-proclub-services/api start   # tsx sin watch
pnpm --filter @trueno-proclub-services/api build   # tsc → dist/
pnpm --filter @trueno-proclub-services/api serve   # node dist/…
```

Sustituye `api` por `worker` o `authservice`. Los packages (`shared`, `auth`, `eafcapi`) se compilan con `build`; si cambias algo en `shared` recuerda recompilarlo (o `pnpm --filter @trueno-proclub-services/shared dev` para watch).

Web:

```bash
pnpm --filter @trueno-proclub-services/web dev      # http://localhost:4321
pnpm --filter @trueno-proclub-services/web build    # → apps/web/dist (estático)
pnpm --filter @trueno-proclub-services/web preview
pnpm --filter @trueno-proclub-services/web check    # astro check
```

Para desarrollar contra un api local, `apps/web/.env` con `PUBLIC_API_URL=http://localhost:3999`.

#### ✅ Pruebas: `pnpm test`

`pnpm test` compila `shared` y `auth` y pasa todas las pruebas del monorepo con [Vitest](https://vitest.dev) (`apps/*/test`, `packages/*/test`; `pnpm test:watch` para dejarlas mirando). Cubren la sincronización con Twitch (follow, sub, rol, errores, tokens cifrados, renovación), el modelo de usuario y los hooks de Better Auth contra un Mongo en memoria, el login de desarrollo, la limpieza de vínculos de cuentas borradas y la URL de vuelta del login de accounts. Las que usan Mongo tiran de `mongodb-memory-server`: la primera vez descarga el binario de Mongo (~100 MB).

#### 🧪 Probar las cuentas en local: `pnpm dev:local`

Con los servicios de producción no se puede probar el login desde localhost (CORS, cookies de `.casemuro.stream` y la URL de vuelta de Twitch). `pnpm dev:local` ([`scripts/dev-local.mjs`](scripts/dev-local.mjs)) arranca todo en localhost con la configuración buena, sin tocar los `.env`:

| Servicio | URL |
|---|---|
| accounts | http://localhost:4323/login |
| web (city) | http://localhost:4321 |
| api (city) | http://localhost:3010 |
| auth | http://localhost:3001 |

- **Twitch:** usa las credenciales de `apps/auth/.env`; si ahí no está `TWITCH_CHANNEL_ID`, busca el id del canal de `mr_casemuro` (o `DEV_TWITCH_CHANNEL`).
- **Entrar sin Twitch:** en el login de accounts aparecen botones para entrar como usuario de prueba (visitante, seguidor, sub, admin). Es un login de desarrollo del auth (`/api/dev/*`) que solo existe con `DEVMODE=true`, `DEV_LOGIN=true` **y** `BETTER_AUTH_URL` en localhost a la vez; en producción no existe. Para probar el login real con Twitch, añade `http://localhost:3001/api/auth/callback/twitch` a las redirect URLs de la app de Twitch.
- **Bases de datos:** saca la conexión de `apps/api/.env` (`MONGO_URL`). El auth usa su propia base de desarrollo (`tpcs_auth_dev`). La base del club es la de `apps/api/.env` (casi solo lectura). La compartida (vínculos, solicitudes, fotos globales) es por defecto una **copia de desarrollo** (`tpcs27_shared_dev`), para que lo que pruebes no aparezca en el `/admin` de verdad; con `pnpm dev:local --real-shared` se usa la real. Las subidas de fotos a R2 van desactivadas y la limpieza de vínculos huérfanos no corre en `DEVMODE`.
- `--only=auth,api` arranca solo algunos. Ctrl+C lo para todo.

### 🔧 Configuración

Cada app tiene un `.env.example` con todas sus variables comentadas:

- [`apps/api/.env.example`](apps/api/.env.example)
- [`apps/worker/.env.example`](apps/worker/.env.example)
- [`apps/auth/.env.example`](apps/auth/.env.example)
- [`apps/web/.env.example`](apps/web/.env.example) (`PUBLIC_CLUB`, `PUBLIC_SITE_URL`, `PUBLIC_API_URL`, `PUBLIC_AUTH_URL`, `PUBLIC_ACCOUNTS_URL`; en el deploy se leen de las *repository variables*)
- [`apps/accounts-front/.env.example`](apps/accounts-front/.env.example) (`PUBLIC_SITE_URL`, `PUBLIC_AUTH_URL` y, en local, el api de cada club). En producción las variables se ponen en el Worker de Cloudflare (variables del build)

Las más importantes:

| Variable | Apps | Descripción |
|---|---|---|
| `MONGO_URL` / `MONGODB_URI` | api, worker / auth | Conexión a MongoDB (en api y worker, la base del club) |
| `SHARED_DB_NAME` | api, worker | Base común a todos los clubes (vínculos, fotos globales, solicitudes). Por defecto `tpcs27_shared`. El usuario de `MONGO_URL` necesita `readWrite` también sobre ella |
| `CLUBID` | api, worker | Id del club en EA. **Cambia con cada entrega** (FC27 = club nuevo) |
| `PLATFORM` | api, worker | `common-gen5`, `common-gen4` o `nx` |
| `ALLOWED_ORIGINS` | api, auth | Orígenes permitidos (CORS / trustedOrigins), separados por coma. Tienen que incluir `https://accounts.casemuro.stream`: en el auth para que el login de Twitch pueda volver allí, y en el api de cada club para que accounts pueda consultar el jugador y pedir la vinculación |
| `AUTH_URL` | api | URL del auth service para validar sesiones en rutas protegidas |
| `IDENTITY_CLEANUP_HOURS` | api | Cada cuántas horas se liberan los jugadores vinculados a cuentas borradas (24) |
| `DEVMODE` | api, auth | CORS abierto y cookies sin dominio, solo para desarrollo |
| `RABBITMQ_URL` | worker, discordbot, api | Conexión a RabbitMQ (en el api: avisar al worker de recalcular stats; mismo vhost que el worker del club) |
| `WORKER_INTERVAL` | worker | Segundos entre sincronizaciones con EA |
| `FORCE_RECALCULATE` | worker | Recalcula todas las stats y logros desde el histórico al arrancar (también lo hace solo si cambian las condiciones de algún logro) |
| `TOTW_CRON_SCHEDULE`, `TZ` | api, worker | Cuándo se calcula el equipo de la semana |
| `CLUB_CACHE_MS`, `CLUB_RETRY_MS` | api | TTL de la caché de `/club` y espera tras un fallo de EA |
| `CLUB_API_URL` | auth | Api de un club cualquiera (por defecto `https://api.casemuro.stream`): de ahí saca el jugador vinculado a cada cuenta para `GET /api/v1/accounts` |
| `API_TOKEN_RATE_LIMIT` | auth | Peticiones por minuto y token de API (120 por defecto) |
| `TWITCH_CLIENT_ID/SECRET`, `TWITCH_CHANNEL_ID` | auth | Proveedor Twitch y canal a seguir (`TWITCH_CHANNEL_ID` es el id **numérico** del canal) |
| `DISCORD_CLIENT_ID/SECRET` | auth | App de Discord para **vincular** Discord a la cuenta (opcional; vale la del bot). En la app hay que añadir el redirect `<BETTER_AUTH_URL>/api/auth/callback/discord`. Sin ellas no se puede vincular |
| `AUTH_URL`, `AUTH_API_TOKEN` | discordbot, worker | Auth service y token de API (se crea en `/admin` de accounts). Bot: para saber el Discord de cada jugador (sin token pone nombres en vez de menciones). Worker: datos de cada cuenta para los logros de cuenta (sin token solo evalúa los que dependen del juego) |
| `TWITCH_SYNC_INTERVAL_MINUTES`, `TWITCH_SYNC_STALE_MINUTES`, `TWITCH_SYNC_RETRY_MINUTES` | auth | Cada cuánto pasa el repaso de follow/sub (60), a partir de cuándo se consideran viejos los datos (360) y espera tras un intento fallido (10) |
| `BETTER_AUTH_SECRET` | auth | Firma las sesiones y cifra los tokens de Twitch guardados. Si cambia, los usuarios tendrán que volver a conectar Twitch |
| `PUPPETEER_EXECUTABLE_PATH` | api, worker, imagerenderer | Ruta a Chrome si no está en la ubicación por defecto |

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
├── mq/src/                       # RabbitMQ común (api + worker): conexión, eventos y RPC api → worker
├── auth/src/                     # createAuth() de Better Auth
└── image-renderer-client/

apps/
├── api/src/
│   ├── controllers/  routes/  services/  middleware/  database/
│   └── app.ts
├── worker/src/
│   ├── dtos/                     # MatchDTO, MatchPlayerDTO, MemberInfoDTO
│   ├── services/                 # sync, member, playerStats, achievement, totw, averageStats
│   ├── jobs/  events/  config/  utils/
│   └── index.ts
├── auth/src/
│   ├── routes/                   # twitch, public, admin
│   ├── services/  middleware/  models/  db/
│   └── index.ts
├── accounts-front/src/          # accounts.casemuro.stream (Cloudflare Pages)
│   ├── pages/                    # / (cuenta), /login, /privacidad, /aviso-legal, /licencias, 404
│   ├── components/account/       # Tarjetas: perfil, conexiones, mi jugador, privacidad, borrar
│   ├── lib/                      # auth.ts, api.ts (auth + api de cada club), redirect.ts (vuelta segura)
│   └── config/site.ts            # URL del auth y clubes
├── web/src/
│   ├── pages/                    # Una página por ruta (sin [params]: query string)
│   ├── components/  layouts/  composables/
│   ├── lib/                      # api.ts (cliente tipado), auth.ts, query.ts (rutas), playerImage.ts
│   ├── services/  model/         # FetchService + entidades de vista
│   └── styles/global.css         # Tailwind 4 + temas DaisyUI
├── discordbot/
└── imagerenderer/src/
```

### 🔌 Endpoints

Documentados en **[docs/API.md](docs/API.md)** (REST API, auth service y eventos de RabbitMQ). La API también expone un índice en `GET /`.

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
| `totw` / `member_totw_appearances` | Equipo de la semana y apariciones |

Cada club tiene su base (la de `MONGO_URL`). Además hay una **base compartida** entre clubes (`SHARED_DB_NAME`, por defecto `tpcs27_shared`) para lo que es de la persona y no del club:

| Colección | Contenido |
|---|---|
| `players` | Identidad global por `playerId`: cuenta vinculada (`userId`, una cuenta = un jugador en todos los clubes) y foto por defecto (`imageUrl`) |
| `link_requests` | Solicitudes de vinculación cuenta ↔ jugador |

La foto que ve la web es la del club si la tiene y, si no, la global. El api migra solo (una vez por base de club, al arrancar) el vínculo y las fotos que antes vivían en `members`; ver [docs/API.md](docs/API.md).

La base de datos de auth (Better Auth) es independiente: `user`, `session`, `account`, `verification`.

### 🐳 Docker

Cada push a `main` o `dev` publica las imágenes de `api`, `worker`, `auth`, `discordbot` e `imagerenderer` en GHCR (`.github/workflows/publish-images.yml`): `ghcr.io/eltrueno/tpcs-<app>:main` | `:dev` | `:<sha>` (y `:latest` en main), multi-arquitectura (`linux/amd64` + `linux/arm64`). Si los paquetes salen privados, en el servidor hay que hacer `docker login ghcr.io` con un PAT `read:packages`.

`api`, `worker` y `auth` incluyen `Dockerfile` (build multi-stage desde la raíz del repo):

```bash
docker build -f apps/api/Dockerfile -t tpcs-api .
docker build -f apps/worker/Dockerfile -t tpcs-worker .
docker build -f apps/auth/Dockerfile -t tpcs-auth .
```

### 🔐 Seguridad

- **CORS** con `credentials` y lista de orígenes (`ALLOWED_ORIGINS`).
- **Sesiones** en cookie de dominio `.casemuro.stream`; las rutas admin del api validan sesión y rol `admin` contra el auth service.
- **Error handling** centralizado y tipos fuertes desde `shared`.

### 📝 Tecnologías Principales

| Componente | Tecnologías |
|-----------|------------|
| **API / Worker / Auth** | Node ESM, TypeScript, tsx, Express, Mongoose / MongoDB, Better Auth, RabbitMQ |
| **EA** | puppeteer |
| **Frontend Web** | Astro 7, Vue 3, Tailwind CSS 4, DaisyUI 5, Chart.js, three.js · GitHub Pages |
| **Tooling** | pnpm workspaces, Docker, GitHub Actions (Pages + wiki) |

### 👨‍💻 Autor

**el_trueno**

### 📄 Licencia

Este proyecto está bajo la [Licencia MIT](LICENSE).

### 🤝 Contribuciones

1. Fork el repositorio
2. Crea una rama para tu feature (`git checkout -b feature/AmazingFeature`)
3. Commit tus cambios
4. Push a la rama y abre un Pull Request

---

## <a id="en"></a> <img src="https://flagcdn.com/w40/gb.png" width="24" height="18" alt="GB"> English

A comprehensive management system for Pro Clubs (EA FC).

### 📋 Overview

Trueno Pro Club Services manages every aspect of a Pro Club: members, matches, per-player and per-position stats, achievements, team of the week (HOF / HOS), user accounts linked to players and Discord announcements.

This project is an **evolution** of [Caracantosmeaos](https://github.com/Caracantosmeaos).

### 🌐 Live Demo

👉 **[https://city.casemuro.stream](https://city.casemuro.stream)** (Casemuro City deployment)

### 🏗️ Project Architecture

**Monorepo** with [pnpm workspaces](https://pnpm.io/workspaces). Every Node service is **ESM**, run with `tsx` in development and `node dist/` in production.

#### `/packages`

- **shared** — Domain source of truth: interfaces, constants (`PLAYER_POSITIONS`, `MATCH_TYPES`, `EVENT_KEYS`, `UserRole`…), API contracts, event payloads, pure helpers, achievement definitions and the mongoose models shared by api and worker (`@trueno-proclub-services/shared/models`).
- **eafcapi** — EA Pro Clubs API client (puppeteer) plus `parse.ts`: pure helpers over the raw match payload (player id, match events, DNF / penalties detection, real score).
- **mq** — Shared RabbitMQ connection for api and worker (auto-reconnect, `publish` with confirms to the `events` exchange, durable consumers) and the api → worker RPC (`RpcClient` / `RpcServer` over direct reply-to, with per-call timeout, message expiry and `mandatory` so an absent worker is detected at once; methods typed in shared `WorkerRpc`, see docs/API.md). Methods: `worker.ping` (shown live in the admin panel System tab), `worker.sync` / `worker.recalculate` (accepted at once as a job, followed with `worker.job`) `maintenance.list` / `preview` / `apply` (fixes for stored matches, applied only if the preview still holds) and `totw.weeks` / `totw.regenerate`.
- **auth** — Shared Better Auth instance (Twitch provider, cross-subdomain cookies, extra user fields).
- **imagerenderer-client** — Typed client for the image renderer service.

#### `/apps`

- **api** — Express + Mongoose REST API: club, members, matches, stats, achievements, HOF/HOS, position averages, account ↔ player link requests and an admin panel backend (player photo with a 400×450 crop editor uploading to Cloudflare R2, linked account, request approval). Protected routes validate the session against the auth service. 📖 **Endpoints: [docs/API.md](docs/API.md)**
- **worker** — Every `WORKER_INTERVAL` seconds fetches new matches from EA, normalizes them (`MatchDTO`), registers the members that appear, accumulates stats, evaluates achievements and publishes RabbitMQ events. Achievements come in two kinds, each with points, a rarity and a category: **club** ones (all of a player's matches in the club, official and friendly together: totals, single-match feats, streaks and calendar) and **account** ones (shared across clubs, only for accounts linked to a player, never lost; stored in the shared database). Weekly team-of-the-week job. Enriches members (`proName`, `proOverall`…) from EA without overwriting good data with empty values.
- **auth** — Express + Better Auth + MongoDB: Twitch login, follow/sub/role sync (on sign-in, in the background when stale and in a periodic sweep), **Discord linking** (link only: sign-in is always Twitch), public users endpoint, admin user listing and **API tokens** for external services (`GET /api/v1/accounts`: from a Twitch account to its account and linked player; created and revoked in the admin panel).
- **web** — Astro 7 + Vue 3 + Tailwind CSS 4 + DaisyUI 5 frontend. Fully static, deployed to GitHub Pages (`.github/workflows/deploy-web.yml`, custom domain via a generated `CNAME`). Multi-club: one club per repository; other clubs live in satellite repos that only hold a workflow cloning this one, and a successful deploy here triggers them (`repository_dispatch`, `CLUB_PAGES_REPOS` variable and `CLUB_PAGES_DISPATCH_TOKEN` secret) so every club publishes the same commit. Dynamic pages take query params read client-side (`/jugador?id=<playerId>`, `/partido?id=<matchId>`, `/totw?semana=…&tipo=…`, `/partidos?q=&tipo=&jugadores=&desde=&hasta=&min=&pagina=`). `/admin` redirects to the admin panel in accounts (`accounts.casemuro.stream/admin?club=<id>`). Signing in and account settings live in **accounts** (below); the club site only keeps the theme (in the account menu) and the **Mi jugador** button, which opens the linked player's page in this club, is disabled when the account has a player who never played for this club, and links to accounts to request the link otherwise. `/micuenta` and `/login` are kept as redirects to accounts. Configured through `PUBLIC_*` env vars (`apps/web/.env.example`). The link preview image (`/og.png`, 1200×630 PNG) is generated at build time from the club crest over its `themeColor`. For search engines, the build also reads the club API (`apps/web/src/lib/buildData.ts`) and puts a summary with real data in the HTML inside `<noscript>` (record and latest matches on the home page, matches and squad): only clients without JS see it, so nothing changes for users; if the API is down the build still succeeds and the page just ships without it. Player and match pages stay `noindex`. Canonical URLs have no `.html` (same as the sitemap), the home page "Nuestra historia" (timeline + goal) carries each club's name (`story` in `club.ts`; without it that section is hidden) and, with the rest of the lower home page (`components/home/`: `ClubNumbers`, `ClubStory`, `JoinClubCta`), sits on its own animated backdrop (`HomeBackdrop`) with scroll-driven animations (`animation-timeline`, no JS; static with `prefers-reduced-motion`), every page has JSON-LD structured data (`SportsTeam` and `WebSite` on the home page, `BreadcrumbList` elsewhere; `jsonLd` and `breadcrumb` props of the `Layout`) plus its own title and description built from the club config, the sitemap has no `lastmod`, all search/link-preview `<head>` tags live in `SeoHead.astro` (`breadcrumb`, `jsonLd`, `ogImage` and `ogImageAlt` props of the `Layout`), the squad, matches and TOTW pages get their own share image (`/og/<page>.png`: crest + page and club name, generated at build time by `apps/web/src/lib/ogImage.ts`), home page images live in `src/assets` and ship as AVIF/WebP through `<Picture>`, the squad page (`/plantilla`, `components/squad/` with the logic in `apps/web/src/lib/squad.ts`, tested in `test/squad.test.ts`) is a grid of photo cards showing the sort stat big behind the player (games, goals, assists, G+A, rating, win %, MVP, clean sheets or red cards), the top three alone on the first row on desktop with a gold/silver/bronze halo and rank, a subtle Atropos parallax, 20 cards per page (shared `components/Paginator.vue`, also used by the matches page, with its logic in `apps/web/src/lib/pagination.ts`, tested in `test/pagination.test.ts`), position chips (one or several, any position played, not just the main one), official/friendly/all and regulars (10+ games; the rest folded under "Han pasado por el club"), state kept in the URL (`?orden=&dir=&pos=&tipo=&todos=&pagina=`; the old `?id=` redirects to the player page), and, when signed in, your own player highlighted with a bubble to scroll to it when off screen, in the player page Achievements tab hidden achievements are only revealed to viewers who also have them (someone else's hidden achievement you lack shows as an unlocked "Logro oculto" without saying which; admins can reveal them all), as an anti-spoiler measure since the API still sends them, the player page Stats tab (`PlayerDetailStats.vue`) has a period (all time, last 5 or 10) and a reference (their position's average, the club's or their other period): a radar of the player against the reference, with a linked table of its eight axes and "best at / weakest at" and their numbers in blocks (games, attack, on the ball, defence and goalkeeping) with total and per game, bar, reference mark, difference and tooltip, both radars have a full or fitted scale (each axis up to the biggest value drawn on it; `apps/web/src/lib/radarScale.ts`, tested in `test/radarScale.test.ts`), every stat comparison (Stats, Compare, the player in a match and the team head to head) decides the winner, ties and differences from the values as displayed and gives small rates extra decimals (`apps/web/src/lib/statCompare.ts`, tested in `test/statCompare.test.ts`), the Compare tab (`PlayerDetailCompare.vue`, `?vs=<playerId>` to share it) puts them against another club player with the same official / friendly filter: an "edges" score (how many stats each one wins), overlaid radar with its axes table, mirrored bars stat by stat (per game or totals), what they have played together (record, goals and each one's rating) and match by match (who had the better rating in each), a compact sticky bar with both faces and the score when scrolling and their achievements (by rarity, points and the ones only one of them has), with warnings when either has few games or they play different positions, the match page (`components/match/detail/`) follows the player page layout: a header with the score (crests only in the derby), KPIs and previous / next, then sticky tabs (Summary, Team and Players; `?tab=`) with match moments (streaks, records and player milestones), team head to head, history against that opponent, highlights, both teams' ratings ranking, who carried the load and, per player, pitch and list for both teams with their last-5 form and their numbers compared with their own average, their position's average or the team that day (history-based logic in `apps/web/src/lib/matchInsights.ts`, tested in `test/matchInsights.test.ts`), the navbar: on the home page the big header crest flies into the navbar disc as you scroll (scroll-driven animation; the `Mainheader` script measures start and end), the crest tilts with a shine on hover, the current section is marked by a pill that slides between links across page changes (`view-transition-name`), and once you scroll the bar turns compact (almost opaque, blurred, rounded bottom corners, same height because other bars stick under it; on mobile and tablet, below `lg`, it hides when scrolling down and comes back when scrolling up: the `Navbar.astro` script sets `data-nav-hidden` on `<html>` and measures its height into `--nav-h`, and the bars stuck under it (player/match tabs, squad and matches filters) use `--nav-top` in CSS (the height or 0) or `apps/web/src/lib/navOffset.ts` in JS), shared UI pieces live in `components/ui/` (`OptionToggle`, the site-wide option selector with icon/SVG, primary tone and keyboard support; `SectionCard`, a card with title, hint and actions; `EmptyState`, icon or illustration, title, text and action for any empty or error state; `InfoDot`, the tiny (i) next to things with a tooltip), inner pages use the shared `components/layout/PageHeader.astro` (breadcrumbs, the same as the JSON-LD, and title), and every keyboard-focusable element gets a club-coloured focus ring (`global.css`), the matches page (`components/match/MatchesContainer.vue`, logic in `apps/web/src/lib/matchList.ts`, tested in `test/matchList.test.ts`) works like the squad page: a sticky filter bar (opponent or id, type chips, "Derbi" to show only matches against the other community club, players who all played, dates, sorting (by date, most goals, biggest wins or worst defeats; by date it is grouped by month) and, under "+", result, extra time only, penalties only and a minimum of our players; a panel on mobile; when stuck, the month you are on and its record hang below it), a summary of the filtered set (record, goals, win % and current streak) and matches grouped by month (each month with its record) in compact rows (`MatchRow.vue`: a tile with the result letter, opponent, type with its icon and "Derbi", scorers and assisters, MVP, "Jugaste" when you played and void / penalties / disconnection / extra time badges) linking to each match page, plus a "Lista / Calendario" switch (`?vista=calendario`) to a GitHub-style day grid (`components/match/MatchCalendar.vue`, logic in `apps/web/src/lib/matchCalendar.ts`, tested in `test/matchCalendar.test.ts`): Monday-to-Sunday weeks of the filtered matches, each day coloured by its record (more wins, even or more losses) and stronger with more matches, a hover summary, and clicking a day (or using the arrow keys) lists its matches below, the classic team of the week is switched off on the site: `/totw` ("TOTW" in the navbar) shows a "coming soon" page for the **derby TOTW** (the team of the week counting only City vs United matches), while the previous component (`components/totw/TotwContainer.vue`) stays in the code to bring back, and the footer links to the account, the privacy policy, the legal notice and the credits in accounts. Low-key promotion: a "Hecho por" block at the end of the home page and both sites' footers show GitHub star/fork buttons with live counts (public GitHub API cached for an hour in the browser; data in `src/config/developer.ts`), accounts shows a dismissible support card during the first two weeks of an account, the signed-out account menu explains what an account gives you, and the page of a player with no linked account invites to link it ("¿Eres tú?"), only to visitors without a player yet.
- **accounts-front** — `accounts.casemuro.stream`, shared by every club: sign-in (`/login?redirect=<url>`), profile and Twitch sync, connections (**connect / disconnect Discord**, so the bot knows who to mention), **Mi jugador** across all clubs (one account = one EA ID), privacy, account deletion, the privacy policy (`/privacidad`), the legal notice / disclaimer (`/aviso-legal`) and the third-party credits and licenses (`/licencias`, built from `src/data/licenses.json`, which `pnpm licenses` regenerates from every `package.json` in the monorepo: rerun it and commit the JSON when dependencies change), all shared by every site of the community, plus the **admin panel** at `/admin` (`admin` role only), shared by every club, with tabs (`?tab=`): **Requests** (pending link requests); **Players** (one list with the players of every club, each once, with the crests of the clubs they played for; their window has photo, linked account, that account's details, their link requests —who approved or rejected them and when— and their club and account achievement history); **Accounts** (all of them, also without a player, with role, Twitch, Discord and player; the role can be changed from there: vip, mod, admin or removing the manual one); **Matches** (each club's latest matches, to void, unvoid or return them to the automatic rule, with a "to review" filter: voided, disconnections, penalties and short matches); **Bot & notices** (per club: mute the bot, mention players or not, and each announcement —matches (all, official only or derbies only), match moments, best and worst TOTW, achievements (from a rarity up, one-off and/or milestones)— with its channels picked from the live bot's list and a "Probar" test message; pause the EA sync and the automatic TOTW; and a notice shown at the top of the club site; saved together and applied without restarts); **System** (each club's status —the worker live over RPC (alive, version and what it is doing, every 10 s), last EA sync, last match, last recalculation, RabbitMQ— with "Sync now" and "Recalculate stats" buttons followed until they finish (queued, running, done with a summary, or failed), a collapsed **Tools** section (redo a week's TOTW, keeping its number and without announcing it again unless asked, and maintenance: fixes for already stored matches —wrongly detected penalties, abandoned friendlies— with a preview of which matches would change, score before and after, then apply) and the admin action log from the clubs and auth); and **API tokens**. Club tabs only filter (`?club=city|united`). Photo and linked account are global: the link is saved through the api of a club the player is in and the photo is sent to all of them (`/admin/*`); accounts come from auth (`/api/admin/users`). Astro 7 + Vue 3 + Tailwind CSS 4 + DaisyUI 5, fully static, deployed as a static-assets **Cloudflare Worker** connected to the repo (Cloudflare builds and deploys every push to `main`; no GitHub Action or secrets; config in `apps/accounts-front/wrangler.jsonc`). Club sites send users here to sign in and get them back afterwards; `redirect` is only honoured for its own paths and `https://*.casemuro.stream` sites (no open redirect). The session cookie is on `.casemuro.stream`, so one sign-in works everywhere. Brand colours blend the City red (`#c80d0d`) into the United maroon (`#b90a34`) left to right. Worker settings: name `casemuro-accounts` (must match `wrangler.jsonc`), root = repo root, production branch `main`, build command `pnpm --filter @trueno-proclub-services/shared build && pnpm --filter @trueno-proclub-services/auth build && pnpm --filter @trueno-proclub-services/accounts-front build`, deploy command `npx wrangler deploy --config apps/accounts-front/wrangler.jsonc`, build variables `NODE_VERSION=24`, `PNPM_VERSION=10.32.1`, `PUPPETEER_SKIP_DOWNLOAD=true`, `PUBLIC_SITE_URL=https://accounts.casemuro.stream` (plus `PUBLIC_CLUBS=city` if a club has no API yet), build watch paths `apps/accounts-front/*`, `packages/shared/*`, `packages/auth/*`, custom domain `accounts.casemuro.stream`. Add that origin to `ALLOWED_ORIGINS` in auth and every club API.
- **discordbot** — Consumes RabbitMQ events and announces matches (with their moments: debuts, 100th game, first goal, hat-tricks, streaks), the TOTW (best and worst) and achievements. What it announces and where comes from the **club settings** edited in the admin panel ("Bot y avisos" tab): fetched from the api over RPC on startup (`settings.get`) and updated live by `settings.changed`; until they arrive, only the TOTW in the `config.js` channels (as before). It answers the api over RPC (`bot.rpc`: its text channels and test messages) and has no commands (on startup it removes any registered ones, such as the old `/stats`). Mentions come from the accounts: the api tells which account each player has and the auth service which Discord each account has (`GET /api/v1/accounts` with an API token in `AUTH_API_TOKEN`); `players.database.js` is gone.
- **imagerenderer** — Captures web pages with puppeteer to render the images the bot posts.

### 🔑 Player identity

A player is keyed by its **`playerId`** (EA id), never by name, so data survives gamertag changes. EA only exposes the id in `clubs/matches` (key of the `players[clubId]` object), so **members are created from matches**: whoever plays, exists. `playerName` is always the last seen name and each member keeps a `nameHistory`.

Related rules:
- A player with **less than 15'** in a match is stored in the match, but that match does not count for their stats, averages, achievements or TOTW (`MIN_SECONDS_PLAYED` in shared).
- **Void match** (`voided`): if nobody on either team reaches 15', the match is stored and shown (labelled "Nulo") but counts for nothing: stats, achievements, averages, TOTW or the site's streaks/records. An admin can mark or unmark it by hand from the match page (`voidedBy: "admin"`, never overridden by the automatic rule); the api notifies the worker over RabbitMQ (`stats.recalculate`), which recalculates stats, achievements and averages right away. On startup the worker marks already stored matches once and recalculates everything (migration marker in `worker_tasks`). Sync, recalculation and TOTW run in a queue, one at a time, so they never overlap.
- **DNF**: in league/playoff, EA flag + forced 3-0 + player aggregate mismatch. In **friendlies** EA sets no flag but still forces the 3-0: it is a DNF when, on top of that, the match ended before minute 80 (`detectFriendlyDnf`). The team that left loses and the real score (players' goals) is stored.
- **Penalties**: playoff / friendly only; `clubs.goals − aggregate.goals > 0` for both clubs, extra time played, and, after removing the own goals that level the score, a shootout with goals on both sides and a winner (otherwise the extra goals are own goals and `clubs.goals` stands). Matches saved with the old detection are fixed with `apps/worker/src/scripts/fix-fake-penalties.ts` (dry run; `--apply` writes and recalculates). Real score and per-club `penaltiesScore` are stored.

## 📊 Application Diagram

[![Application Diagram](https://gitdiagram.com/eltrueno/truenoproclubservices/diagram.png)](https://gitdiagram.com/eltrueno/truenoproclubservices?utm_source=readme&utm_medium=picture)

### 🚀 Getting Started

- Node.js 22+ (24 recommended), pnpm 10+, Google Chrome (for `eafcapi` / `imagerenderer`), MongoDB and RabbitMQ.

```bash
git clone <repository-url>
cd TruenoProClubServices
pnpm install
pnpm build   # builds packages and apps in dependency order (shared first)
```

### 📦 Scripts

All Node services (`api`, `worker`, `authservice`) share the same scripts:

```bash
pnpm --filter @trueno-proclub-services/api dev     # tsx watch
pnpm --filter @trueno-proclub-services/api start   # tsx
pnpm --filter @trueno-proclub-services/api build   # tsc → dist/
pnpm --filter @trueno-proclub-services/api serve   # node dist/…
```

Packages (`shared`, `auth`, `eafcapi`) are built with `build`; rebuild `shared` after changing it (or run its `dev` watch).

#### ✅ Tests: `pnpm test`

`pnpm test` builds `shared` and `auth` and runs every test in the monorepo with [Vitest](https://vitest.dev) (`apps/*/test`, `packages/*/test`; `pnpm test:watch` to keep watching): Twitch sync (follow, sub, role, errors, encrypted tokens, refresh), the user model and Better Auth hooks against an in-memory Mongo, the dev login, the orphan-link sweep and the accounts login redirect check. Mongo-backed tests use `mongodb-memory-server`, which downloads a Mongo binary (~100 MB) on first run.

#### 🧪 Testing accounts locally: `pnpm dev:local`

The production services can't be used for sign-in from localhost (CORS, `.casemuro.stream` cookies, Twitch redirect URL). `pnpm dev:local` ([`scripts/dev-local.mjs`](scripts/dev-local.mjs)) starts everything on localhost with the right config, without touching any `.env`: accounts on `:4323`, web (city) on `:4321`, api (city) on `:3010`, auth on `:3001`.

- **Sign in without Twitch:** the accounts login shows buttons to sign in as a test user (visitor, follower, sub, admin). It's an auth dev login (`/api/dev/*`) that only exists when `DEVMODE=true`, `DEV_LOGIN=true` **and** a localhost `BETTER_AUTH_URL` are all set. For the real Twitch login, add `http://localhost:3001/api/auth/callback/twitch` to the Twitch app redirect URLs.
- **Databases:** the connection comes from `apps/api/.env`. Auth uses its own dev database (`tpcs_auth_dev`); the club database is the one in `apps/api/.env` (mostly read-only); the shared database defaults to a **dev copy** (`tpcs27_shared_dev`) so your tests don't show up in the real `/admin` (`--real-shared` to use the real one). R2 uploads are disabled and the orphan-link sweep doesn't run under `DEVMODE`.
- `--only=auth,api` starts a subset. Ctrl+C stops everything.

### 🔧 Configuration

Each app ships a commented `.env.example`: [`apps/api`](apps/api/.env.example), [`apps/worker`](apps/worker/.env.example), [`apps/auth`](apps/auth/.env.example). Key variables:

| Variable | Apps | Description |
|---|---|---|
| `MONGO_URL` / `MONGODB_URI` | api, worker / auth | MongoDB connection (for api and worker, the club's database) |
| `SHARED_DB_NAME` | api, worker | Database shared by all clubs (links, global photos, link requests). Defaults to `tpcs27_shared`. The `MONGO_URL` user also needs `readWrite` on it |
| `CLUBID` | api, worker | EA club id. **Changes every game release** (FC27 = new club) |
| `PLATFORM` | api, worker | `common-gen5`, `common-gen4` or `nx` |
| `ALLOWED_ORIGINS` | api, auth | Comma-separated allowed origins (CORS / trustedOrigins). Must include `https://accounts.casemuro.stream`: in auth so the Twitch login can return there, and in every club api so accounts can read the player and request the link |
| `AUTH_URL` | api | Auth service URL used to validate sessions on protected routes |
| `IDENTITY_CLEANUP_HOURS` | api | How often (hours) players linked to deleted accounts are released (24) |
| `DEVMODE` | api, auth | Open CORS and host-only cookies, development only |
| `RABBITMQ_URL` | worker, discordbot, api | RabbitMQ connection (in the api: ask the worker to recalculate stats; same vhost as the club's worker) |
| `WORKER_INTERVAL` | worker | Seconds between EA syncs |
| `FORCE_RECALCULATE` | worker | Recompute all stats and achievements from match history on startup (also happens on its own when an achievement's conditions change) |
| `TOTW_CRON_SCHEDULE`, `TZ` | api, worker | When the team of the week is computed |
| `CLUB_CACHE_MS`, `CLUB_RETRY_MS` | api | `/club` cache TTL and cooldown after an EA failure |
| `TWITCH_CLIENT_ID/SECRET`, `TWITCH_CHANNEL_ID` | auth | Twitch provider and channel to follow (`TWITCH_CHANNEL_ID` is the **numeric** channel id) |
| `DISCORD_CLIENT_ID/SECRET` | auth | Discord app used to **link** Discord to an account (optional; the bot's app works). Add the redirect `<BETTER_AUTH_URL>/api/auth/callback/discord` to the app. Without them linking is unavailable |
| `AUTH_URL`, `AUTH_API_TOKEN` | discordbot, worker | Auth service and API token (created in accounts `/admin`). Bot: resolves each player's Discord (names instead of mentions without it). Worker: account data for account achievements (only game-based ones are evaluated without it) |
| `TWITCH_SYNC_INTERVAL_MINUTES`, `TWITCH_SYNC_STALE_MINUTES`, `TWITCH_SYNC_RETRY_MINUTES` | auth | How often the follow/sub sweep runs (60), when data counts as stale (360) and the wait after a failed attempt (10) |
| `BETTER_AUTH_SECRET` | auth | Signs sessions and encrypts stored Twitch tokens. Changing it forces users to reconnect Twitch |
| `PUPPETEER_EXECUTABLE_PATH` | api, worker, imagerenderer | Chrome path if not in the default location |

### 🔌 Endpoints

See **[docs/API.md](docs/API.md)** (REST API, auth service and RabbitMQ events). The API also serves an index at `GET /`.

To use the accounts from another website (shared login and session inside `casemuro.stream`, API tokens from outside): **[docs/AUTH.md](docs/AUTH.md)** (Spanish).

### 🗓️ Database

MongoDB. Explicit collection names live in `packages/shared/src/models`: `clubs`, `members`, `matches`, `member_stats_officials`, `member_stats_friendlies`, `player_average_stats`, `achievements_definitions`, `achievements_unlocked`, `totw`, `member_totw_appearances`. Each club has its own database; a **shared database** (`SHARED_DB_NAME`, default `tpcs27_shared`) holds what belongs to the person rather than the club: `players` (global identity per `playerId`: linked account and default photo) and `link_requests`. A club can override a player's photo with its own (`members.imageUrl`). The api migrates the legacy link and photos out of `members` once per club database on startup. The auth database (Better Auth) is separate.

### 🐳 Docker

Every push to `main` or `dev` publishes the `api`, `worker`, `auth`, `discordbot` and `imagerenderer` images to GHCR (`.github/workflows/publish-images.yml`): `ghcr.io/eltrueno/tpcs-<app>:main` | `:dev` | `:<sha>` (plus `:latest` on main), multi-arch (`linux/amd64` + `linux/arm64`). If the packages are private, run `docker login ghcr.io` on the server with a `read:packages` PAT.

```bash
docker build -f apps/api/Dockerfile -t tpcs-api .
docker build -f apps/worker/Dockerfile -t tpcs-worker .
docker build -f apps/auth/Dockerfile -t tpcs-auth .
```

### 👨‍💻 Author

**el_trueno**

### 📄 License

[MIT License](LICENSE).
