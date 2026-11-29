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
import { endedText, streakText, type EndedStreak, type Streak, type StreakKind } from '@/lib/myStreaks';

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

// Campana (a la izquierda de la pastilla, con su propio menú): tus rachas en marcha y tus logros en
// este club, con un número con lo que no has visto (logros nuevos y rachas que han crecido). Al abrirla
// cuenta como visto, pero lo nuevo sigue marcado mientras está abierta. Solo con jugador en este club
const { list: myAchievements, streaks: myStreaks, ended: endedStreaks, unread: newAchievements, seenAt: achievementsSeenAt, markSeen, isNewStreak, isNewEnded } = useMyAchievements();
const isNewRun = (s: Streak) => isNewStreak(s, newAfter.value);
const isNewEnd = (s: EndedStreak) => isNewEnded(s, newAfter.value);
/** Icono (heroicons, sólido) y color de cada racha */
const STREAK_LOOK: Record<StreakKind, { path: string; cls: string }> = {
  wins: { path: 'M12.963 2.286a.75.75 0 0 0-1.071-.136 9.742 9.742 0 0 0-3.539 6.176 7.547 7.547 0 0 1-1.705-1.715.75.75 0 0 0-1.152-.082A9 9 0 1 0 15.68 4.534a7.46 7.46 0 0 1-2.717-2.248ZM15.75 14.25a3.75 3.75 0 1 1-7.313-1.172c.628.465 1.35.81 2.133 1a5.99 5.99 0 0 1 1.925-3.546 3.75 3.75 0 0 1 3.255 3.718Z', cls: 'bg-orange-500/20 text-orange-600 dark:text-orange-300' },
  unbeaten: { path: 'M12.516 2.17a.75.75 0 0 0-1.032 0 11.209 11.209 0 0 1-7.877 3.08.75.75 0 0 0-.722.515A12.74 12.74 0 0 0 2.25 9.75c0 5.942 4.064 10.933 9.563 12.348a.749.749 0 0 0 .374 0c5.499-1.415 9.563-6.406 9.563-12.348 0-1.39-.223-2.73-.635-3.985a.75.75 0 0 0-.722-.516l-.143.001c-2.996 0-5.717-1.17-7.734-3.08Z', cls: 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300' },
  scoring: { path: 'M14.615 1.595a.75.75 0 0 1 .359.852L12.982 9.75h7.268a.75.75 0 0 1 .548 1.262l-10.5 11.25a.75.75 0 0 1-1.272-.71l1.992-7.302H3.75a.75.75 0 0 1-.548-1.262l10.5-11.25a.75.75 0 0 1 .913-.143Z', cls: 'bg-primary/15 text-primary' },
  involved: { path: 'M14.615 1.595a.75.75 0 0 1 .359.852L12.982 9.75h7.268a.75.75 0 0 1 .548 1.262l-10.5 11.25a.75.75 0 0 1-1.272-.71l1.992-7.302H3.75a.75.75 0 0 1-.548-1.262l10.5-11.25a.75.75 0 0 1 .913-.143Z', cls: 'bg-sky-500/20 text-sky-700 dark:text-sky-300' },
  mvp: { path: 'M10.788 3.21c.448-1.077 1.976-1.077 2.424 0l2.082 5.006 5.404.434c1.164.093 1.636 1.545.749 2.305l-4.117 3.527 1.257 5.273c.271 1.136-.964 2.033-1.96 1.425L12 18.354 7.373 21.18c-.996.608-2.231-.29-1.96-1.425l1.257-5.273-4.117-3.527c-.887-.76-.415-2.212.749-2.305l5.404-.434 2.082-5.005Z', cls: 'bg-amber-400/30 text-amber-700 dark:text-amber-200' },
};
const sinceText = (ts: number) => new Date(ts * 1000).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
const newAfter = ref(0);
const recentAchievements = computed(() => myAchievements.value.slice(0, 6));
const showBell = computed(() => isLoggedIn.value && !!myMember.value);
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
    <div tabindex="0" role="button" class="btn btn-sm h-9 border-none shadow-none rounded-l-full rounded-r-none pl-3 pr-3" :class="halfClass"
      :aria-label="newAchievements ? `Tus logros y rachas: ${newAchievements} ${newAchievements === 1 ? 'novedad' : 'novedades'}` : 'Tus logros y rachas'"
      :title="newAchievements ? `${newAchievements} ${newAchievements === 1 ? 'novedad' : 'novedades'}` : 'Tus logros y rachas'" @focus="onOpen">
      <span class="relative">
        <BellIcon class="size-5" :class="newAchievements ? 'bell-ring' : 'opacity-80'" />
        <span v-if="newAchievements" class="absolute -top-1.5 -right-2 badge badge-warning badge-xs h-4 min-w-4 px-1 text-[0.6rem] font-black ring-2"
          :class="brandPill ? 'ring-primary' : 'ring-white'" aria-hidden="true">{{ newAchievements > 9 ? '9+' : newAchievements }}</span>
      </span>
    </div>
    <div tabindex="0" class="dropdown-content z-50 mt-3 w-80 max-w-[calc(100vw-1.5rem)] rounded-box border border-base-300 bg-base-200 text-base-content p-2 shadow-xl">
      <!-- Rachas en marcha y las que cortó tu último partido -->
      <template v-if="myStreaks.length || endedStreaks.length">
        <div class="flex items-center justify-between px-2 pt-1 pb-2">
          <span class="font-bold">Tus rachas</span>
          <span v-if="myStreaks.some(isNewRun) || endedStreaks.some(isNewEnd)" class="badge badge-warning badge-sm font-bold">Novedades</span>
        </div>
        <ul class="menu w-full p-0 gap-1 mb-2">
          <li v-for="r in myStreaks" :key="r.kind">
            <a :href="routes.player(myMember!.playerId, 'form')" @click="closeDropdown"
              class="flex items-center gap-3 px-2 py-1.5" :class="isNewRun(r) ? 'bg-warning/10' : ''">
              <span class="grid place-items-center size-8 shrink-0 rounded-lg" :class="STREAK_LOOK[r.kind].cls">
                <svg class="size-4.5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" clip-rule="evenodd" :d="STREAK_LOOK[r.kind].path" /></svg>
              </span>
              <span class="flex-1 min-w-0 leading-tight">
                <span class="block text-sm font-semibold">{{ streakText(r) }}</span>
                <span class="block text-[11px] text-base-content/60">Desde el {{ sinceText(r.since) }}</span>
              </span>
              <span v-if="isNewRun(r)" class="size-2 shrink-0 rounded-full bg-warning" aria-label="Ha crecido"></span>
            </a>
          </li>
          <!-- Cortadas en tu último partido: apagadas y con el icono tachado -->
          <li v-for="r in endedStreaks" :key="'ended-' + r.kind">
            <a :href="routes.player(myMember!.playerId, 'form')" @click="closeDropdown"
              class="flex items-center gap-3 px-2 py-1.5" :class="isNewEnd(r) ? 'bg-warning/10' : ''">
              <span class="relative grid place-items-center size-8 shrink-0 rounded-lg bg-base-300 text-base-content/50">
                <svg class="size-4.5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" clip-rule="evenodd" :d="STREAK_LOOK[r.kind].path" /></svg>
                <span class="absolute inset-x-1.5 top-1/2 h-0.5 -rotate-45 rounded-full bg-error/80" aria-hidden="true"></span>
              </span>
              <span class="flex-1 min-w-0 leading-tight">
                <span class="block text-sm font-semibold text-base-content/80">{{ endedText(r) }}</span>
                <span class="block text-[11px] text-base-content/60">Se cortó el {{ sinceText(r.endedAt) }}</span>
              </span>
              <span v-if="isNewEnd(r)" class="size-2 shrink-0 rounded-full bg-warning" aria-label="Nueva"></span>
            </a>
          </li>
        </ul>
      </template>
      <div class="flex items-center justify-between px-2 pt-1 pb-2" :class="myStreaks.length || endedStreaks.length ? 'border-t border-base-content/10 pt-3' : ''">
        <span class="font-bold">Tus logros</span>
        <span v-if="recentAchievements.some(isNew)" class="badge badge-warning badge-sm font-bold">Nuevos</span>
      </div>
      <p v-if="!recentAchievements.length" class="px-2 py-6 text-center text-sm text-base-content/70">
        Aún no tienes logros en {{ CLUB.name }}. Aquí saldrán según los consigas.
      </p>
      <ul v-else class="menu w-full p-0 gap-1">
        <li v-for="a in recentAchievements" :key="a.id">
          <a :href="routes.player(myMember!.playerId, 'achievements')" @click="closeDropdown"
            class="flex items-center gap-3 px-2 py-1.5" :class="isNew(a) ? 'bg-warning/10' : ''">
            <span class="grid place-items-center size-8 shrink-0 rounded-lg" :class="RARITY_ICON[a.rarity]">
              <svg v-if="a.def" class="size-4.5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true" v-html="achievementIcon(a.def).solid"></svg>
            </span>
            <span class="flex-1 min-w-0 leading-tight">
              <span class="block text-sm font-semibold truncate">{{ a.name }}<span v-if="a.reached"> · {{ a.reached }}</span></span>
              <span class="block text-[11px] text-base-content/60">
                <span :class="RARITY_TEXT[a.rarity]">{{ ACHIEVEMENT_RARITY_LABELS[a.rarity] }}</span> · +{{ a.points }} pts · {{ ago(a.at) }}
              </span>
            </span>
            <span v-if="isNew(a)" class="size-2 shrink-0 rounded-full bg-warning" aria-label="Nuevo"></span>
          </a>
        </li>
      </ul>
      <a :href="routes.player(myMember!.playerId, 'achievements')" @click="closeDropdown" class="btn btn-ghost btn-sm w-full mt-1 text-xs">
        Ver todos mis logros
      </a>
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

<style scoped>
/* La campana se balancea un momento cada pocos segundos mientras hay logros sin ver */
@media (prefers-reduced-motion: no-preference) {
  .bell-ring {
    transform-origin: 50% 10%;
    animation: bell-ring 4s ease-in-out infinite;
  }
}
@keyframes bell-ring {
  0%, 82%, 100% { rotate: 0deg; }
  85% { rotate: 14deg; }
  88% { rotate: -12deg; }
  91% { rotate: 8deg; }
  94% { rotate: -5deg; }
  97% { rotate: 2deg; }
}
</style>
