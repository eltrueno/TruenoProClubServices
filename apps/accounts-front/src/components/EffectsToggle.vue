<script setup lang="ts">
/**
 * Efectos visuales: ligeros / automáticos / completos. La misma elección que en el menú de la cuenta de las
 * webs de los clubes (una cookie de .casemuro.stream, ver shared/effects.ts).
 */
import { onMounted, ref } from "vue"
import { effectsCookie, parseEffectsChoice, type EffectsChoice } from "@trueno-proclub-services/shared"

const OPTIONS: { value: EffectsChoice; label: string }[] = [
    { value: "lite", label: "Ligeros" },
    { value: "auto", label: "Automáticos" },
    { value: "full", label: "Completos" },
]
const current = ref<EffectsChoice>("auto")
onMounted(() => { current.value = parseEffectsChoice(document.cookie) })

const choose = (choice: EffectsChoice) => {
    current.value = choice
    document.cookie = effectsCookie(choice, location.hostname, location.protocol === "https:")
    ;(window as unknown as { __applyEffects?: () => void }).__applyEffects?.()
}
</script>

<template>
    <fieldset class="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-base-content/75">
        <legend class="float-left font-semibold">Efectos visuales</legend>
        <label v-for="o in OPTIONS" :key="o.value" class="inline-flex min-h-8 items-center gap-2 cursor-pointer">
            <input type="radio" name="efectos" class="radio radio-xs" :checked="current === o.value" @change="choose(o.value)" />
            {{ o.label }}
        </label>
    </fieldset>
</template>
