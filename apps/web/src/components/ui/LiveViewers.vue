<script setup lang="ts">
/**
 * «· 3 viendo ahora»: cuántos están en esta misma ficha (partido, jugador) o en el TOTW, contando con
 * uno mismo (notifier, `watchTopic`). Va dentro de una línea de datos (fecha, «Jugó ayer»…) como un
 * dato más, con un punto que late. Solo sale si hay alguien más; sin notifier, nunca.
 * `sep`: pone « · » delante (cuando va detrás de otro dato). `label`: cómo se llama lo que se mira
 * («City 4-1 Rival»), para «En directo ahora» del panel.
 * Se puede apagar desde el panel (Directo en la web › «N viendo»): entonces no sale, pero se sigue
 * diciendo qué se mira (para el panel).
 */
import { onBeforeUnmount, ref, watch } from "vue"
import { liveEnabled, setWatchLabel, watchTopic } from "@/composables/useLiveEvents"
import { liveSettings } from "@/lib/publicSettings"

const props = defineProps<{ topic: string | null | undefined; label?: string | null; sep?: boolean }>()

const count = ref(0)
let stop: (() => void) | null = null

watch(() => props.topic, (topic) => {
    stop?.()
    stop = null
    count.value = 0
    if (!liveEnabled || !topic || typeof window === "undefined") return
    const w = watchTopic(topic, props.label)
    const unwatch = watch(w.count, (n) => { count.value = n }, { immediate: true })
    stop = () => { unwatch(); w.stop() }
}, { immediate: true })

// El nombre suele llegar después (cuando ha cargado el partido o la ficha)
watch(() => props.label, (label) => { if (props.topic) setWatchLabel(props.topic, label ?? null) })

onBeforeUnmount(() => stop?.())
</script>

<template>
    <Transition name="viewers">
        <span v-if="count > 1 && liveSettings.viewers" class="whitespace-nowrap" :title="`${count} personas viendo esto ahora mismo, contigo`">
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
