<script setup lang="ts">
/** «Cómo se entra», al final de /totm. Los números salen de shared/totm.ts */
import { ACHIEVEMENT_CATEGORY_ICONS, ACHIEVEMENT_ICONS, TOTM, backgroundUrl, levelArtUrl } from "@trueno-proclub-services/shared"
import { PLAYER_PLACEHOLDER } from "@trueno-proclub-services/ui/lib/playerImage"
import { editProfileUrl } from "@/lib/accounts"

/** `minGames`: los que hacen falta en el mes que se ve; `matches`: los derbis que lleva */
defineProps<{ minGames: number; matches: number }>()
const share = Math.round(1 / TOTM.share)
</script>

<template>
    <section aria-labelledby="como-se-entra">
        <h2 id="como-se-entra" class="text-2xl lg:text-3xl font-black tracking-tight">Cómo se entra</h2>
        <div class="mt-4 grid lg:grid-cols-5 gap-3 lg:gap-4">
            <dl class="lg:col-span-3 rounded-box bg-base-200 shadow-md p-4 sm:p-6 grid gap-5 content-center">
                <div class="grid grid-cols-[3.5rem_1fr] gap-x-4 items-center">
                    <dt class="row-span-2 text-5xl font-black tabular-nums leading-none text-center">{{ minGames }}</dt>
                    <dd class="font-black text-lg leading-tight">Derbis en el mismo puesto para optar</dd>
                    <dd class="text-sm text-base-content/80">Uno de cada {{ share }} de los que se juegan en el mes ({{ matches }} {{ matches === 1 ? "derbi" : "derbis" }}), con un mínimo de {{ TOTM.min }} y un máximo de {{ TOTM.max }}. Vale jugar en los dos clubes.</dd>
                </div>
                <div class="grid grid-cols-[3.5rem_1fr] gap-x-4 items-center">
                    <dt class="row-span-2 grid place-items-center"><svg class="size-10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" v-html="ACHIEVEMENT_CATEGORY_ICONS.performance.solid"></svg><span class="sr-only">La nota</span></dt>
                    <dd class="font-black text-lg leading-tight">Entra quien mejor nota media tiene en su puesto</dd>
                    <dd class="text-sm text-base-content/80">Un portero, tres defensas, cinco centrocampistas y dos delanteros, de los dos clubes. Si empatan, quien haya jugado más derbis.</dd>
                </div>
                <div class="grid grid-cols-[3.5rem_1fr] gap-x-4 items-center">
                    <dt class="row-span-2 grid place-items-center"><svg class="size-10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" v-html="ACHIEVEMENT_ICONS.crown.solid"></svg><span class="sr-only">La estrella</span></dt>
                    <dd class="font-black text-lg leading-tight">La estrella es quien más le saca a los de su puesto</dd>
                    <dd class="text-sm text-base-content/80">Así compite igual un portero que un delantero.</dd>
                </div>
            </dl>
            <div class="reward lg:col-span-2 relative rounded-box overflow-hidden text-white shadow-md p-4 sm:p-6 flex items-center gap-4 sm:gap-5">
                <div class="relative shrink-0 w-28 sm:w-36 aspect-[3/4] rounded-xl overflow-hidden shadow-lg" aria-hidden="true">
                    <img :src="backgroundUrl('flares')" alt="" loading="lazy" class="absolute inset-0 size-full object-cover" />
                    <img :src="PLAYER_PLACEHOLDER" alt="" loading="lazy" decoding="async" class="photo-shadow-lg absolute inset-x-0 bottom-0 h-[92%] w-full object-cover object-top scale-[1.32] origin-top" />
                    <img :src="levelArtUrl('frame', 'derbyEleven')" alt="" loading="lazy" class="absolute inset-0 size-full" />
                </div>
                <div class="min-w-0">
                    <h3 class="text-xl font-black leading-tight">Lo que te llevas</h3>
                    <ul class="mt-2 flex flex-col gap-1.5 text-sm text-white/90 leading-snug">
                        <li>El marco negro y dorado, hasta que salga el siguiente once.</li>
                        <li>El título «En el once» de ese mes, para siempre.</li>
                        <li>El fondo Bengalas, la primera vez.</li>
                    </ul>
                    <a :href="editProfileUrl()" class="btn btn-sm rounded-xl border-0 bg-white text-black hover:bg-white/85 mt-3">Editar perfil</a>
                </div>
            </div>
        </div>
    </section>
</template>

<style scoped>
.reward { background: linear-gradient(160deg, var(--color-primary), #0b0c10 75%); }
</style>
