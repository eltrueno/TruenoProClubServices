<template>
    <div class="w-full min-h-screen pb-2 rounded-xl" v-if="!isloading && !hasError && playerProfile">
        <!-- Breadcrumbs -->
        <nav class="breadcrumbs text-sm text-base-content/65" aria-label="Migas de pan">
            <ul>
                <li><a href="/" class="hover:text-primary">Inicio</a></li>
                <li><a href="/plantilla" class="hover:text-primary">Plantilla</a></li>
                <li><span aria-current="page" class="text-base-content font-semibold">{{ playerProfile.member.playerName }}</span></li>
            </ul>
        </nav>
        <!-- Cabecera como una carta de la plantilla en grande: banda con el color del club (oscura en los
             dos temas), la foto sin marco apoyada abajo y su valoración media gigante al fondo. Debajo, en
             la tarjeta de cristal, el filtro y los KPIs. PlayerDetailSkeleton reproduce la banda al píxel:
             la foto que vuela desde la plantilla aterriza en su hueco (lib/playerPhotoTransition.ts) -->
        <section class="glass-card relative rounded-3xl overflow-hidden">
            <div class="player-banner relative isolate overflow-hidden rounded-b-3xl text-white">
                <!-- El fondo que ha elegido, detrás de todo, y el marco de su nivel por encima. Imágenes quietas -->
                <picture v-if="look?.background">
                    <source media="(min-width: 640px)" :srcset="backgroundUrl(look.background, 'banner')" />
                    <img :src="backgroundUrl(look.background, 'panel')" alt="" class="absolute inset-0 -z-20 size-full object-cover" />
                </picture>
                <LevelEdge v-if="look" :frame="look.frame" class="z-10 [--edge:2.5rem] lg:[--edge:4rem]" size="var(--edge)" />
                <!-- Jugador sin cuenta vinculada: invitación discreta a vincularla, solo a quien aún no tiene
                     jugador (o no ha entrado). Arriba a la derecha y en absoluto: no mueve nada al aparecer -->
                <a v-if="showClaimHint" :href="claimHref"
                    class="claim-hint absolute top-3 right-3 z-20 hidden sm:inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold bg-black/35 backdrop-blur-sm text-white/80 ring-1 ring-white/15 hover:text-white hover:ring-white/50 transition-colors">
                    <LinkIcon class="size-3.5" />
                    ¿Eres {{ playerProfile.member.playerName }}? Vincula tu cuenta
                </a>
                <!-- La valoración media, enorme arriba a la derecha (como el jugador del momento de la portada) -->
                <span v-if="bannerRating" aria-hidden="true" class="absolute right-4 lg:right-8 flex flex-col items-end leading-none select-none"
                    :class="showClaimHint ? 'top-3 sm:top-12' : 'top-3 lg:top-5'">
                    <span class="banner-big font-black tracking-tighter tabular-nums">{{ bannerRating }}</span>
                    <span class="-mt-1 lg:-mt-3 text-[0.6875rem] lg:text-xs uppercase font-black tracking-[0.25em] text-white/75">de media</span>
                </span>

                <!-- Foto recortada, grande, apoyada abajo a la izquierda: la cara arriba y el cuerpo bajo el texto -->
                <div :style="{ viewTransitionName: staticVtName(playerPhotoName(playerProfile.member.playerId)) }" class="banner-photo absolute bottom-0 left-0 -z-10">
                    <img
                        :src="playerImage"
                        :alt="playerProfile.member.playerName"
                        class="w-full h-full object-cover object-top"
                        @error="handleImageError"
                    />
                </div>

                <div class="banner-body relative flex flex-col justify-end">
                    <!-- Info: abajo, sobre un degradado oscuro (en móvil a todo el ancho; desde sm, a la derecha de la foto) -->
                    <div class="banner-info min-w-0 text-left px-4 sm:px-6 lg:px-10 pt-16 pb-4 lg:pb-8">
                        <!-- Cuenta vinculada (Twitch), solo si la hay. El nombre/avatar pueden estar ocultos por privacidad -->
                        <div v-if="linkedUser" class="mb-1.5 inline-flex items-center gap-2 rounded-full bg-black/30 pl-1 pr-3 py-1 text-xs lg:text-sm">
                            <div v-if="linkedUser.image" class="avatar">
                                <div class="w-6 rounded-full"><img :src="linkedUser.image" :alt="linkedUser.name ?? 'Usuario Anónimo'" /></div>
                            </div>
                            <LinkIcon v-else class="size-4 ml-1.5 text-white/80" />
                            <span class="font-semibold">{{ linkedUser.name ?? "Usuario Anónimo" }}</span>
                        </div>
                        <!-- Nombre y, al lado, Compartir -->
                        <div class="mb-2 lg:mb-4 flex items-center gap-3">
                            <h1 class="min-w-0 text-2xl lg:text-5xl font-black tracking-tighter leading-none break-words drop-shadow">{{ playerProfile.member.playerName }}</h1>
                            <LevelBadge v-if="levelPoints !== null" :points="levelPoints" label class="text-lg lg:text-3xl max-sm:[&>span]:sr-only [&>span]:text-sm lg:[&>span]:text-lg" />
                            <a v-if="playerId && playerId === myPlayerId" :href="editProfileUrl()" title="Cambiar el marco, el fondo y el título" aria-label="Editar perfil"
                                class="btn btn-sm btn-circle sm:w-auto sm:px-3 sm:rounded-full gap-1.5 font-bold shrink-0 border-0 bg-white/90 hover:bg-white text-neutral">
                                <svg class="size-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="m16.86 4.49 1.69-1.69a1.88 1.88 0 1 1 2.65 2.65L7.5 19.16 3 20.5l1.34-4.5L16.86 4.49Zm0 0 2.65 2.65" /></svg>
                                <span class="hidden sm:inline">Editar perfil</span>
                            </a>
                            <ShareButton v-if="playerId" variant="glass" :url="shareUrls.player(playerId)" :title="`${playerProfile.member.playerName} · ${CLUB.name}`" />
                        </div>

                        <!-- Su título -->
                        <p v-if="look?.title" class="-mt-1 mb-2.5 lg:-mt-2 lg:mb-4"><PlayerTitle :title="look.title" class="text-sm lg:text-xl" /></p>

                        <!-- Posiciones: la principal en blanco y el resto en cristal oscuro. Clic = filtrar por esa posición -->
                        <div class="flex flex-wrap items-center gap-x-2 gap-y-3 mb-2 lg:mb-3">
                            <button v-for="(pos, i) in topPositions" :key="pos.name" type="button"
                                class="relative after:absolute after:-inset-x-1 after:-inset-y-1.5 badge badge-md lg:badge-lg border-0 uppercase font-bold py-2 lg:py-3 cursor-pointer select-none transition-all rounded-full"
                                :class="[
                                    i === 0 ? 'bg-white text-neutral' : 'bg-black/35 text-white',
                                    posFilter === null ? '' : posFilter === Position[pos.name] ? 'ring-2 ring-white ring-offset-2 ring-offset-transparent' : 'opacity-40 hover:opacity-70'
                                ]"
                                :aria-pressed="posFilter === Position[pos.name]"
                                :title="posFilter === Position[pos.name] ? 'Quitar el filtro' : `Ver solo sus partidos de ${translatePosition(pos.name).toLowerCase()}`"
                                @click="handlePosFilter(Position[pos.name])">
                                {{ translatePosition(pos.name) }}
                                <span class="ml-1.5 font-semibold italic text-[0.95em] opacity-80">{{ pos.percentage }}%</span>
                            </button>
                            <span v-if="posFilter === null && topPositions.length > 1" class="hidden sm:inline-flex items-center gap-1 text-xs text-white/75">
                                <svg class="size-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
                                    <path stroke-linecap="round" stroke-linejoin="round" d="M3 4.5h18l-7 8.25V19l-4 1.5v-7.75L3 4.5Z" />
                                </svg>
                                Pulsa una para filtrar
                            </span>
                        </div>
                        <p v-if="memberSince || lastSeen" class="text-white/70 text-sm lg:text-base">
                            <span v-if="memberSince">Desde {{ memberSince }}</span>
                            <span v-if="memberSince && lastSeen"> · </span>
                            <span v-if="lastSeen" class="text-white/90" :title="lastSeen.exact">Jugó {{ lastSeen.relative }}</span>
                            <!-- Cuántos están viendo esta ficha (solo si hay alguien más) -->
                            <LiveViewers :sep="!!(memberSince || lastSeen)" :topic="playerId ? `player:${playerId}` : null" :label="playerProfile?.member.playerName" />
                        </p>
                        <p v-if="playerProfile.member.nameHistory?.length > 1" class="mt-1 text-xs text-white/75">
                            Antes: {{ playerProfile.member.nameHistory.filter(n => n !== playerProfile.member.playerName).join(", ") }}
                        </p>
                    </div>
                </div>
            </div>

            <div class="mx-auto px-4 pb-4 sm:pb-6 lg:pb-10">
                <!-- Global Filter (+ el de posición, si hay) -->
                <div class="mt-4 sm:mt-6 flex flex-wrap justify-center items-center gap-3">
                    <OptionToggle v-model="filterMode" :options="MATCH_SCOPE_OPTIONS" size="md" />
                    <button v-if="posFilterLabel" type="button" @click="posFilter = null"
                        class="btn btn-sm rounded-full dark:bg-base-100 bg-base-300 border-base-content/10 font-semibold gap-1.5"
                        aria-label="Quitar el filtro de posición">
                        Filtrando: {{ posFilterLabel }}
                        <svg class="size-3.5 opacity-60" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24" aria-hidden="true">
                            <path stroke-linecap="round" stroke-linejoin="round" d="M6 18 18 6M6 6l12 12" />
                        </svg>
                    </button>
                </div>

                <!-- Entran al cargar (load-in), no con el scroll: en móvil quedan abajo de la pantalla y la
                     entrada ligada al scroll se quedaba a medias si no bajabas -->
                <!-- KPIs: planos, con un icono relleno cada uno (sin tarjeta), como en la ficha de partido:
                     los tres principales grandes y el resto en una fila más discreta -->
                <div class="grid grid-cols-3 divide-x divide-base-content/10 mt-4 sm:mt-6 lg:mt-10">
                    <div v-for="(kpi, i) in mainKpis" :key="kpi.label" class="load-in flex flex-col items-center text-center px-2 py-1" :style="{ '--d': `${150 + i * 80}ms` }">
                        <svg class="hidden sm:block size-9 text-primary mb-1.5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true" v-html="KPI_ICONS[kpi.icon]"></svg>
                        <AnimatedNumber class="text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight leading-none" :class="kpi.class"
                            :value="kpi.value" :decimals="kpi.decimals ?? 0" :suffix="kpi.suffix ?? ''" />
                        <span class="mt-1.5 text-base-content/65 uppercase text-[0.6875rem] sm:text-xs font-black tracking-widest">{{ kpi.label }}</span>
                        <!-- Victorias / empates / derrotas -->
                        <div v-if="kpi.record" class="flex w-full max-w-36 h-1.5 rounded-full overflow-hidden bg-base-content/10 mt-1.5" aria-hidden="true">
                            <div class="bg-success" :style="{ flexGrow: kpi.record.wins }"></div>
                            <div class="bg-base-content/30" :style="{ flexGrow: kpi.record.ties }"></div>
                            <div class="bg-error" :style="{ flexGrow: kpi.record.losses }"></div>
                        </div>
                        <span v-if="kpi.sub" class="text-[0.6875rem] sm:text-xs text-base-content/65 font-medium mt-1 tabular-nums">{{ kpi.sub }}</span>
                    </div>
                </div>
                <!-- En el móvil, los cuatro en una sola fila compacta (icono, número y nombre corto, sin el
                     "por partido", que está en Estadísticas); desde sm, en fila con todo el detalle -->
                <div class="grid grid-cols-4 sm:flex sm:justify-evenly mt-4 pt-3 sm:mt-6 sm:pt-5 border-t border-base-content/10">
                    <div v-for="(kpi, i) in secondaryKpis" :key="kpi.label" class="load-in flex justify-center px-1 sm:px-2 min-w-0" :style="{ '--d': `${390 + i * 70}ms` }">
                        <!-- Contenido alineado a la izquierda pero centrado en su hueco: así la fila se ve centrada -->
                        <div class="flex flex-col sm:flex-row items-center gap-1 sm:gap-2.5 min-w-0 text-center sm:text-left">
                            <MvpIcon v-if="kpi.icon === 'mvp'" class="size-5 sm:size-6" />
                            <!-- Gol y asistencia: el balón y la bota de todo el detalle de partido -->
                            <GoalIcon v-else-if="kpi.icon === 'goals'" class="size-5 sm:size-6 shrink-0 text-base-content/65" />
                            <AssistIcon v-else-if="kpi.icon === 'assists'" class="size-5 sm:size-6 shrink-0 text-base-content/65" />
                            <span v-else-if="kpi.icon === 'red'" class="w-3.5 h-5 sm:w-4 sm:h-6 shrink-0 rounded-[3px] bg-error mx-1" aria-hidden="true"></span>
                            <svg v-else class="size-5 sm:size-6 shrink-0 text-base-content/65" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true" v-html="KPI_ICONS[kpi.icon]"></svg>
                            <span class="min-w-0 leading-tight flex flex-col-reverse sm:flex-col">
                                <span class="block text-base-content/65 uppercase text-[0.6875rem] font-black tracking-wider sm:tracking-widest truncate">
                                    <span class="sm:hidden" aria-hidden="true">{{ kpi.short ?? kpi.label }}</span><span class="sr-only sm:not-sr-only">{{ kpi.label }}</span>
                                </span>
                                <AnimatedNumber class="block text-lg sm:text-xl font-black" :value="kpi.value" />
                                <span v-if="kpi.sub" class="hidden sm:block text-[0.6875rem] text-base-content/65 font-medium tabular-nums">{{ kpi.sub }}</span>
                            </span>
                        </div>
                    </div>
                </div>
            </div>
        </section>

        <!-- Tab Navigation + Content (integrated block) -->
        <!-- En móvil, sin margen a los lados (como en el partido): las tarjetas van de borde a borde -->
        <section class="mx-auto sm:px-1 pt-4 sm:pt-8">
            <!-- Al bajar, la barra de pestañas se queda arriba (bajo el menú) con el jugador en pequeño -->
            <div ref="tabSentinel" class="h-px -mb-px" aria-hidden="true"></div>
            <!-- Mismo esquema que la barra de controles de la plantilla: la barra (--tabs-bg) un tono más marcado que
                 el bloque de debajo (.tab-body, base-200 al 50 % sobre el fondo de la página).
                 Sin pegar: opaca, la cabecera del bloque. Pegada (compacta): casi opaca (88 %) con desenfoque,
                 esquinas de abajo redondeadas y sombra, como una lámina que se solapa sobre el contenido -->
            <div ref="tabsBar" :style="{ marginBottom: `${tabsComp}px` }" class="tabs-bar sticky z-40 flex items-center gap-2 p-2 transition-[border-radius,background-color,box-shadow] duration-300
                    [--tabs-bg:color-mix(in_oklab,var(--color-base-200)_94%,var(--color-base-content))]
                    dark:[--tabs-bg:color-mix(in_oklab,var(--color-base-200)_92%,var(--color-base-content))]"
                :class="tabsStuck
                    ? (subBarActive
                        ? 'rounded-none bg-[color-mix(in_oklab,var(--tabs-bg)_var(--bar-alpha,88%),transparent)] backdrop-blur-md shadow-[inset_0_-1px_0_color-mix(in_oklab,var(--color-base-content)_20%,transparent)]'
                        : 'rounded-b-2xl bg-[color-mix(in_oklab,var(--tabs-bg)_var(--bar-alpha,88%),transparent)] backdrop-blur-md shadow-lg shadow-black/25')
                    : 'rounded-t-3xl bg-(--tabs-bg)'">
                <!-- Jugador (solo pegada) -->
                <button v-if="tabsStuck" type="button" @click="scrollToTop"
                    class="hidden sm:flex items-center gap-2 min-w-0 shrink pl-1 pr-2 text-left cursor-pointer rounded-xl hover:bg-base-content/5"
                    title="Volver arriba">
                    <LevelTile :src="playerImage" :look="look" class="w-9 h-10.5" />
                    <span class="min-w-0 hidden md:block">
                        <span class="block font-black text-sm leading-tight truncate max-w-40">{{ playerProfile.member.playerName }}</span>
                        <span class="block text-xs text-base-content/65 tabular-nums">{{ stickySummary }}</span>
                    </span>
                </button>

                <SegmentedTabs class="flex-1" :tabs="TABS" :model-value="activeTab" :compact="tabsStuck" @select="selectTab" />

                <!-- Filtro (solo pegada y con sitio) -->
                <div v-if="tabsStuck" class="hidden xl:block shrink-0">
                    <OptionToggle v-model="filterMode" :options="MATCH_SCOPE_OPTIONS" size="sm" />
                </div>
            </div>

            <!-- Tab Content (rounded bottom only, no gap) -->
            <!-- Alto mínimo de una pantalla: al cambiar de pestaña con la barra pegada, la página no encoge
                 mientras sale la anterior (si no, el navegador recorta el scroll y la barra se despega) -->
            <div class="tab-body rounded-b-2xl bg-[color-mix(in_oklab,var(--color-base-200)_50%,var(--color-base-100))] dark:bg-[color-mix(in_oklab,var(--color-base-200)_50%,var(--color-base-300))] py-2 sm:p-2 overflow-x-clip">
                <!-- La pestaña saliente se va a un lado y la entrante llega del otro -->
                <Transition name="tab-slide" mode="out-in">
                    <PlayerDetailStats
                        v-if="activeTab === 'stats'"
                        key="stats"
                        :profile="playerProfile"
                        :stats="activeStats"
                        :matches="playerMatches"
                        :currentFilter="filterMode"
                        :positionFilter="posFilter"
                    />
                    <PlayerDetailProgression
                        v-else-if="activeTab === 'form'"
                        key="form"
                        :player="playerProfile"
                        :stats="activeStats"
                        :matches="playerMatches"
                        :currentFilter="filterMode"
                        :positionFilter="posFilter"
                    />
                    <PlayerChemistry v-else-if="activeTab === 'chemistry'" key="chemistry" :player-id="playerProfile.member.playerId" :player-name="playerProfile.member.playerName" :matches="playerMatches" :current-filter="filterMode" />
                    <PlayerDetailAchievements v-else-if="activeTab === 'achievements'" key="achievements" :profile="playerProfile" />
                    <PlayerDetailCompare v-else key="compare" :profile="playerProfile" :matches="playerMatches" :current-filter="filterMode" />
                </Transition>
            </div>
        </section>
    </div>

    <!-- Loading State -->
    <PlayerDetailSkeleton v-else-if="isloading" />

    <!-- Error State -->
    <div class="flex flex-col h-full overflow-hidden" v-else>
        <nav class="breadcrumbs text-sm text-base-content/65" aria-label="Migas de pan">
            <ul>
                <li><a href="/" class="hover:text-primary">Inicio</a></li>
                <li><a href="/plantilla" class="hover:text-primary">Plantilla</a></li>
            </ul>
        </nav>
        <EmptyState illustration="/illustrations/bugfixingsvg.svg" title="No se ha podido encontrar al jugador" text="Puede que no haya jugado nunca con el club o que el enlace esté mal.">
            <a href="/plantilla" class="btn btn-primary rounded-xl">Ver la plantilla</a>
        </EmptyState>
    </div>
</template>

<script setup lang="ts">
import { reducedMotion } from "@/lib/fx"
    import MvpIcon from "@/components/ui/MvpIcon.vue"
    import GoalIcon from "@/components/ui/GoalIcon.vue"
    import AssistIcon from "@/components/ui/AssistIcon.vue"
    import { KPI_ICONS, type KpiIcon } from "@/lib/kpiIcons"
    import { ref, computed, defineAsyncComponent, onBeforeMount, onMounted, onBeforeUnmount, watch, nextTick } from "vue";
    import PlayerProfileService from "@/services/PlayerProfileService";
    import { useMatches } from "@/composables/useMatches";
    import { useAverages } from "@/composables/useAverages";
    import PlayerStatsEntity from "@/model/PlayerStatsEntity";
    import OptionToggle from "@/components/ui/OptionToggle.vue";
    import AnimatedNumber from "@/components/ui/AnimatedNumber.vue";
    import LinkIcon from "@/icons/link.svg?component";
    import { useAuth } from "@/composables/useAuth";
    import { accountsUrl, editProfileUrl } from "@/lib/accounts";
    import { MATCH_SCOPE_OPTIONS, type MatchScope } from "@/lib/matchScope";
    import { Position, translatePosition } from "@/i18n/translations";
    import { getQueryParam, setQueryParams, shareUrls } from "@/lib/query";
    import { playerImage as memberImage, onPlayerImageError } from "@/lib/playerImage";
    import SegmentedTabs from "@/components/ui/SegmentedTabs.vue";
    import { staticVtName } from "@/lib/vtHandoff";
    import { playerPhotoName } from "@/lib/playerPhotoTransition";
    import { useMembers } from "@/composables/useMembers";
    import { onLiveEvent } from "@/composables/useLiveEvents";
    import { spreadLoad } from "@/composables/cachedResource";
    import LiveViewers from "@/components/ui/LiveViewers.vue";
    import { CLUB } from "@/config/club";
    import { authApi } from "@/lib/api";
    import type { IPublicUser } from "@trueno-proclub-services/shared";

    // Subcomponents
    import PlayerDetailStats from "./PlayerDetailStats.vue";
    // Segunda barra pegada debajo (controles de Estadísticas, "vs" del Comparador): la de pestañas se une a ella
    import { subBarActive } from "@/composables/useStickySubBar";
    import PlayerDetailSkeleton from "./PlayerDetailSkeleton.vue";
    import { navTop, navTopFor } from '@/lib/navOffset'
    import EmptyState from "@/components/ui/EmptyState.vue"
    import LevelBadge from "@/components/levels/LevelBadge.vue"
    import { useRanking } from "@/composables/useRanking"
    import { backgroundUrl } from "@trueno-proclub-services/shared"
    import LevelEdge from "@/components/levels/LevelEdge.vue"
    import LevelTile from "@/components/levels/LevelTile.vue"
    import PlayerTitle from "@/components/levels/PlayerTitle.vue"
    import ShareButton from "@/components/ui/ShareButton.vue"

    // El resto de pestañas van en su propio archivo: no retrasan la primera. Se bajan al abrirlas o, si no,
    // en cuanto el navegador está libre con la ficha ya pintada (así al pulsarlas salen al momento)
    const TAB_LOADERS = {
        form: () => import("./PlayerDetailProgression.vue"),
        chemistry: () => import("./PlayerChemistry.vue"),
        achievements: () => import("./PlayerDetailAchievements.vue"),
        compare: () => import("./PlayerDetailCompare.vue"),
    }
    const PlayerDetailProgression = defineAsyncComponent(TAB_LOADERS.form)
    const PlayerChemistry = defineAsyncComponent(TAB_LOADERS.chemistry)
    const PlayerDetailAchievements = defineAsyncComponent(TAB_LOADERS.achievements)
    const PlayerDetailCompare = defineAsyncComponent(TAB_LOADERS.compare)
    const prefetchTabs = () => { for (const load of Object.values(TAB_LOADERS)) load().catch(() => { /* se reintenta al abrirla */ }) }

    // /jugador?id=<playerId>&tab=stats|form|chemistry|achievements|compare&tipo=official|friendly
    const playerId = getQueryParam("id")

    const playerProfileService = new PlayerProfileService(playerId)
    const playerProfile = playerProfileService.getData()

    const playerMatchesResource = useMatches().playerMatches(playerId)
    const playerMatches = playerMatchesResource.data

    // La página espera a su ficha; los partidos y las medias llegan aparte
    const isloading = playerProfileService.isloading
    const hasError = playerProfileService.getHasError()

    // State
    /** Oficiales / amistosos; va en la URL (`tipo`, como en la plantilla) para que un enlace enseñe los mismos números */
    const SCOPES: readonly MatchScope[] = ['official', 'all', 'friendly']
    const filterMode = ref<MatchScope>(SCOPES.find((s) => s === getQueryParam('tipo')) ?? 'all')
    watch(filterMode, (scope) => setQueryParams({ tipo: scope === 'all' ? null : scope }))
    
    let defaultTab = 'stats'
    if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search)
        const t = params.get('tab')
        if (t && ['stats', 'form', 'chemistry', 'achievements', 'compare'].includes(t)) {
            defaultTab = t
        }
    }
    const activeTab = ref(defaultTab)

    const TABS = [
        { key: 'stats', label: 'Estadísticas', short: 'Stats', icon: 'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z' },
        { key: 'form', label: 'Forma', short: 'Forma', icon: 'M13 7h8m0 0v8m0-8l-8 8-4-4-6 6' },
        { key: 'chemistry', label: 'Química', short: 'Química', icon: 'M9.75 3.104v5.714a2.25 2.25 0 0 1-.659 1.591L5 14.5M9.75 3.104c-.251.023-.501.05-.75.082m.75-.082a24.301 24.301 0 0 1 4.5 0m0 0v5.714c0 .597.237 1.17.659 1.591L19.8 15.3M14.25 3.104c.251.023.501.05.75.082M19.8 15.3l-1.57.393A9.065 9.065 0 0 1 12 15a9.065 9.065 0 0 0-6.23-.693L5 14.5m14.8.8 1.402 1.402c1.232 1.232.65 3.318-1.067 3.611A48.309 48.309 0 0 1 12 21c-2.773 0-5.491-.235-8.135-.687-1.718-.293-2.3-2.379-1.067-3.61L5 14.5' },
        { key: 'achievements', label: 'Logros', short: 'Logros', icon: 'M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z' },
        { key: 'compare', label: 'Comparador', short: 'Comparar', icon: 'M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4' },
    ] as const

    // ── Barra de pestañas pegada arriba al bajar ──
    const tabSentinel = ref<HTMLElement | null>(null)
    /** true cuando la barra ya está pegada bajo el menú */
    const tabsStuck = ref(false)
    /** Alto del menú de arriba (también sticky): la barra se pega justo debajo */
    let navH = 64
    const measureNav = () => {
        navH = document.querySelector<HTMLElement>('nav.navbar')?.offsetHeight ?? 64
        document.documentElement.style.setProperty('--nav-h', `${navH}px`)
    }
    const smooth = (): ScrollBehavior => (reducedMotion() ? 'auto' : 'smooth')

    // El marcador está justo encima de la barra: cuando pasa por debajo del menú, la barra está pegada.
    // Con un scroll pasivo (una sola medida) en vez de IntersectionObserver: este no avisa del todo
    // bien con saltos de scroll grandes ni con la página en segundo plano
    const updateStuck = () => {
        const el = tabSentinel.value
        tabsStuck.value = !!el && el.getBoundingClientRect().top < navTop() - 0.5
    }
    const onResize = () => { measureNav(); updateStuck(); fullTabsH = 0 }

    // Alto de la barra de pestañas (--tabs-h): lo que se pega debajo (los controles de Estadísticas) se acopla a ella
    const tabsBar = ref<HTMLElement | null>(null)
    const tabsComp = ref(0)
    let fullTabsH = 0
    watch(tabsStuck, () => { const el = tabsBar.value; if (el) tabsComp.value = Math.max(0, fullTabsH - el.offsetHeight) })
    let tabsRO: ResizeObserver | null = null
    watch(tabsBar, (el) => {
        tabsRO?.disconnect()
        if (!el) return
        tabsRO = new ResizeObserver(() => {
            const h = el.offsetHeight
            document.documentElement.style.setProperty("--tabs-h", `${h}px`)
            // Al pegarse, la barra se compacta: se compensa con margen la diferencia con su alto normal,
            // en cada frame del cambio, para que el contenido de debajo no pegue un salto
            if (!tabsStuck.value) fullTabsH = Math.max(fullTabsH, h)
            tabsComp.value = Math.max(0, fullTabsH - h)
        })
        tabsRO.observe(el)
    })
    onBeforeUnmount(() => tabsRO?.disconnect())
    watch(tabSentinel, (el) => {
        if (!el) return
        measureNav()
        updateStuck()
    })
    onMounted(() => {
        window.addEventListener('scroll', updateStuck, { passive: true })
        window.addEventListener('resize', onResize, { passive: true })
    })
    onBeforeUnmount(() => {
        window.removeEventListener('scroll', updateStuck)
        window.removeEventListener('resize', onResize)
    })

    /** Con la barra pegada, al cambiar de pestaña se sube al principio de la pestaña */
    function selectTab(key: string) {
        const wasStuck = tabsStuck.value
        activeTab.value = key
        if (!wasStuck || !tabSentinel.value) return
        nextTick(() => {
            // 1px más abajo: así sigue pegada (compacta) y no da el salto a la grande al llegar
            const y = tabSentinel.value!.getBoundingClientRect().top + window.scrollY
            const top = y - navTopFor(y - navH) + 1
            window.scrollTo({ top, behavior: smooth() })
        })
    }
    const scrollToTop = () => window.scrollTo({ top: 0, behavior: smooth() })

    // La pestaña va en la URL. setQueryParams conserva history.state: con replaceState(null) se borraba
    // el estado del ClientRouter de Astro y luego el botón de atrás no hacía nada en esa entrada
    // (el logro marcado, `logro`, y el compañero de la Química, `con`, son de su pestaña: al cambiar se quitan)
    watch(activeTab, (newTab) => setQueryParams({ tab: newTab, logro: null, con: null }))
    const posFilter = ref<Position | null>(null)

    function handlePosFilter(position: Position) {
        if (posFilter.value === position) {
            posFilter.value = null 
        } else {
            posFilter.value = position
        }
    }
    /** Nombre de la posición por la que se filtra (para el chip de "Filtrando") */
    const posFilterLabel = computed(() => {
        if (posFilter.value === null) return ''
        const name = Object.keys(Position).find(k => Position[k as keyof typeof Position] === posFilter.value)
        return name ? translatePosition(name) : ''
    })

    const fetchData = async () => {
        if (!playerId) {
            playerProfileService.status.value = 400
            playerProfileService.isloading.value = false
            return
        }
        await Promise.all([playerProfileService.fetch(), playerMatchesResource.load(), useAverages().load(), useMembers().load()])
    }

    onBeforeMount(async () => {
        await fetchData()
        if ("requestIdleCallback" in window) requestIdleCallback(prefetchTabs, { timeout: 4000 })
        else setTimeout(prefetchTabs, 1500)
    })

    // En directo: si juega un partido (o sale un TOTW) mientras se mira su ficha, se pone al día sola,
    // sin esqueleto. Sus partidos, las medias y los miembros los recarga refreshLiveData (LiveToasts)
    let offLive: (() => void) | null = null
    onMounted(() => {
        offLive = onLiveEvent((e) => {
            if (!playerId || e.club !== CLUB.id || playerProfileService.status.value !== 200) return
            const played = e.type === "match.new" && e.match.players.some((p) => p.playerId === playerId)
            // Repartido en el tiempo: el evento llega a todos a la vez
            if (played) spreadLoad(() => playerProfileService.fetch(true))
            else if (e.type === "totw.new") spreadLoad(() => playerProfileService.fetch(true))
        })
    })
    onBeforeUnmount(() => offLive?.())

    const playerImage = computed(() => memberImage(playerProfile.value?.member))
    const handleImageError = onPlayerImageError

    // Cuenta vinculada al jugador (nombre / avatar de Twitch), si la hay
    const linkedUser = ref<IPublicUser | null>(null)
    // El nivel, por sus CasePuntos (sin ellos, no sale)
    const { pointsOf, lookOf, load: loadRanking } = useRanking()
    const levelPoints = computed(() => pointsOf(playerId))
    /** Su marco, su fondo y su título */
    const look = computed(() => lookOf(playerId))
    onMounted(() => loadRanking())
    watch(playerProfile, async (p) => {
        linkedUser.value = null
        const userId = p?.member?.userId
        if (!userId) return
        try {
            linkedUser.value = (await authApi.publicUsers([userId]))[0] ?? null
        } catch (e) {
            console.warn("[PlayerDetail] linked user unavailable", e)
        }
    })

    // "¿Eres tú? Vincula tu cuenta": en jugadores sin cuenta, para quien no ha entrado o aún no tiene jugador
    const { isLoggedIn, isPending: authPending, myPlayerId, myMemberLoaded } = useAuth()
    const claimHref = accountsUrl("mi-jugador")
    const showClaimHint = computed(() =>
        !!playerProfile.value && !playerProfile.value.member.userId && !authPending.value &&
        (!isLoggedIn.value || (myMemberLoaded.value && !myPlayerId.value)))

    const filteredStats = computed(() => {
        const { official, friendly } = playerProfile.value.stats

        if (filterMode.value === 'official') return official
        if (filterMode.value === 'friendly') return friendly

        return [...official, ...friendly]
    })

    const activeStats = computed(() => {
        if (!playerProfile.value) return {} as PlayerStatsEntity
        const { official, friendly } = playerProfile.value.stats

        if (filterMode.value === 'official') {
            return PlayerStatsEntity.aggregate(official.filter(stats => posFilter.value === null ||
                    Position[stats.position] === posFilter.value))
        }
        if (filterMode.value === 'friendly') {
            return PlayerStatsEntity.aggregate(friendly.filter(stats => posFilter.value === null ||
                    Position[stats.position] === posFilter.value))
        }

        return PlayerStatsEntity.aggregate(
            [...official, ...friendly].filter(
                stats =>
                    posFilter.value === null ||
                    Position[stats.position] === posFilter.value
            )
        )
    })

    // Alta en el club (createdAt del miembro) y último partido (lastSeenAt en segundos)
    const fmtMonth = (d?: Date | string | number | null) => {
        if (!d) return ""
        const date = typeof d === "number" ? new Date(d * 1000) : new Date(d)
        return isNaN(date.getTime()) ? "" : date.toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" })
    }
    const memberSince = computed(() => fmtMonth(playerProfile.value?.member.createdAt))

    // Último partido como "hace 2 días" (la fecha exacta, en el title)
    const relativeFormat = new Intl.RelativeTimeFormat("es-ES", { numeric: "auto" })
    const lastSeen = computed(() => {
        const seconds = playerProfile.value?.member.lastSeenAt
        if (!seconds) return null
        const days = Math.floor((Date.now() / 1000 - seconds) / 86400)
        const relative = days < 1 ? "hoy"
            : days < 30 ? relativeFormat.format(-days, "day")
            : days < 365 ? relativeFormat.format(-Math.floor(days / 30), "month")
            : relativeFormat.format(-Math.floor(days / 365), "year")
        return { relative, exact: fmtMonth(seconds) }
    })

    const topPositions = computed(() => {
        const stats = filteredStats.value

        if (!stats.length) return []

        const positionMap: Record<string, number> = {}

        for (const stat of stats) {
            positionMap[stat.position] ??= 0
            positionMap[stat.position] += stat.gamesPlayed
        }

        const total = Object.values(positionMap)
            .reduce((a, b) => a + b, 0)

        return Object.entries(positionMap)
            .sort(([, a], [, b]) => b - a)
            .map(([pos, count]) => ({
                name: pos,
                percentage: Math.round((count / total) * 100)
            }))
    })

    // ── KPIs ──
    const number = (n: number, decimals = 0) => n.toLocaleString("es-ES", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
    const perMatch = (n: number) => {
        const played = activeStats.value.gamesPlayed ?? 0
        return played ? `${number(n / played, 1)} / p` : ""
    }
    /** Color de la valoración media: verde si es buena, rojo si es floja */
    const ratingClass = (r: number) => (r >= 8 ? "text-success" : r > 0 && r < 6.5 ? "text-error" : "")
    /** La valoración media para el fondo de la cabecera ("7,4"); nada si no ha jugado */
    const bannerRating = computed(() => {
        const s = activeStats.value
        return s.gamesPlayed ? (s.ratingAve ?? 0).toLocaleString("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : ""
    })

    interface MainKpi {
        label: string
        value: number | string
        decimals?: number
        suffix?: string
        class?: string
        sub?: string
        record?: { wins: number; ties: number; losses: number }
        icon: KpiIcon
    }

    const mainKpis = computed<MainKpi[]>(() => {
        const s = activeStats.value
        const played = s.gamesPlayed ?? 0
        // Sin partidos no hay media ni porcentaje: un guion en vez de un 0
        if (!played) return [{ label: 'Partidos', value: 0, icon: 'games' }, { label: 'Valoración', value: '—', icon: 'rating' }, { label: 'Victorias', value: '—', icon: 'wins' }]
        return [
            { label: 'Partidos', icon: 'games', value: played, sub: `${number(s.minutesPlayed ?? 0)} min` },
            { label: 'Valoración', icon: 'rating', value: s.ratingAve ?? 0, decimals: 1, class: ratingClass(s.ratingAve ?? 0), sub: 'media' },
            {
                label: 'Victorias', icon: 'wins', value: s.winRate ?? 0, suffix: '%',
                record: { wins: s.wins ?? 0, ties: s.ties ?? 0, losses: s.losses ?? 0 },
                sub: `${s.wins ?? 0} V · ${s.ties ?? 0} E · ${s.losses ?? 0} D`,
            },
        ]
    })

    const secondaryKpis = computed<{ label: string; short?: string; icon: string; value: number; sub?: string }[]>(() => {
        const s = activeStats.value
        return [
            { label: 'Goles', icon: 'goals', value: s.goals ?? 0, sub: perMatch(s.goals ?? 0) },
            { label: 'Asistencias', short: 'Asist.', icon: 'assists', value: s.assists ?? 0, sub: perMatch(s.assists ?? 0) },
            { label: 'MVP', value: s.manOfTheMatch ?? 0, icon: 'mvp' },
            { label: 'Rojas', value: s.redCards ?? 0, icon: 'red' },
        ]
    })

    /** "8,6 · 11 partidos" para la barra pegada */
    const stickySummary = computed(() => {
        const s = activeStats.value
        const played = s.gamesPlayed ?? 0
        return played ? `${number(s.ratingAve ?? 0, 1)} · ${played} ${played === 1 ? 'partido' : 'partidos'}` : 'Sin partidos'
    })
</script>

<style scoped>
    /* Banda de la cabecera: el fondo de las cartas de la plantilla, pero oscura en los dos temas
       (el texto va en blanco) */
    .tab-active {
        transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
    }
    /* Justo bajo el menú de arriba, que también es sticky (su alto lo pone el script en --nav-h) */
    .tabs-bar {
        top: var(--nav-top, 4rem);
        /* El menú se esconde al bajar en móvil (--nav-top pasa a 0): la barra sube con él */
        transition: top 0.3s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .tab-body {
        min-height: calc(100svh - var(--nav-h, 4rem));
    }
</style>
