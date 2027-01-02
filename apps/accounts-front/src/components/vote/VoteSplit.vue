<script setup lang="ts">
/** Cómo se reparten los votos, sin decir de quién es cada barra. No es en directo (shared/monthAward.ts, `splitVotes`) */
import { computed } from "vue"
import { localDay, type IMonthAward } from "@trueno-proclub-services/shared"

const props = defineProps<{ split: NonNullable<NonNullable<IMonthAward["voting"]>["split"]> | null }>()
/** Las que caben; las demás, juntas */
const MAX = 6
const bars = computed(() => {
    const all = props.split?.shares ?? []
    return all.length > MAX + 1 ? all.slice(0, MAX) : all
})
const rest = computed(() => {
    const others = (props.split?.shares ?? []).slice(bars.value.length)
    return others.length ? { count: others.length, share: others.reduce((a, b) => a + b, 0) } : null
})
const percent = (n: number) => `${Math.round(n)} %`
const when = computed(() => {
    if (!props.split) return ""
    const at = new Date(props.split.at), ago = localDay(Date.now() / 1000).index - localDay(at.getTime() / 1000).index
    const hour = at.toLocaleTimeString("es-ES", { hour: "numeric", minute: "2-digit", timeZone: "Europe/Madrid" })
    return ago <= 0 ? `hoy a las ${hour}` : ago === 1 ? `ayer a las ${hour}` : `el ${at.toLocaleDateString("es-ES", { day: "numeric", month: "long", timeZone: "Europe/Madrid" })}`
})
</script>

<template>
    <section class="rounded-box bg-base-200 shadow-md p-4 sm:p-5 flex flex-col" aria-labelledby="reparto">
        <h3 id="reparto" class="text-lg font-black leading-tight">Así se reparten los votos</h3>
        <template v-if="split">
            <p class="text-sm text-base-content/75">{{ split.voters }} votos, {{ when }}</p>
            <ol class="my-3 flex-1 flex flex-col justify-center gap-1.5">
                <li v-for="(s, i) in bars" :key="i" class="flex items-center gap-2.5">
                    <span class="grid place-items-center size-6 shrink-0 rounded-full bg-base-content/10 text-sm font-black" aria-hidden="true">?</span>
                    <span class="sr-only">Un candidato: </span>
                    <span class="h-4 flex-1 rounded-full bg-base-content/10 overflow-hidden" aria-hidden="true"><span class="fill block h-full rounded-full bg-primary" :style="{ width: `${s}%` }"></span></span>
                    <span class="w-11 text-right font-black tabular-nums">{{ percent(s) }}</span>
                </li>
                <li v-if="rest" class="flex items-center justify-between gap-2.5 pl-8.5 text-sm font-semibold text-base-content/80"><span>Otros {{ rest.count }} candidatos, entre todos</span><span class="font-black tabular-nums">{{ percent(rest.share) }}</span></li>
            </ol>
            <p class="text-sm text-base-content/75">No se dice de quién es cada barra. Se renueva una vez al día como mucho, para que no se pueda adivinar.</p>
        </template>
        <p v-else class="mt-1 text-sm text-base-content/75">Saldrá cuando haya más votos, sin decir de quién es cada parte.</p>
    </section>
</template>

<style scoped>
@media (prefers-reduced-motion: no-preference) {
    .fill { transform-origin: left; animation: grow 0.5s ease-out; }
    @keyframes grow { from { transform: scaleX(0); } }
}
</style>
