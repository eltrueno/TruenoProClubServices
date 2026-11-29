<script setup lang="ts">
/**
 * «· 3 viendo ahora»: cuántos están en esta misma ficha (partido, jugador) o en el TOTW, contando con
 * uno mismo (notifier, `watchTopic`). Va dentro de una línea de datos (fecha, «Jugó ayer»…) como un
 * dato más, con un punto que late. Solo sale si hay alguien más; sin notifier, nunca.
 * `sep`: pone « · » delante (cuando va detrás de otro dato).
 */
import { onBeforeUnmount, ref, watch } from "vue"
import { liveEnabled, watchTopic } from "@/composables/useLiveEvents"

const props = defineProps<{ topic: string | null | undefined; sep?: boolean }>()

const count = ref(0)
let stop: (() => void) | null = null

watch(() => props.topic, (topic) => {
    stop?.()
    stop = null
    count.value = 0
    if (!liveEnabled || !topic || typeof window === "undefined") return
    const w = watchTopic(topic)
    const unwatch = watch(w.count, (n) => { count.value = n }, { immediate: true })
    stop = () => { unwatch(); w.stop() }
}, { immediate: true })

onBeforeUnmount(() => stop?.())
</script>

<template>
    <Transition name="viewers">
        <span v-if="count > 1" class="whitespace-nowrap" :title="`${count} personas viendo esto ahora mismo, contigo`">
            <span v-if="sep" aria-hidden="true"> · </span>
            <span class="inline-flex items-baseline gap-1.5 text-success font-semibold">
                <span class="relative inline-flex size-1.5 self-center" aria-hidden="true">
                    <span class="absolute inset-0 rounded-full bg-current opacity-70 motion-safe:animate-ping"></span>
                    <span class="relative size-1.5 rounded-full bg-current"></span>
                </span>
                <span><span class="tabular-nums">{{ count }}</span> viendo ahora</span>
            </span>
        </span>
    </Transition>
</template>

<style scoped>
.viewers-enter-active, .viewers-leave-active { transition: opacity 0.4s; }
.viewers-enter-from, .viewers-leave-to { opacity: 0; }
</style>
