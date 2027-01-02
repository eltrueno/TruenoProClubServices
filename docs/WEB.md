# Las webs: la del club, accounts y el mercado

Qué hay en cada página y dónde está el código. La web del club es [`apps/web`](https://github.com/eltrueno/TruenoProClubServices/tree/main/apps/web) y la de la cuenta y el panel admin, [`apps/accounts-front`](https://github.com/eltrueno/TruenoProClubServices/tree/main/apps/accounts-front). El mercado de fichajes tiene la suya, [`apps/market-front`](https://github.com/eltrueno/TruenoProClubServices/tree/main/apps/market-front), con el aspecto de accounts. Todas son Astro 7 + Vue 3 + Tailwind CSS 4 + DaisyUI 5, 100 % estáticas.

Lo que usan las dos está **una sola vez** en [`packages/ui`](https://github.com/eltrueno/TruenoProClubServices/tree/main/packages/ui): niveles, logros, iconos de redes, la foto por defecto de un jugador y el color de cada notificación.

- Se importa por archivo: `@trueno-proclub-services/ui/levels/LevelAvatar.vue`, `…/ui/lib/playerImage`.
- No se compila aparte: lo hace cada web. Tailwind ve sus clases por el `@source` de cada `global.css`.
- Dentro no vale `@/`, que en cada web apunta a un sitio distinto.

**En el pie de todas las webs** está la lista «También en la comunidad», con todas las demás: los clubes, el mercado, la cuenta y el estado. Si se añade una web, hay que ponerla en tres sitios: `Footer.astro` de `apps/web`, `Footer.astro` de `apps/accounts-front` (sirve también al mercado) y `src/page.js` de `apps/status`.

- [Web del club](#web-del-club)
  - [Cómo se construye y despliega](#cómo-se-construye-y-despliega)
  - [Buscadores y vistas previas](#buscadores-y-vistas-previas)
  - [Rutas](#rutas)
  - [Portada](#portada)
  - [Plantilla](#plantilla)
  - [Partidos](#partidos)
  - [Ficha de jugador](#ficha-de-jugador)
  - [Ficha de partido](#ficha-de-partido)
  - [Ranking de títulos](#ranking-de-títulos)
  - [TOTM del derbi](#totm-del-derbi)
  - [Navbar, piezas comunes y directo](#navbar-piezas-comunes-y-directo)
- [Accounts](#accounts)
  - [La cuenta](#la-cuenta)
  - [Votar al jugador del mes](#votar-al-jugador-del-mes)
  - [Panel admin](#panel-admin)
  - [Despliegue en Cloudflare](#despliegue-en-cloudflare)
- [Mercado de fichajes](#mercado-de-fichajes)
  - [Cómo está hecho](#cómo-está-hecho)
  - [Buscadores y enlaces compartidos](#buscadores-y-enlaces-compartidos)
  - [Publicarlo](#publicarlo)

---

## Web del club

### Cómo se construye y despliega

- **Un club por build**: `PUBLIC_CLUB` (`city` | `united`) elige el club de [`src/config/club.ts`](https://github.com/eltrueno/TruenoProClubServices/blob/main/apps/web/src/config/club.ts): nombre, logo, colores, redes, textos y, opcionalmente, el estilo de la cabecera (`headerStyle`) y fondos propios por tema (`surfaces`).
- **GitHub Pages**, un club por repositorio (`.github/workflows/deploy-web.yml`). El dominio sale de `PUBLIC_SITE_URL` y el workflow genera el `CNAME`.
- **Los demás clubes** tienen un repo propio con solo un workflow que clona este y compila con su `PUBLIC_CLUB`. Cuando este despliegue sale bien, los avisa (`repository_dispatch`, variable `CLUB_PAGES_REPOS`, secret `CLUB_PAGES_DISPATCH_TOKEN`) para que publiquen el mismo commit.
- **En el navegador**, las islas Vue llaman al api (`PUBLIC_API_URL`), al auth (`PUBLIC_AUTH_URL`) y al notifier (`PUBLIC_NOTIFIER_URL`, opcional). Todas las variables, en `apps/web/.env.example`.
- **La cuenta no vive aquí**: iniciar sesión y los ajustes están en accounts. En la web del club quedan el tema (en el menú de la cuenta) y el botón **Mi jugador**: lleva a la ficha del jugador vinculado, sale desactivado si ese jugador no ha jugado en este club y, si no hay jugador, lleva a accounts a pedir la vinculación. `/micuenta`, `/login` y `/admin` solo redirigen a accounts.

### Buscadores y vistas previas

- **Resumen sin JS**: el build lee el api del club ([`src/lib/buildData.ts`](https://github.com/eltrueno/TruenoProClubServices/blob/main/apps/web/src/lib/buildData.ts)) y mete en el HTML, dentro de `<noscript>`, un resumen con datos reales (balance y últimos partidos en la portada, partidos y plantilla). Solo lo ve quien no ejecuta JS.
- **Si el api no responde al compilar**, la web sale sin esos datos: el build nunca falla por esto. En GitHub Actions antes lo reintenta algo más de un minuto, porque suele estar reiniciándose por un despliegue. Si aun así sale sin ellos, *Re-run all jobs*.
- **Texto propio de cada club** al final de Plantilla (quién juega) y de Partidos (el balance y los goleadores): sin él, las dos webs eran casi iguales para un buscador.
- **Título y entradilla** de Plantilla, Partidos y Ranking (`PageHeader.astro`): el nombre del club va dentro del `h1` y debajo hay una frase (`intro`) que dice qué hay en la página. Ayuda a que Google las guarde y las enseñe como enlaces debajo de la portada; decidirlo es cosa suya.
- **JSON-LD** en cada página: `SportsTeam` y `WebSite` en la portada, `BreadcrumbList` en las interiores ([`src/lib/structuredData.ts`](https://github.com/eltrueno/TruenoProClubServices/blob/main/apps/web/src/lib/structuredData.ts)).
- **`<head>`**: todo en `SeoHead.astro` (props `breadcrumb`, `jsonLd`, `ogImage` y `ogImageAlt` del `Layout`), con título y descripción propios por página.
- **Imágenes para compartir**, generadas en el build ([`src/lib/ogImage.ts`](https://github.com/eltrueno/TruenoProClubServices/blob/main/apps/web/src/lib/ogImage.ts)), al estilo de la web: banda oscura con luces del color del club, el escudo con halo a la izquierda y el texto a la derecha, con el dominio abajo.
  - `/og.png`: el nombre del club en grande. Un escudo de un solo color (`logoMono`, United) sale en blanco, que en su color se perdía.
  - `/og/<página>.png` para plantilla, partidos, ranking y TOTM: el nombre de la página y qué hay en ella (`OG_PAGES` en `pages/og/[page].png.ts`).
  - Las fichas, los partidos (`?id=`), el ranking y el TOTM tienen las suyas, generadas en el api (ver «Compartir» en [API](API)):
    - **con la URL normal**: el Worker de Cloudflare [`apps/share-preview`](https://github.com/eltrueno/TruenoProClubServices/tree/main/apps/share-preview) va en `/jugador*`, `/partido*`, `/ranking*` y `/totm*`. A los bots de las vistas previas (WhatsApp, Discord, Twitter…) les da la página de compartir del api; a las personas (y a Google), la web tal cual. Si el api falla, la web normal. Se publica con `npx wrangler deploy --config apps/share-preview/wrangler.jsonc`; el api de cada web está en `API_BY_HOST`.
    - **la Química** (`&tab=chemistry`) tiene la suya: la de la pareja de `con` o, sin él, la de su mejor socio;
    - **el botón Compartir** (en la ficha, junto al nombre; en el partido, a la altura del resultado; en móvil solo el icono) comparte esa URL normal, limpia (sin pestaña ni filtros). En el móvil abre el menú de compartir; si no, copia el enlace. Los enlaces `/share/…` del api siguen valiendo, también sin el Worker.
    - **pestañas con imagen propia**: Química (`&tab=chemistry&con=…`), Comparador (`&tab=compare&vs=…`) y cada logro (`&logro=…`), con su propio Compartir.
  - `/club.json`: nombre, color y escudos del club (y de los demás), para el api.
- **Iconos**: además del escudo pequeño, `/favicon.png` (96 px, el que enseña Google) y `/apple-touch-icon.png` (180 px, opaco, para iOS), generados en el build. `/jugador` y `/partido` van con `noindex, follow`.
- URL canónica sin `.html` (la del sitemap), sitemap sin `lastmod` (portada, Plantilla, Partidos, Ranking y TOTM). Las fichas de jugador y de partido van en `noindex` **a propósito**: los jugadores no tienen que salir en Google.

### Rutas

Las páginas «dinámicas» van por query string y se leen en el cliente:

| Ruta | Parámetros |
|---|---|
| `/jugador` | `id=<playerId>`, `tab=…`, `vs=<playerId>` (comparador) |
| `/partido` | `id=<matchId>`, `player=<playerId>`, `tab=…` |
| `/plantilla` | `orden`, `dir`, `pos`, `tipo`, `todos`, `pagina` (el antiguo `id=` lleva a la ficha) |
| `/partidos` | `q`, `orden` (`recent`, `oldest`, `goals`, `biggestWin`, `worstLoss`), `tipo` (`liga,playoff,amistoso`), `derbi=1`, `resultado` (`v,e,d`), `prorroga=1`, `penaltis=1`, `jugadores=<id>,<id>`, `desde`, `hasta`, `min`, `vista=calendario`, `pagina` (siguen valiendo `id`, `liga`, `playoff`, `amistoso`, `player`) |
| `/ranking` | `ver=temporada` o `ver=2026-11` (sin nada, el mes de ahora), `titulo` (`pichichi`, `asistente`, `cerebro`, `mariscal`, `muro`, `zamora`, `mvp` y `mas-buscado`, siempre de la temporada; con `jugador-del-mes`, `ver` es el mes que ganó) |
| `/totm` | `mes=2027-01` (sin nada, el último publicado o, si no hay, el que está en juego). `/totw`, el de antes, lleva aquí |

### Portada

- El escudo grande de la cabecera vuela hasta el disco de la navbar al bajar (animación ligada al scroll; el script de `Mainheader` mide el origen y el destino).
- **En directo** (`LiveNow`, encima del marcador y solo si hay directo en Twitch):
  - título, categoría, espectadores, cuánto lleva y la miniatura. Al pulsarla se carga el reproductor de Twitch ahí mismo (antes no: pesa mucho);
  - **el club en este directo** (`lib/streamSession.ts`, con tests): partidos acabados desde que empezó, balance, goles y quién ha jugado. Los nulos salen, pero no cuentan;
  - de dónde sale: `useStream` (evento `stream` del notifier, [RABBITMQ.md](RABBITMQ#el-directo-de-twitch)). Sin notifier, no sale nunca.
- **Hero** (`HomeHero`): escudo enorme detrás que se inclina con el ratón, nombre con brillo y **marcador de estadio** del último partido (`HeroScoreboard`: goleadores de los dos lados, MVP y forma).
- **Cinta LED** (`ClubTicker`) a todo el ancho: últimos resultados, racha, goleador, MVP y récords. Se para al pasar el ratón.
- **Secciones numeradas** (`SectionTitle num="01"`) en este orden:
  1. El club en cifras (`ClubPulse`): la única sección de números, cada dato una sola vez. Jugador del momento, balance oficial y mejor división (EA), racha, cómo juega y quién marca los goles.
  2. Los mejores en cada cosa: cartas como las de la plantilla, con el premio de título encima (`ClubAwards` + `AwardCard`), y enlace al ranking del mes.
  3. Los que más CasePuntos tienen: podio con el aro del nivel de cada uno (`PointsPodium`) y enlace al ranking de accounts.
  4. Récords del club: banda del color del club (`TeamRecords`). Cada récord enlaza a su partido, a la ficha del jugador o a `/partidos` filtrado.
  5. Nuestra historia.
- **Animaciones de las cifras**: cada casilla se dibuja una vez al verse (`useDrawn`): el donut, el escudo que sube la escalera de divisiones, las barras y los goles sobre el campo.
- **Fotos que vuelan a la ficha**: desde el jugador del momento y las cartas; el marcador del hero vuela al partido. El nombre de la transición se pone al pulsar (`flyPhotoOnClick`), porque un jugador puede salir varias veces.
- **«Nuestra historia»** (línea de tiempo + objetivo) lleva el nombre de cada club (`story` en `club.ts`; sin ella no sale). Desde `md` se queda fija mientras se baja y los pasos se encienden uno a uno. El objetivo va en grande sobre la foto del estadio, con el viaje de nuestro escudo hasta allí (un avión que cruza al bajar; desde `sm`).
- Todo va sobre el fondo animado de la web (`PageBackdrop` en `Layout`: luces y campo; en la portada, más vivo). Las tarjetas `.spot` iluminan el borde bajo el ratón.
- Las animaciones van ligadas al scroll (`animation-timeline`, sin JS) y se quedan quietas con `prefers-reduced-motion`.
- Imágenes en `src/assets`, servidas en AVIF/WebP con `<Picture>`.
- **«¿Juegas en el club?»** (`JoinClubCta`): banda oscura con el color del club, las tres ventajas en tarjetas de cristal, el botón en morado de Twitch y (desde `md`) una ficha de muestra con un «logro desbloqueado».
- Al final, **«Hecho por»** (`MadeByCard`): el desarrollador (foto con aro del color del club, redes, estrella y fork) y una ventanita de terminal con el clon del repositorio, sus piezas y con qué está hecho.

### Plantilla

`/plantilla`, en [`components/squad/`](https://github.com/eltrueno/TruenoProClubServices/tree/main/apps/web/src/components/squad), con la lógica en `src/lib/squad.ts` (tests en `test/squad.test.ts`).

- **Cartas** con la foto de fondo y, detrás y en grande, el dato por el que se ordena: partidos, goles, asistencias, G+A, valoración, % de victorias, MVP, porterías a cero, rojas o CasePuntos. Parallax sutil con Atropos.
- **Marco, fondo y título** de cada jugador en su carta (ver «Niveles y marcos»).
- **Los tres primeros** van solos en la primera fila (en escritorio), con halo y puesto en oro, plata y bronce.
- **Filtros**: posición (una o varias, contando cualquiera en la que haya jugado), oficiales / amistosos / todos, y habituales (10 partidos o más; el resto va plegado en «Han pasado por el club»). Todo queda en la URL.
- **20 por página**, con el paginador común (`components/Paginator.vue`, lógica en `src/lib/pagination.ts`, también lo usan los partidos).
- **Con sesión** se marca tu jugador y, si no está a la vista, una burbuja lleva hasta él.

### Partidos

`/partidos`, en [`components/match/MatchesContainer.vue`](https://github.com/eltrueno/TruenoProClubServices/blob/main/apps/web/src/components/match/MatchesContainer.vue), con la lógica en `src/lib/matchList.ts` (tests en `test/matchList.test.ts`).

- **Barra de filtros** pegada al bajar:
  - rival o id del partido, tipo (chips) y «Derbi» (solo contra el otro club de la comunidad);
  - jugadores que estuvieron todos, fechas y orden (por fecha, más goles, mayores goleadas o peores derrotas);
  - en «+»: resultado, solo con prórroga, solo a penaltis y el mínimo de jugadores nuestros;
  - en móvil, todo eso va en un panel;
  - pegada, lleva debajo el mes por el que vas y su balance.
- **Resumen de lo filtrado**, en bento (casillas `.spot`):
  - balance V / E / D con su barra y el % de cada parte;
  - goles (por partido y diferencia) y racha (teñida de verde o rojo).
- **Lista**: agrupada por mes (cada uno con su balance) cuando se ordena por fecha. Cada fila (`MatchRow.vue`) lleva:
  - la letra del resultado, el marcador (vuela a la cabecera del partido al pulsar), el rival, el tipo con su icono y «Derbi»;
  - goleadores, asistentes y MVP con su nombre (en móvil, debajo del rival), y si es del otro equipo se dice;
  - «Jugaste» si estuviste, y avisos de nulo, penaltis, desconexión o prórroga.
- **Calendario** (`?vista=calendario`, [`MatchCalendar.vue`](https://github.com/eltrueno/TruenoProClubServices/blob/main/apps/web/src/components/match/MatchCalendar.vue), lógica en `src/lib/matchCalendar.ts`):
  - una rejilla de días como la de contribuciones de GitHub, con semanas de lunes a domingo;
  - cada día va del color de su balance (más victorias, igualado o más derrotas), más intenso cuantos más partidos;
  - al pasar el ratón, el resumen del día; al pulsarlo (o con las flechas), sus partidos debajo.

### Ficha de jugador

`/jugador`, en [`components/player/detail/`](https://github.com/eltrueno/TruenoProClubServices/tree/main/apps/web/src/components/player/detail).

- **Cabecera** como la presentación de un jugador en la tele, oscura en los dos temas:
  - a la izquierda, su título, el nombre con el escudo del nivel y las posiciones; él en el centro; su media en grande a la derecha; abajo, los seis números (en móvil, de tres en tres);
  - en móvil, la foto arriba a la derecha con la media al lado, y el nombre debajo de la cara;
  - detrás, su fondo (o el color del club) y alrededor, su marco. Un degradado quieto funde la foto y deja leer el texto;
  - los estilos (`.player-banner`, `.banner-*`) están en `global.css` porque el esqueleto los usa iguales: la foto que vuela desde la plantilla aterriza en su sitio.
- **Debajo de la cabecera**, qué partidos cuentan: de qué tipo y, si ha jugado de varias cosas, de qué posición. Vale para la cabecera y las pestañas.
- **Pestañas** pegadas al bajar (control segmentado `SegmentedTabs`, con una pastilla que se desliza).
- **Estadísticas** (`PlayerDetailStats.vue`):
  - periodo (histórico, últimos 5 o 10) y referencia (la media del club, la de su posición o su otro periodo). Por defecto, el club (un portero, los porteros); al elegir una posición en el selector de la ficha, la media de esa posición. Lo explica el «?» del título (`ui/HelpTip.vue`: al pasar el ratón o al tocarlo);
  - un radar él contra la referencia, con la tabla de sus ocho ejes enlazada y «dónde más destaca / flojea»;
  - sus números por bloques (partidos, ataque, con el balón, defensa y portería) con total y por partido, barra, raya de la referencia, diferencia y tooltip (también al tocar el nombre con la (i)).
- **Forma**: su evolución partido a partido.
- **Química** (`?tab=chemistry`, `PlayerChemistry.vue` + `ChemistryDuo.vue`, lógica y tests en `packages/shared`: `src/chemistry.ts`):
  - arriba, «Su mejor socio» y «Con quien más le cuesta»: las caras de los dos con un corazón (o un corazón roto), un anillo con el % de victorias juntos y la diferencia en % frente a cuando ese compañero no juega, con tres frases (juntos, sin él y su nota);
  - «Su química con…»: un selector para verla con cualquier compañero con el que haya coincidido (con menos de 5 partidos juntos avisa de que es poco fiable);
  - «Con cada compañero»: barras que salen del centro (verde: encaja; roja: le cuesta); al pulsar una se ve arriba;
  - cómo se calcula, en el «?» del título (`HelpTip`);
  - el ranking solo cuenta compañeros con 5+ partidos juntos y la diferencia pesa menos cuantos menos partidos haya;
  - respeta el filtro de oficiales / amistosos; cada tarjeta lleva al Comparador con ese compañero;
  - **compartir**: cada pareja tiene su botón y su enlace (`&con=<playerId>`, con `&tipo=` si hay filtro), con una imagen propia de los dos. Al abrirlo baja directo a esa pareja;
  - en desarrollo, `?quimicamin=2` baja el mínimo para probar con pocos partidos.
- **Logros**: cuántos tiene y sus CasePuntos, su nivel con lo que falta para el siguiente y su puesto en el ranking, los tres que están **a punto de caer** (con lo que falta), los tres **más difíciles** que tiene y, debajo, la lista entera.
  - **Lista**: por tipo (a la izquierda; en móvil, una fila que se desliza), por rareza, y todos / conseguidos / los que le faltan.
  - **Orden**: más recientes, tipo, rareza, lo que menos falta o los que tiene menos gente. Cada tarjeta dice cuánta gente lo tiene y, según el orden, la fecha o la rareza.
  - **Ventana de cada logro**: medalla del color de su rareza (el aro es el progreso), puntos, fecha, cuánta gente lo tiene, ir al partido y compartir el enlace.
  - **Ocultos**: solo se desvelan a quien también los tiene (para no destripar: el api los manda igual); de los conseguidos se ve solo la rareza y la fecha. Los admins tienen «Ver ocultos» (marcado «Solo admin»), que los desvela todos. Los que faltan van juntos en una tarjeta.
  - **Enlace a uno concreto**: `&logro=<achievementId>` abre su ventana, con su tarjeta detrás. Es a donde llevan las notificaciones de logros. Al cerrarla o cambiar de pestaña se quita de la URL.
  - Lo que falta («Le faltan 7 victorias») sale de `achievementView.ts` (shared). `AchievementTile.vue` y `AchievementDetail.vue` están en `packages/ui`: los usan esta web y la de cuentas.
- **Comparador** (`PlayerDetailCompare.vue`, `?vs=<playerId>` y botón Compartir), con otro jugador del club y el mismo filtro de oficiales / amistosos:
  - marcador de «ventajas» (en cuántas stats gana cada uno, con los empates);
  - radar superpuesto con la tabla de sus ejes, y barras enfrentadas stat a stat (por partido o totales);
  - lo que han jugado juntos (récord, goles y nota de cada uno) y partido a partido (quién tuvo mejor nota);
  - sus logros (por rareza, CasePuntos y los que tiene uno y el otro no);
  - una barra compacta pegada con las caras y el tanto a tanto al bajar;
  - avisos si alguno tiene pocos partidos o juegan en posiciones distintas.
- **Radares**: escala completa o ajustada (cada eje hasta el mayor valor que se pinta en él; `src/lib/radarScale.ts`). Por defecto, ajustada.
- **Comparaciones de stats** (Estadísticas, Comparador, la ficha del jugador en el partido y el cara a cara): quién gana, el empate y la diferencia salen de los valores tal y como se escriben, y las tasas pequeñas llevan más decimales (`statCompare`, en shared). Las filas y el marcador del Comparador salen de `playerCompare` (shared), los mismos que en su imagen para compartir. Así nunca gana uno con los dos mostrando «0,15», ni sale un «−0,0» en rojo.
- Un jugador sin cuenta vinculada invita a vincularla («¿Eres tú?»), solo a quien aún no tiene jugador.

### Ficha de partido

`/partido`, en [`components/match/detail/`](https://github.com/eltrueno/TruenoProClubServices/tree/main/apps/web/src/components/match/detail). Lo que sale del historial se calcula en `src/lib/matchInsights.ts` (tests en `test/matchInsights.test.ts`).

- **Cabecera**: marcador sencillo (`ScoreDigits` en `plain`: números grandes, sin casillas) con el chip del resultado; escudos solo en el derbi (City–United), en el resto los nombres a los lados. Goleadores de cada lado, KPIs y anterior / siguiente.
- **Prórroga**: solo la etiqueta bajo el marcador, sin aviso aparte.
- **Pestañas**: control segmentado (`SegmentedTabs`); pegadas, enseñan el marcador en pequeño.
- **Resumen**: momentos del partido (rachas, récords e hitos como debuts, partido N o primer gol), cara a cara de equipo, historial contra ese rival y destacados.
- **Equipo**: ranking de notas de los dos equipos y quién llevó el peso.
- **Jugadores**: campo y lista de los dos equipos; por jugador, su forma en los últimos 5 partidos y sus números comparados con su media, la de su posición o el equipo ese día.

### Ranking de títulos

`/ranking`, en `components/ranking/`: quién lleva cada título del club ([reglas](API#títulos-en-juego)). No es el de CasePuntos, que está en accounts y es de todos los clubes.

- **Filtros**: cuándo (este mes, la temporada o un mes anterior) y qué título, con su icono (`lib/raceIcons.ts`). Los meses anteriores salen en una lista con el Pichichi de cada uno (`MonthPicker`). La barra se queda pegada al bajar, como la de plantilla; al elegir otra cosa se vuelve al principio.
- **Este mes, temporada o un mes anterior**: los siete títulos, y en la temporada también El más buscado (`TitleRaceCard`), con el podio (`PodiumSteps`, el mismo que el de CasePuntos) y los demás debajo. Tu fila sale siempre, y a quien no llega al mínimo se le dice cuántos partidos le faltan.
- **Uno solo** (`&titulo=pichichi`): el podio y la tabla entera. Se llega pulsando su nombre, desde el palmarés, la ficha y los avisos.
- **Compartir**, el ranking entero o un título: el enlace lleva siempre el mes, para que no cambie al acabar. La imagen es el podio ([API](API)).
- **Palmarés**: quién ganó cada mes ya acabado, del último al primero.
- **Jugador del mes** (`MonthAwardSection`, [reglas](API#jugador-del-mes)): el vigente, con sus votos y sus números, y cuándo se vota el siguiente. Los de antes salen en el palmarés de su mes. Se comparte como un título más.
- **Sin jugador del mes todavía** (`MonthAwardTeaser`): su marco con una silueta, cuánto falta para votar y cómo se gana.
- **Cómo se gana un título** (`TitlesHelp`), al final: las reglas con ejemplos dibujados. «El más buscado» lleva además un «?» en su tarjeta y, en los meses, una corona en su botón (solo es de la temporada).
- **En la ficha**, pestaña Logros: los títulos que lleva ese jugador, los meses que ha ganado en el club y los de jugador del mes.
- **Datos**: `GET /player-of-the-month` (`useMonthAward`) y `GET /titles` (`useTitles`); un mes anterior entero, con `GET /titles/:period` al elegirlo.

### TOTM del derbi

El once del mes contando solo los partidos City vs United ([reglas](API#totm-del-derbi)). Es el mismo en las webs de los dos clubes.

- **Campo** (`TotmPitch`): cada jugador con su nota, sus goles y asistencias y el escudo del club con el que más jugó (los dos clubes son rojos: por color no se distinguen). El campo es el mismo que el de la ficha de partido (`PitchField`).
- **Al tocar a alguien**, sus números en los derbis del mes al lado (`TotmPlayer`). Se abre con la estrella.
- **Marcador del mes** (`TotmScoreboard`), con todos los derbis desplegables.
- **La cara B** (`TotmJokes`): los tres premios que nadie quiere. Dan título, que se pone desde Editar perfil; en la ficha no sale si no lo lleva puesto.
- **Cómo se entra** (`TotmHelp`), con lo que hace falta este mes y lo que se gana.
- **Mes en juego**: «Así va enero» (`TotmTease`), un adelanto para no destripar el final: cuánto falta, el marcador y quien va primero en defensa, medio y ataque. El resto sale tapado. Qué puestos se ven lo decide `TOTM.reveal` en shared.
- **En la portada** (`TotmTeaser`), el último publicado; **en la ficha**, pestaña Logros, los títulos de los meses en los que ha salido.
- **Datos**: `GET /totm` (`useTotm`) y, al elegir otro mes, `GET /totm/:period` (`useTotmOf`).

### Navbar, piezas comunes y directo

- **Navbar**:
  - el escudo se inclina con un brillo al pasar el ratón;
  - la sección actual se marca con una pastilla que se desliza entre enlaces al cambiar de página;
  - al bajar se compacta (casi opaca, con desenfoque) sin cambiar de alto;
  - Plantilla lleva un menú con la plantilla y el ranking: con ratón se abre al pasar por encima; en el móvil, al tocar;
  - el menú de la cuenta enseña tu nivel, tus CasePuntos y lo que falta para el siguiente.
- **Navbar en móvil y tablet** (por debajo de `lg`): se esconde al bajar y vuelve al subir.
  - Inicio (es el escudo) no cabe: sale desde `md`.
  - Cada enlace lleva su nombre pequeño bajo el icono (por debajo de 360 px no cabe y solo lo dicen los lectores de pantalla).
  - `Navbar.astro` pone `data-nav-hidden` en `<html>` y mide su alto en `--nav-h`.
  - Las barras pegadas debajo (pestañas, filtros) usan `--nav-top` en CSS, o [`src/lib/navOffset.ts`](https://github.com/eltrueno/TruenoProClubServices/blob/main/apps/web/src/lib/navOffset.ts) en JS.
- **Piezas comunes** (`components/ui/`):
  - `ScoreDigits`: el marcador en casillas de videomarcador (brillo según el resultado) o sencillo (`plain`);
  - `ClubCrest`: escudo de un club de la comunidad o disco con las iniciales del rival;
  - `SegmentedTabs`: pestañas de las fichas, siempre con su nombre (`short`, uno corto para móvil);
  - `OptionToggle`: el selector de opciones de toda la web, con icono o SVG y teclado. La opción elegida va siempre en el color del club;
  - `SectionCard`: tarjeta con título, pista, icono y acciones;
  - `EmptyState`: icono o ilustración, título, frase y acción para cualquier vacío o error;
  - `InfoDot`: la (i) diminuta junto a lo que tiene tooltip.
- **Niveles y marcos** (`packages/ui/src/levels/`, los mismos en accounts):
  - el nivel sale de los CasePuntos (`useRanking`, `GET /ranking`); si no llegan, no se pinta nada;
  - los dibujos son SVG en `packages/shared/src/levelArt.ts` (marcos, aro y escudo) y `backgroundArt.ts` (fondos; por temas en `backgroundThemes.ts`, los de robos y rojas en `backgroundOutlaws.ts`, países en `backgroundColors.ts` y equipos en `backgroundTeams.ts`). En las cartas con datos abajo se usa la forma `cardTop` (en la cabecera del jugador, `panelTop` y `bannerTop`), que cabe entera por encima del texto. Cada nivel suma piezas al anterior;
  - cuatro marcos no son de nivel, se ganan con un logro. El fondo y el marco `year2026` son de quien jugó en 2026 (`year2026_achievement`, métrica `matchYear`): para otro año, un logro con su `exact` y sus dibujos. Los fondos de equipos llevan sus colores, su ciudad y algún guiño: ni escudos ni nombres oficiales;
  - las banderas se dibujan en la parte que se ve de cada forma (`seen` en `backgroundColors.ts`): lo de abajo queda bajo el nombre y los datos;
  - los iconos propios de algunos logros están en `achievementIconsOwn.ts`;
  - `LevelAvatar`: foto redonda con aro y fondo. `LevelTile`: foto pequeña cuadrada. Sin fondo elegido, el degradado del color del club (`.face-bg` en `global.css`; con `--face`, el de otro equipo), también en `PlayerPhoto`. `LevelEdge`: marco de una caja de cualquier proporción. `PlayerTitle`: el título;
  - en las webs, `PlayerFace` pinta la foto de un jugador por su id, ya con su aspecto. Quien no es del club sigue con sus iniciales;
  - donde el jugador va sobre un fondo (ficha, cartas, jugador del momento, Editar perfil), un degradado casi negro lo funde con él. Del color del club no: ensucia los fondos verdes y amarillos;
  - van como `<img>` quieta: ni nodos de más ni capas propias en móvil;
  - `LevelBadge` (escudo) sale en la ficha, el comparador, la química y el jugador de un partido; también en la imagen para compartir la ficha.
- **Fondo de toda la web**: `components/layout/PageBackdrop.astro`, lo pone `Layout`. Luces del color del club, el campo (baja con el scroll; en táctil, fijo en el centro de la pantalla) y un punteado; en la portada más vivo, en el resto quieto y tenue.
- **Clases comunes** (`global.css`): `.spot` (borde que se ilumina bajo el ratón), `.glass-card` (cristal sobre el fondo), `.glass-on-color` (cristal oscuro sobre bandas de color), `.full-bleed`, `.load-in` y las `.reveal*`.
- **Cambio de página**: el contenido sale hacia arriba y entra desde abajo con un desenfoque corto, igual en toda la web (al volver atrás, al revés). La navbar tiene nombre propio y no se anima: no parpadea.
- **Vuelos entre páginas** ([`src/lib/vtHandoff.ts`](https://github.com/eltrueno/TruenoProClubServices/blob/main/apps/web/src/lib/vtHandoff.ts)):
  - la foto del jugador a su ficha (plantilla y portada) y el marcador al partido (lista, hero de la portada); en el derbi, también el escudo del rival;
  - aterrizan en el esqueleto, que mide igual que la página final; el nombre de la transición se pone al pulsar.
- **Legibilidad** (también en accounts):
  - el texto secundario, como mínimo `text-base-content/65` (más tenue, solo adornos);
  - `text-primary` se aclara solo en el tema oscuro: el rojo de los botones no se lee como letra;
  - nada por debajo de 11 px (`text-[0.6875rem]`);
  - zonas de toque de 24 px como mínimo.
- **Cabecera de las páginas interiores**: `components/layout/PageHeader.astro`, con migas (las mismas del JSON-LD) y título.
- **Accesibilidad**: con el teclado, lo primero es «Saltar al contenido»; cualquier elemento enfocable con el teclado saca un anillo del color del club (`global.css`), y las animaciones respetan `prefers-reduced-motion`.
- **Franja de la votación** (`VoteStrip.astro`, en `packages/ui`): del 1 al 5 de cada mes (hora de Madrid), fija arriba del todo en todas las páginas de los clubes y de accounts. Entera lleva a votar.
  - Decide el navegador por la fecha, antes de pintar (`VOTE_BOOT` pone `data-voting` en `<html>`): no pide nada al api ni mueve la página.
  - Su alto es `--vote-h` y ya va dentro de `--nav-h` y `--nav-top`. En accounts, lo que se pega arriba usa `top: var(--vote-h, 0px)`.
  - No sale en `/votar`, al iniciar sesión, en la bienvenida ni en el mercado.
- **Aviso de la web** (`SiteNotice.astro`): el que se pone desde el panel (pestaña «Bot y avisos»), en una barra fija abajo que se ve siempre que haya aviso (no se cierra). Deja su alto en `--notice-h` para no tapar el final de la página ni los avisos en directo.
- **Barra de estado** (también en `SiteNotice.astro`; en accounts, `StatusBar.astro`): si algo no funciona o el operador del visitante nos bloquea por el fútbol, con enlace a la [página de estado](STATUS). Se pide con el navegador ya tranquilo y se puede cerrar.
- **«No conseguimos conectar»** (`/sw.js`): la página que sale en vez del error del navegador cuando la web no abre. [Cómo va](STATUS#dónde-se-ve).
- **Directo** (con notifier; ver [RabbitMQ: notifier](RABBITMQ#notifier-directo-en-las-webs)):
  - con un partido nuevo, la página en la que se está se pone al día sola (portada, partidos, plantilla, la ficha de quien ha jugado); con un TOTM nuevo, la página del TOTM;
  - avisos abajo a la derecha (`LiveToasts.vue`): partido nuevo, TOTM nuevo, tus logros, los [primeros pasos](#primeros-pasos) y que empieza un directo en Twitch;
  - **«En directo»** bajo el escudo del menú, en todas las páginas, mientras hay directo; lleva a Twitch;
  - **la campana** (`NavbarAccount.vue` + `useNotifications`): a la izquierda de la pastilla de la cuenta, separada por una raya y con su propio menú. **Sin sesión también sale**: al abrirla cuenta lo que te avisaría con cuenta y lleva a entrar con Twitch, para animar a crearla. Con sesión:
    - es la **lista de tus notificaciones de este club** (`BellItem.vue`), guardadas en el notifier: tus logros, tus partidos, tus rachas (crecen o se cortan: «Fin de 7 victorias seguidas»), las del equipo, el TOTM y tu cuenta; además, lo de **tus anuncios del mercado** (de la comunidad: sale en la campana de todos los clubes y lleva al chat o la tarjeta en Discord). Qué llega lo eliges en tu cuenta (accounts › Notificaciones);
    - **la web no calcula nada**: pide la lista al notifier (`GET /notifications?club=`) al entrar y en cada conexión del directo, y lo nuevo llega en directo (`notification`);
    - **las sin leer, con un punto**; se marcan con la ✓ al pasar por encima, con «Marcar todo como leído» o al pulsarla (te lleva a su sitio). Abrir la campana no marca nada;
    - **debajo, «Leídas»**: las últimas 10 que has leído o descartado (en gris). Al marcar una, pasa ahí;
    - **«Ver todas»** lleva al historial entero, de todos los clubes (accounts › [`/notificaciones`](#historial-de-notificaciones));
    - qué dice cada una y a dónde lleva sale de `notificationView` (shared), lo mismo que en el historial;
    - **lo leído se sincroniza al momento** en tus otras pestañas y dispositivos (`notification.read`);
    - **si otra cosa la pisa antes de leerla, se va sola**: la racha de 7 pasa a 8, la cortada sustituye a la que estaba en marcha, tu último partido al anterior; se enseñan las 20 sin leer más recientes;
    - un número con las sin leer y un balanceo mientras haya;
    - animaciones (en `NavbarAccount.vue`, quietas con movimiento reducido): la campana se balancea al pasar el ratón y, con novedades, cada pocos segundos; el número entra con un salto y un halo; al abrir, las filas suben en cascada; al pasar por una, su icono se mueve (la llama de las victorias parpadea, los legendarios brillan) y el punto de «sin leer» late;
  - **«· N viendo ahora»** (`ui/LiveViewers.vue`) en la línea de datos de la ficha de partido, la de jugador y el TOTM, solo si hay alguien más.
- **Footer**: enlaces a la cuenta, la política de privacidad, el aviso legal y los créditos de accounts, y los botones de estrella y fork del repositorio (API pública de GitHub, cacheada una hora; datos en `src/config/developer.ts`).

---

### Accesibilidad: reducir movimiento

Con «reducir movimiento» activado en el sistema o el navegador (`prefers-reduced-motion: reduce`):
- cada componente quita sus animaciones, y al final de `global.css` hay una red de seguridad para toda la web: las animaciones acaban al instante en su estado final, nada se repite, sin transiciones ni scroll suave, y el cambio de página sin animación;
- lo que va por JS también lo mira: contadores (`AnimatedNumber`), gráficas de Chart.js (`useSiteFontInCharts` y el Comparador), Atropos y los scrolls a un elemento.

### Márgenes en móvil

En móvil (menos de 640 px), una sola caja entre el borde y el texto, que empieza a menos de 30 px:

- **La página** deja 8 px a los lados (12 en la portada y en la web de la cuenta).
- **Los bloques que envuelven tarjetas** (pestañas de partido y jugador, listas de partidos y plantilla) añaden 8 px como mucho.
- **Las tarjetas**, entre 12 y 16 px por dentro (`px-3 py-4 sm:p-6` en `SectionCard`, `p-4 sm:p-6` en la cuenta). Los 24 px son solo de `sm` para arriba.
- **Sin caja dentro de otra caja**: lo que en PC es un panel con fondo (la ficha del jugador en el partido, «Quién llevó el peso»), en móvil va suelto y separado por una raya. Se quedan con caja las cosas que se pulsan y las tarjetas de color.

### Efectos y rendimiento

**Tres niveles**, en `<html data-fx>` antes de pintar ([`shared/effects.ts`](https://github.com/eltrueno/TruenoProClubServices/blob/main/packages/shared/src/effects.ts)):

| Nivel | Qué hay | En automático |
|---|---|---|
| `full` | Todo: 3D, bordes que giran, animaciones con el scroll, cristal | PC |
| `balanced` | Animaciones pequeñas y de una en una; el campo, fijo en la pantalla | Táctiles y PC con 4 GB o menos, o 2 núcleos |
| `lite` | Casi nada, como «reducir movimiento» | Móviles con 2 GB o menos |

- **Se elige** (ligeros / automáticos / completos) en el menú de la cuenta, bajo el tema, y en el pie de accounts. Es del navegador, no de la cuenta: cookie `efectos` de `.casemuro.stream`, común a todas las webs.
- **En CSS**: `:root:not([data-fx="full"])` o `[data-fx="full"]`, no `@media (hover: none)`. **En JS**: `reducedMotion()`, `fullEffects()` de `lib/fx.ts`.

Reglas:

- **Pocas capas**: es lo que agota la memoria gráfica de un móvil (tarjetas sin pintar, tirones), y no se ve midiendo la CPU. En DevTools, panel *Layers*.
  - Lo que se mueve pone en capa aparte **todo lo que tiene encima**: fuera de `full` no se mueve nada que esté detrás.
  - Si algo pequeño se mueve sin fin, su contenedor va con `overflow: hidden`: así no sube de capa lo que viene después (destellos de `.halo`, corazón de Química).
  - Entradas con relleno `backwards`, no `both`: con `both`, al acabar siguen ocupando su capa.
- **Borde de lo especial: `.halo`** (`global.css`, web y accounts), no el `aura` de daisyUI (repinta en cada frame). En `full` gira una capa ya pintada; si no, borde quieto y dos destellos que lo recorren por encima.
- **Bloques `.reveal*`**: en `full`, al ritmo del scroll; en `balanced`, una vez al asomar (`lib/enterOnce.ts`).
- **Cambio de pestaña** fuera de `full`: fundido de los dos primeros bloques, no de la pestaña entera.
- **Sin `backdrop-filter`** fuera de `full`: `.glass-card`, `.glass-on-color`, los `backdrop-blur-*` y las barras pegadas pasan a fondo opaco.
- **Nada infinito que repinte** (`background-position`, sombras) fuera de `full`.
- **Animar un `<span>`, no el `<svg>`**: el svg se repinta en cada frame.
- **Ventanas (`.modal`)**: fuera de `full` solo se mueven opacidad y posición, no la sombra ni el color del fondo. Por dentro, lo justo: la ventana ya entra deslizándose.
- **Variables en `:root` que cambian** (como el bloqueo de scroll de daisyUI): si solo las usa `:root`, `@property … inherits: false`. Si se heredan, cada cambio recalcula los estilos de toda la página.
- **Contadores (`AnimatedNumber`)**: en `balanced`, unos 12 pasos por segundo. Cada cambio de texto repinta la página.
- **Barras, anillos y fichas en serie**: fuera de `full`, solo se animan los que se ven primero.
- **Atropos** solo en `full` y con ratón.
- **Entradas (`.load-in`)** con `fill-mode: backwards`: al acabar no queda un `filter` puesto.
- **Cambio de página** sin desenfoque en táctil.
- **Escudo pequeño** (`logoSmall` en `config/club.ts`, `smallLogo()`): navbar, footer, favicon, escudos de los marcadores y el escudo de fondo del hero en móvil. El de City baja de 111 KB a 19 KB.
- **Marcador de la portada**: sale de `/matches/ordered?limit=10` (`useMatches().recent`), sin esperar a la lista completa. El resto de la portada sí la necesita.
- **Lista de partidos aligerada**: la portada, `/partidos` y el historial de un partido piden `/matches?view=list` (`ClubMatchListEntity`: los tipos avisan si se usa un dato que no viene). En City, con 171 partidos, de 1,3 MB a 480 KB, y por la red la mitad.
- **Partido suelto**: las listas no lo traen entero, así que se pide `/matches/:id` al pulsar el enlace, a la vez que la página (`astro:before-preparation`, en `lib/matchTransition.ts`).
- **Ficha de jugador por partes**: Estadísticas va en la primera carga; Forma, Química, Logros y Comparador, cada una en su archivo, se bajan al abrirlas o cuando el navegador queda libre.
- **Sin peticiones repetidas**: las medias (`useAverages`) y las definiciones de logros (`useAchievementDefinitions`) se piden una vez y se comparten.
- **Datos**: `createCachedResource` guarda con `shallowRef` (se sustituyen enteros al cargar). Con `ref()` cada partido (~17 KB de stats) se volvía proxies anidados.

## Accounts

`accounts.casemuro.stream`, común a todos los clubes. Se presenta como **Casemuro** a secas (el dominio se queda: los avisos push y la app instalada van atados a él).

### Menú

- **`SiteNav.vue`**: Mi cuenta · Notificaciones (con `PUBLIC_NOTIFIER_URL`) · Ranking · Admin (solo admins) · Webs (los clubes y el mercado, que son otras webs; menú con las webs de los clubes).
- En escritorio va en la cabecera (en tablet, solo iconos); **en móvil (menos de 768 px), una barra fija abajo**. Su alto es `--nav-h` (global.css): el body deja ese hueco y lo fijo de abajo (avisos, la barra de guardar del panel) se pone encima.
- **«← City»**: si se llega desde la web de un club (el referrer, o el `redirect` del login), se recuerda en la pestaña y sale un botón para volver.

### La cuenta

- **Login** (`/login?redirect=<url>`): las webs de los clubes mandan aquí y, al terminar, se vuelve a la página de origen. La vuelta solo se acepta hacia rutas propias o `https://*.casemuro.stream` (el enlace de login no sirve para mandar a nadie fuera).
- **La sesión** es la de Better Auth, con cookie de `.casemuro.stream`: una sesión iniciada aquí vale en todas las webs.
- **Notificaciones** (Ajustes, `NotificationsCard.vue`): qué te avisa y dónde, todo en una tarjeta. Cada interruptor se guarda al pulsarlo y vale para todos los clubes.
  - **Una tabla**: cada tipo en una fila y dos columnas, **En la web** (la campana) y **Push** (notificación en el móvil u ordenador aunque no tengas la web abierta). Todo en el auth (`/api/notify/prefs`, [AUTH.md](AUTH#notificaciones-push-interno)).
    - Filas: mis logros, mis partidos (push apagado de serie), mis rachas (por push, solo cuando crecen), TOTM del derbi, rachas del equipo (push apagado de serie), directos (apagado de serie en los dos) y mi cuenta.
  - **Tarjetas emergentes en la web** (`notifyToasts`): la de abajo con un partido nuevo, el TOTM o un logro tuyo.
  - **Push en tus dispositivos** (`PushDevices.vue`): el push se activa **en cada dispositivo** («Activar aquí»: el permiso se pide al pulsar). Hay «Enviar prueba» y la lista de los otros dispositivos, para quitarlos.
  - **iPhone / iPad**: el push solo va con la web instalada («Añadir a pantalla de inicio», iOS 16.4+): la tarjeta lo explica paso a paso.
  - Cómo llegan: [RABBITMQ.md](RABBITMQ#notificaciones-de-cada-cuenta-campana-y-push).
  - «Ver todas mis notificaciones» lleva al historial.
- **Instalable como app**: `manifest.webmanifest` e iconos en `public/icons` (el de máscara para Android y el de iPhone). En Android y escritorio, la tarjeta de avisos ofrece «Instalar app» cuando el navegador lo permite.
  - **Las webs de los clubes dentro de la app** (`scope_extensions` del manifest): al ir a City o United desde la app instalada, se abren en la misma ventana, sin la barra de navegador. Cada web publica `/.well-known/web-app-origin-association` (en `apps/web/public`) diciendo que acepta a accounts. Va en Chrome y Edge recientes (en escritorio seguro; en Android, según versión); en iPhone sigue saliendo la hoja de Safari.
- **Service worker** (`public/sw.js`): el push (enseña la notificación, abre su página al tocarla y renueva la suscripción) y la página de [«no conseguimos conectar»](STATUS#dónde-se-ve) (`/sw-offline.js`). No guarda nada en caché: cada despliegue se ve al momento.
- **Páginas**: perfil y sincronización con Twitch, conexiones (conectar / desconectar Discord, para que el bot sepa a quién mencionar), **Mi jugador** (de todos los clubes a la vez: una cuenta = un EA ID), privacidad y borrar la cuenta.
- **Login**: la casilla es la edad mínima (14 años) y las condiciones de uso. La privacidad no se acepta, se informa: debajo va el resumen que pide la ley (quién trata los datos, para qué y qué derechos hay) con el enlace a la política.
- **Privacidad** (Ajustes): si se ven en tu ficha tu nombre y tu foto de Twitch, y, con jugador vinculado, **pedir que se oculte** (`HidePlayerRow.vue`). Lo aprueba un admin; volver a salir es inmediato. Qué cambia al ocultarse: [API](API#conceptos).
- **Legal**: la política de privacidad (`/privacidad`), el aviso legal (`/aviso-legal`) y los créditos y licencias (`/licencias`). Las tres usan `src/layouts/LegalPage.astro`, que saca el índice de los `<h2>`. **Al guardar un dato nuevo de alguien, hay que contarlo en `/privacidad`** y cambiar la fecha. La lista de `/licencias` sale de `src/data/licenses.json`, que genera `pnpm licenses`: hay que volver a ejecutarlo y commitear el JSON al cambiar dependencias.
- **Apoyo**: una tarjeta descartable en las dos primeras semanas de la cuenta, y el menú de cuenta sin sesión explica qué ganas al entrar.
- **Colores**: el rojo del City (`#c80d0d`) funde con el granate del United (`#b90a34`) de izquierda a derecha.
- **Logo**: un candado con bigote (el icono de los logros ocultos) con el degradado rojo → granate. Es `public/favicon.svg`; en la cabecera, `public/logo.svg`, el mismo sin márgenes.
  - Los PNG de `public/icons` llevan el mismo dibujo; los opacos (iPhone y máscara de Android), en blanco sobre el rojo.
  - Al cambiarlo, sube el `?v=` en `Layout.astro` y `manifest.webmanifest`: los navegadores guardan el icono por su url.

### Panel admin

`/admin`, solo rol `admin`.
- **Lateral** (en escritorio, pegado al bajar):
  - arriba, **el club** (Todos, City, United; `?club=`): vale para todas las secciones del club;
  - debajo, las secciones (`?tab=`) en dos grupos: **Del club** y **Comunidad**.
- **En móvil**: el club en una fila y las secciones en pestañas que se deslizan (la elegida se centra).
- La foto y la cuenta vinculada son globales: el vínculo se guarda con el api de un club donde está el jugador y la foto se manda a todos los suyos; las cuentas salen del auth.

| Sección | Qué hay |
|---|---|
| ***Del club*** | *(siguen al club elegido)* |
| **Solicitudes** | Las pendientes: vincular una cuenta a un jugador, u ocultar el suyo en las webs |
| **Jugadores** | Una sola lista con los de todos los clubes, con los escudos de dónde ha jugado. Su ventana: foto (editor de encuadre a 400×450, subida a R2), cuenta vinculada y sus datos, solicitudes (quién la aprobó o rechazó y cuándo) e historial de logros. También se oculta en las webs o se vuelve a mostrar, y hay un filtro «Ocultos». Al final, **Ocultar a un rival** (`AdminHidden.vue`), por su nombre exacto |
| **Partidos** | Los últimos de cada club, para marcarlos como nulos o devolverlos al automático, con un filtro «Para revisar» (nulos, desconexiones, penaltis, partidos cortos) |
| **Bot y avisos** | Los de un club (con «Todos», pide elegir uno), se aplica sin reiniciar (ver [RabbitMQ: ajustes](RABBITMQ#ajustes-del-club)). Si hay cambios sin guardar, pregunta antes de cambiar de club o de sección |
| **Sistema** | El estado del club (o de todos) y lo que se lanza a mano (abajo). El registro de acciones enseña las de ese club y las globales |
| ***Comunidad*** | *(de todos los clubes)* |
| **Cuentas** | Todas, también sin jugador, con rol, Twitch, Discord y jugador. Desde su ficha se cambia el rol |
| **Tokens de API** | Para servicios de fuera (ver [AUTH](AUTH)) |

**Bot y avisos**, por club:
- silenciar el bot, y mencionar o no a los jugadores;
- cada aviso con su interruptor y sus canales, elegidos de los del bot en directo, con «Probar» para mandar un mensaje de prueba:
  - partidos (todos, solo oficiales o solo derbis);
  - momentos del partido;
  - TOTM del derbi;
  - logros (desde una rareza, de una vez y/o hitos);
- pausar la sincronización con EA;
- un aviso que sale en una barra fija abajo en la web del club;
- **directo en la web**: apagarlo entero (a quien esté se le corta al momento), y por separado «N viendo» y el aviso de partido nuevo.

**Sistema**:
- el **ingest** y el **worker** en directo (vivos, versión, qué réplica del ingest contesta, si está preguntando a EA y qué hace el worker), última sincronización, último partido, último recálculo y RabbitMQ;
- **tareas sin hacer** (solo si hay alguna): lo que el worker o el notifier no han podido hacer ni reintentándolo, con el motivo; se reintenta o se descarta ([cómo va](RABBITMQ.md#si-algo-falla-reintentos-y-fallidos));
- **En directo ahora** (con notifier): cuánta gente hay en cada web y qué está mirando (fichas de partido y de jugador, el TOTM), con enlace;
- **mandar un aviso ahora**: un mensaje (y un enlace, si se quiere) que sale una vez como aviso emergente a quien esté en la web en ese momento, en los clubes elegidos;
- «Sincronizar ahora» y «Recalcular stats», que se siguen hasta que acaban (en cola, en marcha, hecho con su resumen o fallido); con notifier, al momento;
- **Herramientas** (desplegable al final):
  - cuándo sale el TOTM del derbi (`AdminTotmSchedule`): día y hora, desde el mes en juego;
  - rehacer el TOTM del derbi de un mes, sin volver a anunciarlo salvo que se pida;
  - mantenimientos: arreglos de partidos ya guardados (penaltis mal detectados, amistosos con abandono), con vista previa de los que cambiarían y su marcador antes y después, y el borrado de los TOTW antiguos;
- el registro de acciones de admin de los clubes y del auth, que se refresca solo (al lanzar algo, con cada evento del notifier, al volver a la pestaña y cada 30 s):
  - filtros: Jugadores, Partidos, Cuentas, **Mercado** (anuncios movidos o borrados por un admin, desde la web o desde Discord) y Sistema (sincronizar, recalcular, ajustes, prueba del bot, avisos a las webs);
- la conexión con el notifier se vigila como en las webs: si pasan 70 s sin su `ping` (pestaña en segundo plano, corte de Cloudflare), reconecta sola y vuelve a pedir el estado.

### Ranking

`/ranking` (pública), en `src/components/RankingPage.vue`: los CasePuntos de los jugadores de todos los clubes.

- **Total o este mes** (`?ver=mes`), con podio, buscador y de 50 en 50. El mes solo cuenta logros de club.
- **Con sesión**, tu puesto arriba y lo que te falta para el siguiente. También sale en Mi cuenta, en «Mis logros».
- **Datos**: `GET /ranking` del api de cada club, juntados en `composables/useRanking.ts`. Si uno no responde, salen los del otro y se avisa.
- **Niveles**: al final, los cinco con su marco. El secreto no se menciona.

### Votar al jugador del mes

`/votar` (pública), en `src/components/VotePage.vue`. Las reglas, en [API](API#jugador-del-mes).

- **Mientras se vota**: arriba, el marco del premio con tu voto dentro (`MonthAwardTeaser`, el mismo de `/ranking` en las webs). Debajo, los candidatos, por orden alfabético o por el número que se elija. 
- **El reparto** (`vote/VoteSplit`): barras con el % de cada candidato, sin decir de quién es cada una. Se renueva una vez al día como mucho ([por qué](API#jugador-del-mes)).
- **Por puesto** (orientativo, casi todos juegan en varios): cada uno sale donde más ha jugado y donde haya jugado al menos uno de cada cuatro partidos (`POSITION_SHARE`). Cambia qué números se ven y por cuáles se ordena (`MONTH_POSITION_METRICS`, en shared), pero son siempre de todo el mes. En la carta, los partidos en cada puesto.
- **Por partido o totales**: de inicio, por partido, para que quien más ha jugado no parezca siempre mejor (`MONTH_METRICS_PER_GAME`, en shared): goles y demás entre los partidos, y MVP y porterías a cero en %. También ordena por ello. En el detalle salen los dos números.
- **Cartas o tabla**: en la tabla, cada columna ordena; en el móvil se desliza y el nombre se queda fijo.
- **Detalle** (`vote/CandidateDetail`): al pulsar un candidato, su mes entero: en cada club, en cada puesto, en ataque, con y sin balón, y su mejor partido. Con las flechas se pasa al siguiente, y se vota desde ahí.
- **Para votar** hace falta sesión y jugador vinculado; si falta algo, el botón lleva a ello. Se vota de una pulsación y se puede cambiar hasta el cierre.
- **Sin el detalle** (un api o un worker sin actualizar) salen las cartas con los números de siempre, y se vota igual.
- **El resto del mes**: el vigente, cuántos días faltan para la próxima y si ya tienes lo necesario para votar, y los de meses anteriores.
- **Las reglas**, dibujadas, siempre abajo (`vote/VoteRules.vue`).
- **Se llega** desde la franja de la votación (`VoteStrip`), las webs de los clubes y la notificación.
- **Si el api de un club no responde**, se vota en el del otro (`src/lib/monthAward.ts`).

### Bienvenida (`/bienvenida`)

Los primeros pasos de una cuenta, en `src/components/welcome/`. Se puede dejar en cualquier momento.

1. **Quién eres**: buscador por nombre de EA (también los de antes), con foto y clubes. Arriba, quien se llame como en Twitch o Discord.
2. **Tu carta**: foto, nivel, partidos, goles, asistencias y logros, y el botón que pide la vinculación.
3. **Solicitud enviada**: activar los avisos en ese dispositivo y conectar Discord, las dos opcionales.

- **Ya vinculado** (el aviso de «Cuenta vinculada» lleva aquí): cuánto tiene para su carta y el paso a `/perfil`.
- **Cuándo sale**: sola una vez, al entrar con una cuenta recién creada (`welcomePending`); después se sigue a donde se iba. A las cuentas de antes no se les impone: tienen los [primeros pasos](#primeros-pasos) en su cuenta, que se pueden cerrar.
- **Enlaces**: `?jugador=<EA ID>` llega con ese jugador elegido y `?redirect=` dice a dónde se vuelve. Todos los botones de vincular de las webs van aquí (`linkPlayerUrl` en `apps/web/src/lib/accounts.ts`).
- **En qué paso se está** lo dice el vínculo, no la URL: con una solicitud pendiente se abre directamente el paso 3.
- La lógica del vínculo está en `src/composables/usePlayerLink.ts` (también la usa «Mi jugador») y lo demás, en `src/lib/welcome.ts` (con tests).

### Primeros pasos

Una lista en la cuenta (`components/account/FirstStepsCard.vue`) que se marca sola: vincular tu jugador, personalizar tu carta, ver tu química, compararte y pasarte por el jugador del mes. Cada paso lleva a su sitio.

- **Premio**: el logro «Presentación oficial» (25 CasePuntos), el fondo «Photocall» y el título «Fichaje estrella».
- **Quién los apunta**: la web del club, en tu ficha, la química y el comparador (`composables/useFirstSteps.ts`); accounts, el jugador del mes; el api, la carta y el voto. Mientras se vota, el último pide votar.
- **En las webs de los clubes**: cuántos llevas, en el menú de la cuenta; un puntito en ella hasta que lo abres; un aviso emergente, una sola vez por navegador, y otro al hacer un paso allí. A quien no tiene jugador, el puntito y el aviso le llevan a vincularlo; con la solicitud enviada, nada.
- **Sin jugador** solo se puede con el primero, y la tarjeta ocupa el sitio de «Mi jugador». Con la solicitud enviada, lo dice.
- **Cerrarla** vale en ese navegador hasta el siguiente momento (ya tienes jugador, ya los has hecho). Completados, sigue dos semanas con el botón para ponerse lo ganado.
- La lista y sus textos están en `packages/shared/src/firstSteps.ts`.

### Editar perfil

`/perfil` (con sesión y jugador vinculado), en `src/components/EditProfilePage.vue` y `src/components/profile/`: fondo, marco y título, comunes a todos los clubes.

- **Se llega** desde «Editar perfil», en tu ficha de cualquier club y en Mi cuenta.
- **Vista previa** que cambia al elegir: cabecera de la ficha, carta y fotos pequeñas. En móvil, solo la cabecera, que se queda arriba con las pestañas.
- **Una pestaña para cada cosa**, con lo que llevas puesto debajo del nombre. También en la URL: `#fondo`, `#marco` y `#titulo`.
- **Cambios sin guardar**: un punto en la pestaña que ha cambiado y la barra de guardar abajo. Con algo de prueba puesto, la barra lo dice y `Esc` lo quita.
- **Tuyos y por conseguir**, aparte en las tres (`src/lib/profileStyle.ts`, con tests). Los fondos, además, por grupos: de nivel, de logros, países y equipos.
- **Por conseguir**: con lo que falta para cada cosa. Al pulsar una se ve puesta en la vista previa, sin guardarse. Lo que da un logro oculto solo se cuenta, sin decir cuál.
- **Países y equipos**: los fondos de países, para todos; los de equipos, desde Plata.
- **Marco del nivel**: el primero es automático (se guarda `null`) y cambia al subir. También se puede fijar uno de un nivel anterior.
- **Subs**: el fondo «Directo» y el título «Sub · N meses», mientras lo sean ([API](API#casepuntos-y-ranking)).
- **Títulos en juego**: aparte, los que llevas ahora y los meses que has ganado, de todos los clubes. Si te quitan el que llevas, vuelves al de antes ([API](API#títulos-en-juego)).
- **Jugador del mes**: su título, para siempre; su marco, solo mientras lo seas.
- **El más buscado** (quien más rojas lleva en la temporada de su club): su título y el fondo «Se busca», mientras vaya primero.
- **Guardar**: cada cambio va al api del club que puede comprobarlo. Las webs lo enseñan en un minuto como mucho.

### Historial de notificaciones

`/notificaciones` (con sesión): **todas** las de la cuenta, leídas o no: las de los dos clubes, las del mercado y las de la propia cuenta. En `src/components/notifications/`.

- **Por días** (`src/lib/notifications.ts`, con tests), de 30 en 30 con «Cargar más». Se guardan 90 días.
- **Filtros** (en la URL): City, United, Mercado o Cuenta (`?de=`) y solo sin leer (`?sinleer=1`).
- **Leer**: pulsar una te lleva a su sitio y la marca; la ✓ la marca sin moverte; «Marcar todas como leídas» marca las de todos los sitios, también en las campanas.
- **Datos**: `GET /notifications/history` del notifier ([RABBITMQ.md](RABBITMQ#notificaciones-de-cada-cuenta-campana-y-push)). Su `ALLOWED_ORIGINS` tiene que incluir accounts.

### Despliegue en Cloudflare

Un **Worker de solo archivos estáticos**, conectado al repo desde el panel de Cloudflare: compila y publica solo con cada push a `main` (no hay Action ni secrets en GitHub). Config en [`wrangler.jsonc`](https://github.com/eltrueno/TruenoProClubServices/blob/main/apps/accounts-front/wrangler.jsonc). Puesta en marcha, una vez:

1. Añadir `https://accounts.casemuro.stream` a `ALLOWED_ORIGINS` del auth, de los dos api y del notifier (y desplegarlos).
2. Cloudflare → *Workers & Pages → Create → Workers → Import a repository* → este repo. El Worker se llama como el `name` de `wrangler.jsonc` (`casemuro-accounts`).

   | Ajuste | Valor |
   |---|---|
   | Build command | `pnpm --filter @trueno-proclub-services/shared build && pnpm --filter @trueno-proclub-services/auth build && pnpm --filter @trueno-proclub-services/accounts-front build` |
   | Deploy command | `npx wrangler deploy --config apps/accounts-front/wrangler.jsonc` |
   | Root directory | vacío (la raíz del repo) |
   | Production branch | `main`, sin builds de otras ramas |
   | Variables del build | `NODE_VERSION=24`, `PNPM_VERSION=10.32.1`, `PUPPETEER_SKIP_DOWNLOAD=true`, `PUBLIC_SITE_URL=https://accounts.casemuro.stream`, `PUBLIC_NOTIFIER_URL` (opcional) y, si algún club aún no tiene api, `PUBLIC_CLUBS=city` |
   | Build watch paths | `apps/accounts-front/*`, `packages/shared/*`, `packages/auth/*`, `packages/ui/*` |

3. *Settings → Domains & Routes → Add → Custom domain* → `accounts.casemuro.stream` (el DNS y el certificado se crean solos).

## Mercado de fichajes

En [mercado.casemuro.stream](https://mercado.casemuro.stream) (`apps/market-front`): el mercado del Discord de la comunidad, el del **bot del mercado** (repo aparte, `ProclubsMarketBot`). Se ve todo sin cuenta; **con cuenta** también se publica y se gestiona lo tuyo. Hablar, en Discord.

- **De dónde sale**: la api del bot en `PUBLIC_MARKET_API_URL`. Sin ella, la página dice que no está disponible.
  - leer: `GET /listings` (cacheada 30 s allí);
  - escribir: `/me` y `/listings…` con la cookie de sesión de la cuenta (`credentials: "include"`); el bot la valida contra el auth (`/api/auth/get-session`). Cliente en `src/lib/marketApi.ts`.
- **Desacoplado**: el contrato se copia en `src/lib/market.ts` (no se importa nada del bot) y lo que no conozca no se pinta. TPCS no toca su base de datos ni él la nuestra.
- **Qué hay**:
  - **una sola barra** (fija arriba al bajar, en escritorio): pestañas Jugadores / Equipos con cuántos hay, buscador y, debajo, los filtros;
  - **filtros** (`FilterMenu.vue`): posición, días y liga son botones que dicen lo que hay puesto y abren sus opciones (debajo del botón; en móvil, un panel desde abajo). «Verificados» y «Míos» (solo si tienes alguno) se encienden al pulsarlos. Todo queda en la URL;
  - **orden**, junto a cuántos salen: verificados primero (por defecto; luego los de Discord vinculado), últimos actualizados, últimos publicados, mejor valorados o más interesados;
  - **cada tarjeta** (`MarketCard.vue`): quién, posiciones (con los colores del juego: portero naranja, defensa amarillo, medio verde, delantero azul), días («Lunes a viernes», «Fines de semana»…), un trozo de lo que cuenta, reputación 👍/👎, interesados y «Ver en Discord» (el mensaje del anuncio);
  - **fechas** (`MarketDates.vue`): «Publicado hace 8 días» y, si después se ha editado o renovado, «Actualizado hace 3 h», con la misma regla que la tarjeta de Discord (más de un minuto entre las dos). «Nuevo» los dos primeros días;
  - **el anuncio entero** (`MarketDetail.vue`): al pulsar la tarjeta, en una ventana. Tiene **enlace directo** (`/?anuncio=<id>`, «Copiar enlace»); si ya no está, lo dice;
  - **Jugador verificado**: su Discord está vinculado a una cuenta de aquí con jugador de EA. Sale su club con más partidos, sus PJ y su nota, con enlace a su ficha. Lo calcula el bot (con un token de API del auth y la ficha en cada club), no esta página;
  - **Discord vinculado** (`linked`): tiene cuenta de aquí con su Discord, pero aún sin jugador. Sale en azul («🔗»); «verificados primero» los pone justo detrás de los verificados;
  - **Tus anuncios** (`MyListings.vue`), dentro de la cabecera, según cómo tengas la cuenta:
    - sin sesión → entrar; sin Discord conectado → conectarlo; fuera del servidor de Discord → unirte;
    - con todo: tus anuncios con cuándo te preguntará el bot si sigues buscando, y **Editar**, **Sigo buscando** (renovar) y **Borrar** (con confirmación);
    - botones para publicar el que te falte (uno de jugador y uno de equipo, como en Discord).
  - **Publicar / editar** (`MarketForm.vue`): los mismos campos y límites que los formularios de Discord. El bot publica o actualiza la tarjeta en el canal que toca y editar cuenta como «sigo buscando». Los errores salen junto al campo.
    - **El EA ID sale puesto** si tu cuenta tiene un jugador vinculado (el último nombre que se le ha visto, del api de los clubes); se puede cambiar. Si no lo hay o no responden, se escribe a mano.
  - En las tarjetas: «Tuyo» en las tuyas y un menú **Gestionar** (editar, borrar), que se abre en una capa por encima (popover) para que la tarjeta no lo recorte. Los **admins** del mercado (los del bot) tienen **Moderar** en todas: mover a Competitivo / No competitivo y borrar.
  - Si no puedes publicar desde aquí, la cabecera lleva a «Publicar en Discord» (la invitación la da el bot).
- **Cuáles son tuyos** lo dice `/me`: de la lista pública no se usa el ID de Discord de nadie, así que el bot puede dejar de darlo.
- **Reglas**: las pone el bot, no esta página (una de cada tipo, quién puede tocar qué, límite de cambios por persona).
- **Privacidad**: la api pública no da la foto de Discord (la tarjeta pinta la inicial) y tapa los teléfonos de los textos («[teléfono oculto]»). Lo tuyo te llega tal cual, en `/me`: el formulario de editar lo carga de ahí, para no guardar el texto tapado.
- **Pendiente** (fases siguientes): verlo en directo (eventos del bot por RabbitMQ y el notifier).

### Cómo está hecho

- **Es otra web de la comunidad**, como las de los clubes: tiene su cabecera, su pie, su logo y su SEO (`src/layouts/Layout.astro`). En accounts y en las webs de los clubes solo sale como enlace.
- **Se ve como accounts** porque importa de allí (con `@/`) los estilos, el tema, el pie y la sesión. Lo propio, con rutas relativas y su `src/config/site.ts`.
- **La cuenta no vive aquí**: entrar, conectar Discord y lo legal están en accounts. Después de entrar se vuelve al mercado.
- **Enlaces antiguos** (`accounts.casemuro.stream/mercado`, los de Discord y los del push): siguen valiendo. Esa página lleva aquí con su anuncio o sus filtros.

### Buscadores y enlaces compartidos

- **La página se indexa; los anuncios, no**: son de personas y caducan. A los robots no se les cargan (`isCrawler` en `MarketPage.vue`), como las fichas de jugador, que tampoco van a Google.
- **Una sola dirección buena** (canónica y `sitemap.xml`): la portada, también con filtros o con un anuncio abierto.
- **Sin JavaScript** se leen el título, qué es y «Cómo funciona».
- **Imagen para compartir** (`public/og.png`) y los iconos PNG: están hechos a mano a partir de `favicon.svg`. Si cambia el logo, hay que rehacerlos.

### Publicarlo

Un Worker de solo archivos, como [accounts](#despliegue-en-cloudflare), conectado al repo. En este orden:

1. Añadir `https://mercado.casemuro.stream` a `ALLOWED_ORIGINS` del **auth** y de los dos **api**, y a `MARKET_API_ORIGINS` del bot del mercado. Sin esto, el mercado no ve los anuncios ni tu sesión.
2. En Cloudflare, quitar la regla que manda `mercado.casemuro.stream` a accounts y su registro DNS: el Worker crea el suyo.
3. Crear el Worker `casemuro-market` con los mismos ajustes que accounts, cambiando:

   | Ajuste | Valor |
   |---|---|
   | Build command | `pnpm --filter @trueno-proclub-services/shared build && pnpm --filter @trueno-proclub-services/auth build && pnpm --filter @trueno-proclub-services/market-front build` |
   | Deploy command | `npx wrangler deploy --config apps/market-front/wrangler.jsonc` |
   | Variables del build | las de accounts (sin `PUBLIC_NOTIFIER_URL`), con `PUBLIC_SITE_URL=https://mercado.casemuro.stream` y `PUBLIC_MARKET_API_URL=https://marketbot.casemuro.stream` |
   | Build watch paths | `apps/market-front/*`, `apps/accounts-front/*`, `packages/shared/*`, `packages/auth/*`, `packages/ui/*` |

4. Con el mercado ya abriendo, el merge a `main`: desde entonces accounts y las webs de los clubes enlazan aquí.
5. En Search Console, añadir la web y su `sitemap.xml`.
