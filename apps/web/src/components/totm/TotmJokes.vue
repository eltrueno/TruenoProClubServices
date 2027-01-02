<script setup lang="ts">
/** La cara B del mes: los premios que nadie quiere. Nunca a alguien del once, ni dos a la misma persona */
import { ACHIEVEMENT_ICONS, totmJoke, totmJokeText, type ITotmJoke, type TotmJokeKey } from "@trueno-proclub-services/shared"
import LevelAvatar from "@trueno-proclub-services/ui/levels/LevelAvatar.vue"
import { communityPlayerUrl } from "@/lib/query"

defineProps<{ jokes: ITotmJoke[] }>()
/** Un colador, una diana sin acertar y una nube encima */
const ICONS: Record<TotmJokeKey, string> = {
    sieve: ACHIEVEMENT_ICONS.colander.solid,
    popgun: `<path fill-rule="evenodd" d="M10.5 3a8 8 0 1 0 7.7 10.2l-2.4-.7A5.5 5.5 0 1 1 12 5.7l.7-2.4A8 8 0 0 0 10.5 3Zm0 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z" clip-rule="evenodd"/><path d="M16.3 2.3a1.2 1.2 0 0 1 1.7 0l1.5 1.5L21 2.3A1.2 1.2 0 0 1 22.7 4l-1.5 1.5L22.7 7A1.2 1.2 0 0 1 21 8.7l-1.5-1.5L18 8.7A1.2 1.2 0 0 1 16.3 7l1.5-1.5L16.3 4a1.2 1.2 0 0 1 0-1.7Z"/>`,
    jinx: ACHIEVEMENT_ICONS.rainCloud.solid,
}
</script>

<template>
    <section aria-labelledby="cara-b">
        <h2 id="cara-b" class="text-2xl lg:text-3xl font-black tracking-tight">La cara B</h2>
        <p class="text-sm text-base-content/75 mt-1">Los premios que nadie quería ganar. Con cada uno va su título del mes, por si alguien se atreve a llevarlo.</p>
        <ul class="mt-4 rounded-box bg-base-200 shadow-md grid md:grid-cols-3 max-md:divide-y md:divide-x divide-base-content/10">
            <li v-for="j in jokes" :key="j.key" class="min-w-0 p-4 sm:p-5 flex items-center gap-4">
                <a :href="communityPlayerUrl(j)" class="relative shrink-0 rounded-full" tabindex="-1" aria-hidden="true">
                    <LevelAvatar :src="j.imageUrl" :look="j.look" class="size-18 sm:size-20" />
                    <span class="absolute -bottom-1 -right-1 size-8 rounded-full bg-base-content text-base-100 grid place-items-center shadow"><svg class="size-5" viewBox="0 0 24 24" fill="currentColor" v-html="ICONS[j.key]"></svg></span>
                </a>
                <div class="min-w-0">
                    <h3 class="text-lg font-black leading-tight">{{ totmJoke(j.key).name }}</h3>
                    <a :href="communityPlayerUrl(j)" class="block font-bold truncate hover:underline">{{ j.playerName }}</a>
                    <p class="text-sm text-base-content/75">{{ totmJokeText(j) }}</p>
                </div>
            </li>
        </ul>
    </section>
</template>
