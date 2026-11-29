<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useAuth } from '@/composables/useAuth';
import { translateRole } from '@/i18n/translations';
import { routes } from '@/lib/query';
import { CLUB } from '@/config/club';
import { accountsAdminUrl, accountsLoginUrl, accountsUrl } from '@/lib/accounts';
import OptionToggle, { type ToggleOption } from '@/components/ui/OptionToggle.vue';
import { ACHIEVEMENT_RARITY_LABELS, achievementIcon } from '@trueno-proclub-services/shared';
import { useMyAchievements, type MyAchievement } from '@/composables/useMyAchievements';
import type { EndedStreak, Streak } from '@/lib/myStreaks';
import BellStreaks from './BellStreaks.vue';

import ChevronDown from '@/icons/chevron-down.svg?component';
import UserRound from '@/icons/user-circle.svg?component';
import SettingsIcon from '@/icons/settings.svg?component';
import LogOut from '@/icons/signout.svg?component';
import LogIn from '@/icons/signin.svg?component';
import Shield from '@/icons/shield-check.svg?component';
import LinkIcon from '@/icons/link.svg?component';
import SunIcon from '@/icons/sun.svg?component';
import MonitorIcon from '@/icons/monitor.svg?component';
import MoonIcon from '@/icons/moon.svg?component';
import BellIcon from '@/icons/bell.svg?component';

const { isLoggedIn, isPending, user, logout, isAdmin, myMember, myPlayerId, myMemberLoaded, loadMyMember } = useAuth();

// Jugador de la cuenta: con él, "Mi jugador" lleva a su ficha aquí; vinculado pero sin partidos en este
// club, el botón sale desactivado; sin vincular, lleva a accounts para pedirlo
watch(isLoggedIn, (logged) => { if (logged) loadMyMember(); }, { immediate: true });
const linkedElsewhere = computed(() => !myMember.value && !!myPlayerId.value);

// Campana (a la izquierda de la pastilla, con su propio menú): tus rachas, las del equipo y tus logros
// en este club, según lo que hayas elegido en tu cuenta (accounts › Notificaciones). Un número con lo
// que no has visto; al abrirla cuenta como visto, pero lo nuevo sigue marcado mientras está abierta
const {
  list: myAchievements, streaks: myStreaks, ended: endedStreaks, teamStreaks, teamEnded, prefs,
  unread: newAchievements, seenAt: achievementsSeenAt, markSeen, isNewStreak, isNewEnded,
} = useMyAchievements();
const notifyHref = accountsUrl('notificaciones');
const isNewRun = (s: Streak) => isNewStreak(s, newAfter.value);
const isNewEnd = (s: EndedStreak) => isNewEnded(s, newAfter.value);
const newAfter = ref(0);
const recentAchievements = computed(() => myAchievements.value.slice(0, 6));
// Sale si hay algo que enseñar según tus ajustes: lo tuyo (con jugador en este club) o lo del equipo
// Sin sesión también sale, pero al abrirla cuenta lo que te avisaría con cuenta y lleva a crearla
const showBell = computed(() => !isLoggedIn.value || (
  (!!myMember.value && (prefs.value.notifyAchievements || prefs.value.notifyStreaks)) || prefs.value.notifyTeamStreaks));
/** Filas de rachas antes de los logros (para la cascada al abrir) */
const streakRows = computed(() => myStreaks.value.length + endedStreaks.value.length + teamStreaks.value.length + teamEnded.value.length);
const nothing = computed(() => !recentAchievements.value.length && !myStreaks.value.length && !endedStreaks.value.length && !teamStreaks.value.length && !teamEnded.value.length);
const isNew = (a: MyAchievement) => a.at > newAfter.value;
function onOpen() {
  newAfter.value = achievementsSeenAt.value;
  if (newAchievements.value) markSeen();
}
watch(achievementsSeenAt, (v, old) => { if (!old) newAfter.value = v; }, { immediate: true });
const RARITY_ICON = {
  common: 'bg-base-300 text-base-content',
  rare: 'bg-sky-500/20 text-sky-700 dark:text-sky-300',
  epic: 'bg-violet-500/25 text-violet-700 dark:text-violet-200',
  legendary: 'bg-amber-400/30 text-amber-700 dark:text-amber-200',
} as const;
const RARITY_TEXT = {
  common: 'text-base-content/60',
  rare: 'text-sky-700 dark:text-sky-300',
  epic: 'text-violet-700 dark:text-violet-300',
  legendary: 'text-amber-700 dark:text-amber-300',
} as const;
const ago = (at: number) => {
  const d = Math.floor((Date.now() - at) / 86_400_000);
  if (d < 1) return 'hoy';
  if (d === 1) return 'ayer';
  if (d < 30) return `hace ${d} días`;
  return new Date(at).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
};

// Login y ajustes en accounts.casemuro.stream (comunes a todos los clubes). Al loguearse se vuelve aquí.
const loginHref = ref(accountsLoginUrl(CLUB.siteUrl));
const settingsHref = accountsUrl();
const linkPlayerHref = accountsUrl('mi-jugador');
const adminHref = accountsAdminUrl();
const refreshLoginHref = () => { loginHref.value = accountsLoginUrl(window.location.href); };

// Tema: es lo único de ajustes que se queda en la web de cada club
type ThemeChoice = 'light' | 'dark' | 'system';
const THEME_OPTIONS: ToggleOption<ThemeChoice>[] = [
  { value: 'light', label: 'Tema claro', icon: SunIcon, iconOnly: true },
  { value: 'system', label: 'Tema del sistema', icon: MonitorIcon, iconOnly: true },
  { value: 'dark', label: 'Tema oscuro', icon: MoonIcon, iconOnly: true },
];
const currentTheme = ref<ThemeChoice>('system');
const setTheme = (theme: ThemeChoice) => {
  currentTheme.value = theme;
  localStorage.setItem('theme', theme);
  const isDark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
};

// Pastilla de la cuenta: blanca sobre una nav del color del club (City) y del color del club sobre una
// nav con el fondo del tema (United, headerStyle "base"), para que destaque en las dos
const brandPill = CLUB.headerStyle === 'base';
const pillClass = brandPill
  ? 'bg-primary text-primary-content hover:bg-primary/85'
  : 'bg-white text-black hover:bg-gray-100';
// Con campana, la pastilla es el envoltorio (color y sombra) y cada mitad es un botón transparente
const pillWrapClass = brandPill ? 'bg-primary text-primary-content' : 'bg-white text-black';
// (el color va en cada botón: .btn pone el suyo y no hereda el del envoltorio)
const halfClass = brandPill ? 'bg-transparent text-primary-content hover:bg-black/10' : 'bg-transparent text-black hover:bg-black/5';
const pillPendingClass = brandPill ? 'bg-primary/80' : 'bg-white/90';

// El dropdown de DaisyUI se abre por foco: quitándolo se cierra
const closeDropdown = () => {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
};

onMounted(() => {
  const stored = localStorage.getItem('theme');
  currentTheme.value = stored === 'light' || stored === 'dark' ? stored : 'system';
  refreshLoginHref();
  document.addEventListener('astro:after-swap', closeDropdown);
  document.addEventListener('astro:after-swap', refreshLoginHref);
});
onUnmounted(() => {
  document.removeEventListener('astro:after-swap', closeDropdown);
  document.removeEventListener('astro:after-swap', refreshLoginHref);
});
</script>

<template>
  <!-- Una pastilla: campana | cuenta (dos botones con su menú cada uno). Sin campana, solo la cuenta -->
  <div class="flex items-center rounded-full" :class="showBell && !isPending ? ['shadow-md', pillWrapClass] : ''">
  <div v-if="showBell && !isPending" class="dropdown dropdown-end">
    <div tabindex="0" role="button" class="bell-btn btn btn-sm h-9 border-none shadow-none rounded-l-full rounded-r-none pl-3 pr-3" :class="halfClass"
      :aria-label="newAchievements ? `Notificaciones: ${newAchievements} ${newAchievements === 1 ? 'novedad' : 'novedades'}` : 'Notificaciones'"
      :title="newAchievements ? `${newAchievements} ${newAchievements === 1 ? 'novedad' : 'novedades'}` : 'Notificaciones'" @focus="onOpen">
      <span class="relative">
        <BellIcon class="bell-icon size-5" :class="newAchievements ? 'bell-ring' : 'opacity-80'" />
        <!-- El número: entra con un salto (y otra vez cada vez que cambia) y con un halo que late -->
        <Transition name="bell-badge">
          <span v-if="newAchievements" :key="newAchievements" class="absolute -top-1.5 -right-2" aria-hidden="true">
            <span class="bell-halo absolute inset-0 rounded-full bg-warning"></span>
            <span class="relative badge badge-warning badge-xs h-4 min-w-4 px-1 text-[0.6rem] font-black ring-2"
              :class="brandPill ? 'ring-primary' : 'ring-white'">{{ newAchievements > 9 ? '9+' : newAchievements }}</span>
          </span>
        </Transition>
      </span>
    </div>
    <div tabindex="0" class="dropdown-content z-50 mt-3 w-80 max-w-[calc(100vw-1.5rem)] rounded-box border border-base-300 bg-base-200 text-base-content p-2 shadow-xl">
      <!-- Sin cuenta: qué te avisaría y el botón para crearla -->
      <template v-if="!isLoggedIn">
        <p class="bell-item font-bold px-2 pt-1 flex items-center gap-2" style="--i: 0"><BellIcon class="bell-title-icon size-4 text-warning" aria-hidden="true" />Entérate de todo al momento</p>
        <p class="px-2 pt-1 text-xs text-base-content/70">Con tu cuenta, esta campana te avisa de:</p>
        <ul class="flex flex-col gap-2 px-2 py-3 text-sm">
          <li class="bell-item flex items-start gap-2.5" style="--i: 1"><span class="mt-1.5 size-1.5 shrink-0 rounded-full bg-orange-500" aria-hidden="true"></span>Las rachas de {{ CLUB.name }}: victorias seguidas, partidos sin perder… y cuándo se cortan.</li>
          <li class="bell-item flex items-start gap-2.5" style="--i: 2"><span class="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true"></span>Si juegas en el club, tus rachas: marcando, con gol o asistencia, MVP…</li>
          <li class="bell-item flex items-start gap-2.5" style="--i: 3"><span class="mt-1.5 size-1.5 shrink-0 rounded-full bg-amber-400" aria-hidden="true"></span>Cada logro que consigas, en cuanto lo consigas.</li>
        </ul>
        <a :href="loginHref" @click="closeDropdown" class="bell-item bell-cta btn btn-primary btn-sm w-full gap-2 relative overflow-hidden" style="--i: 4">
          <LogIn class="size-4" /> Entrar con Twitch
        </a>
        <p class="px-2 pt-2 text-center text-[11px] text-base-content/60">Gratis, con tu cuenta de Twitch y en un momento.</p>
      </template>
      <template v-else>
      <BellStreaks v-if="myMember" title="Tus rachas" :streaks="myStreaks" :ended="endedStreaks"
        :href="routes.player(myMember.playerId, 'form')" :is-new="isNewRun" :is-new-end="isNewEnd" @navigate="closeDropdown" />
      <BellStreaks :title="`Rachas de ${CLUB.name}`" :streaks="teamStreaks" :ended="teamEnded" :start="myStreaks.length + endedStreaks.length"
        href="/partidos" :is-new="isNewRun" :is-new-end="isNewEnd" @navigate="closeDropdown" />
      <!-- Tus logros -->
      <template v-if="myMember && prefs.notifyAchievements">
        <div class="flex items-center justify-between px-2 pt-1 pb-2"
          :class="myStreaks.length || endedStreaks.length || teamStreaks.length || teamEnded.length ? 'border-t border-base-content/10 pt-3' : ''">
          <span class="font-bold">Tus logros</span>
          <span v-if="recentAchievements.some(isNew)" class="badge badge-warning badge-sm font-bold">Nuevos</span>
        </div>
        <p v-if="!recentAchievements.length" class="px-2 py-4 text-center text-sm text-base-content/70">
          Aún no tienes logros en {{ CLUB.name }}. Aquí saldrán según los consigas.
        </p>
        <ul v-else class="menu w-full p-0 gap-1">
          <li v-for="(a, i) in recentAchievements" :key="a.id" class="bell-item" :style="{ '--i': streakRows + i + 1 }">
            <a :href="routes.player(myMember.playerId, 'achievements')" @click="closeDropdown"
              class="bell-row flex items-center gap-3 px-2 py-1.5" :class="isNew(a) ? 'bg-warning/10' : ''">
              <span class="bell-ico grid place-items-center size-8 shrink-0 rounded-lg" :class="[RARITY_ICON[a.rarity], a.rarity === 'legendary' ? 'bell-legend' : '']">
                <svg v-if="a.def" class="size-4.5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true" v-html="achievementIcon(a.def).solid"></svg>
              </span>
              <span class="flex-1 min-w-0 leading-tight">
                <span class="block text-sm font-semibold truncate">{{ a.name }}<span v-if="a.reached"> · {{ a.reached }}</span></span>
                <span class="block text-[11px] text-base-content/60">
                  <span :class="RARITY_TEXT[a.rarity]">{{ ACHIEVEMENT_RARITY_LABELS[a.rarity] }}</span> · +{{ a.points }} pts · {{ ago(a.at) }}
                </span>
              </span>
              <span v-if="isNew(a)" class="bell-dot size-2 shrink-0 rounded-full bg-warning" aria-label="Nuevo"></span>
            </a>
          </li>
        </ul>
        <a :href="routes.player(myMember.playerId, 'achievements')" @click="closeDropdown" class="btn btn-ghost btn-sm w-full mt-1 text-xs">
          Ver todos mis logros
        </a>
      </template>
      <p v-else-if="nothing" class="px-2 py-6 text-center text-sm text-base-content/70">Nada en marcha ahora mismo.</p>
      <!-- Qué sale aquí: en tu cuenta -->
      <a :href="notifyHref" @click="closeDropdown" class="flex items-center justify-center gap-1.5 mt-1 pt-2 border-t border-base-content/10 text-xs text-base-content/60 hover:text-base-content">
        <SettingsIcon class="size-3.5" /> Elegir qué me avisa
      </a>
      </template>
    </div>
  </div>
  <!-- Separador vertical -->
  <span v-if="showBell && !isPending" class="w-px h-5 bg-current opacity-20" aria-hidden="true"></span>
  <div class="dropdown dropdown-end">
    <!-- Cargando sesión -->
    <div v-if="isPending" class="btn btn-sm h-9 rounded-full border-none px-2 cursor-default" :class="pillPendingClass">
      <div class="skeleton size-7 rounded-full shrink-0 bg-base-300"></div>
      <div class="skeleton hidden sm:block h-3 w-16 bg-base-300"></div>
      <ChevronDown class="size-4 opacity-30" :class="brandPill ? 'text-primary-content' : 'text-black'" />
    </div>

    <template v-else>
      <div
        tabindex="0"
        role="button"
        class="btn btn-sm h-9 border-none px-2 sm:pr-3 gap-2"
        :class="showBell ? ['rounded-r-full rounded-l-none shadow-none pl-2', halfClass] : ['rounded-full shadow-md', pillClass]"
        aria-label="Mi cuenta"
      >
        <div class="avatar">
          <div v-if="isLoggedIn && user?.image" class="size-7 rounded-full">
            <img :src="user.image" :alt="user.name || 'Usuario'" />
          </div>
          <UserRound v-else class="size-7 opacity-80" />
        </div>
        <span class="hidden sm:inline font-semibold text-sm max-w-32 truncate">
          {{ isLoggedIn ? user?.name : 'Inicia Sesión' }}
        </span>
        <ChevronDown class="size-4 opacity-70" />
      </div>

      <ul tabindex="0" class="dropdown-content menu mt-3 w-64 rounded-box border border-base-300 bg-base-200 text-base-content p-2 shadow-xl gap-1">
        <template v-if="isLoggedIn">
          <li class="menu-title cursor-default pointer-events-none my-1 flex flex-col items-center text-center">
            <span class="font-semibold text-base leading-tight text-base-content">{{ user?.name }}</span>
            <span class="mt-1 badge badge-primary badge-sm uppercase text-[10px] font-bold">{{ user?.role ? translateRole(user.role) : 'Visitante' }}</span>
          </li>

          <li>
            <a :href="settingsHref" @click="closeDropdown" class="btn btn-ghost justify-start gap-3">
              <SettingsIcon class="size-5" />
              Mi cuenta
            </a>
          </li>

          <li v-if="isAdmin">
            <a :href="adminHref" @click="closeDropdown" class="btn btn-ghost justify-start gap-3">
              <Shield class="size-5" />
              Panel de admin
            </a>
          </li>

          <div class="divider my-0"></div>

          <li v-if="!myMemberLoaded"><div class="skeleton h-10 w-full rounded-field"></div></li>
          <template v-else-if="myMember">
            <li>
              <a :href="routes.player(myMember.playerId)" @click="closeDropdown" class="btn btn-primary justify-start gap-3">
                <UserRound class="size-5" />
                Mi jugador
              </a>
            </li>
          </template>
          <!-- Tiene jugador, pero no ha jugado nunca en este club: no hay ficha que enseñar -->
          <li v-else-if="linkedElsewhere" class="pointer-events-none">
            <span class="btn btn-soft btn-disabled justify-start gap-3 h-auto min-h-10 py-2 text-left leading-tight">
              <UserRound class="size-5 shrink-0" />
              <span>Mi jugador<br /><span class="text-[11px] font-normal opacity-70">Aún no has jugado en {{ CLUB.name }}</span></span>
            </span>
          </li>
          <li v-else>
            <a :href="linkPlayerHref" @click="closeDropdown" class="btn btn-primary justify-start gap-3">
              <LinkIcon class="size-5" />
              Vincular mi jugador
            </a>
          </li>

          <li>
            <button @click="logout(); closeDropdown()" class="btn btn-ghost justify-start gap-3 text-base-content/70 hover:text-error hover:bg-error/10">
              <LogOut class="size-5" />
              Cerrar sesión
            </button>
          </li>
        </template>

        <template v-else>
          <!-- Sin sesión: qué ganas con la cuenta, en una línea, y el botón destacado -->
          <li class="menu-title cursor-default pointer-events-none px-3 pt-1 pb-2 normal-case">
            <span class="text-sm font-bold text-base-content leading-snug">¿Juegas en {{ CLUB.name }}?</span>
            <span class="block mt-1 text-xs font-normal text-base-content/70 leading-snug">
              Con tu cuenta de Twitch ves tus estadísticas, tu progresión y tus logros.
            </span>
          </li>
          <li>
            <a :href="loginHref" @click="closeDropdown" class="btn btn-primary justify-start gap-3">
              <LogIn class="size-5" />
              Iniciar sesión con Twitch
            </a>
          </li>
        </template>

        <div class="divider my-0"></div>
        <!-- menu-title: DaisyUI no le pone hover ni cursor de enlace (como el nombre de arriba); el toggle sí se puede pulsar -->
        <!-- Como el nombre de arriba, la fila no recibe clics (si no, DaisyUI la ilumina al pulsar); solo el toggle -->
        <li class="menu-title pointer-events-none flex flex-row items-center justify-between gap-3 px-3 py-1.5 normal-case">
          <span class="text-xs font-semibold text-base-content/60 select-none">Tema</span>
          <div class="pointer-events-auto">
            <OptionToggle :model-value="currentTheme" @update:model-value="setTheme" :options="THEME_OPTIONS" size="sm" />
          </div>
        </li>
      </ul>
    </template>
  </div>
  </div>
</template>

<style>
/*
 * Animaciones de la campana (globales: también las usa BellStreaks). Todas con movimiento reducido
 * desactivado, quietas.
 * - Al pasar por la campana se balancea; con novedades, además, un toque cada pocos segundos.
 * - El número entra con un salto y tiene un halo que late.
 * - Al abrir, las filas suben una detrás de otra; al pasar por una, su icono se mueve (la llama de
 *   las rachas parpadea, los legendarios brillan) y el punto de «nuevo» late.
 */
@media (prefers-reduced-motion: no-preference) {
  .bell-icon { transform-origin: 50% 8%; }
  .bell-ring { animation: bell-ring 4s ease-in-out infinite; }
  .bell-btn:hover .bell-icon,
  .bell-btn:focus-visible .bell-icon { animation: bell-swing 0.7s ease-in-out; }

  .bell-halo { animation: bell-halo 1.8s ease-out infinite; }
  .bell-badge-enter-active { animation: bell-pop 0.45s cubic-bezier(0.34, 1.56, 0.64, 1); }
  .bell-badge-leave-active { transition: opacity 0.15s, scale 0.15s; }
  .bell-badge-leave-to { opacity: 0; scale: 0.5; }

  .dropdown:focus-within .bell-item {
    animation: bell-rise 0.35s cubic-bezier(0.22, 1, 0.36, 1) both;
    animation-delay: calc(var(--i, 0) * 45ms);
  }
  .bell-ico { transition: transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1); }
  .bell-row:hover .bell-ico,
  .bell-row:focus-visible .bell-ico { transform: scale(1.12) rotate(-8deg); }
  .bell-row:hover .bell-flame svg,
  .bell-row:focus-visible .bell-flame svg { animation: bell-flicker 0.5s ease-in-out infinite alternate; transform-origin: 50% 90%; }
  .bell-legend { position: relative; overflow: hidden; }
  .bell-row:hover .bell-legend::after {
    content: "";
    position: absolute;
    inset: 0;
    background: linear-gradient(115deg, transparent 30%, rgb(255 255 255 / 0.55) 50%, transparent 70%);
    animation: bell-sheen 0.8s ease-out;
  }
  .bell-dot { animation: bell-dot 1.6s ease-in-out infinite; }
  .bell-title-icon { transform-origin: 50% 8%; }
  .dropdown:focus-within .bell-title-icon { animation: bell-swing 0.9s ease-in-out 0.25s; }
  .bell-cta::after {
    content: "";
    position: absolute;
    inset: 0;
    background: linear-gradient(115deg, transparent 35%, rgb(255 255 255 / 0.35) 50%, transparent 65%);
    translate: -110% 0;
  }
  .bell-cta:hover::after { transition: translate 0.6s ease; translate: 110% 0; }
}
@keyframes bell-ring {
  0%, 82%, 100% { rotate: 0deg; }
  85% { rotate: 14deg; }
  88% { rotate: -12deg; }
  91% { rotate: 8deg; }
  94% { rotate: -5deg; }
  97% { rotate: 2deg; }
}
@keyframes bell-swing {
  0%, 100% { rotate: 0deg; }
  15% { rotate: 18deg; }
  35% { rotate: -15deg; }
  55% { rotate: 10deg; }
  75% { rotate: -6deg; }
  90% { rotate: 2deg; }
}
@keyframes bell-pop {
  0% { scale: 0; }
  60% { scale: 1.3; }
  100% { scale: 1; }
}
@keyframes bell-halo {
  0% { scale: 1; opacity: 0.6; }
  80%, 100% { scale: 2.1; opacity: 0; }
}
@keyframes bell-rise {
  from { opacity: 0; translate: 0 6px; }
  to { opacity: 1; translate: 0 0; }
}
@keyframes bell-flicker {
  from { scale: 1 1; rotate: -4deg; }
  to { scale: 1.08 0.94; rotate: 4deg; }
}
@keyframes bell-sheen {
  from { translate: -100% 0; }
  to { translate: 100% 0; }
}
@keyframes bell-dot {
  0%, 100% { scale: 1; opacity: 1; }
  50% { scale: 1.35; opacity: 0.7; }
}
</style>
