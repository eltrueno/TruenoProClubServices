<template>
    <div class="w-full flex flex-col">
        <header class="flex flex-col justify-center align-middle overflow-x-hidden">
            <TotwTitle v-if="selectedType=='best'" :title="'SALÓN DE LA FAMA'" :subtitle="weekRangeString" :variant="'best'" />
            <TotwTitle v-else :title="'SALÓN DE LA VERGÜENZA'" :subtitle="weekRangeString" :variant="'worst'" />
            <!-- Cuántos están viendo el TOTW (solo si hay alguien más) -->
            <p class="text-center text-sm mb-3 empty:hidden"><LiveViewers topic="totw" label="TOTW" /></p>
            <div v-if="totwSchedule?.nextDate" class="w-fit mx-auto flex flex-col justify-center align-middle">
                <span class="text-center text-2xl">Próximo equipo:</span>
                <div class="grid auto-cols-max grid-flow-col gap-5 text-center">
                    <div class="flex flex-col">
                        <span class="countdown font-mono text-2xl">
                            <span :style="`--value: ${timeLeft.days}`"></span>
                        </span>
                        días
                    </div>
                    <div class="flex flex-col">
                        <span class="countdown font-mono text-2xl">
                            <span :style="`--value: ${timeLeft.hours}`"></span>
                        </span>
                        horas
                    </div>
                    <div class="flex flex-col">
                        <span class="countdown font-mono text-2xl">
                            <span :style="`--value: ${timeLeft.minutes}`"></span>
                        </span>
                        min
                    </div>
                    <div class="flex flex-col">
                        <span class="countdown font-mono text-2xl">
                            <span :style="`--value: ${timeLeft.seconds}`"></span>
                        </span>
                        seg
                    </div>
                </div>
            </div>
            <div class="join w-fit mx-auto" v-if="!isloading && !hasError && selectedTotw">
                <button class="join-item btn" :class="{ 'btn-disabled': selectedIndex==0 }" @click="selectedIndex--"><</button>
                <button class="join-item btn">Semana {{selectedTotw?.weekNumber}}</button>
                <button class="join-item btn" :class="{ 'btn-disabled': selectedIndex==totwSorted.length-1 }" @click="selectedIndex++">></button>
            </div>
        </header>

        <div v-if="isloading" role="container" class="w-full flex flex-col gap-8">
            <!-- Header Skeleton -->
            <div class="flex flex-col items-center py-6 gap-6">                
                <div class="join mt-2">
                    <div class="skeleton dark:bg-base-100 skeletondark h-12 w-12 join-item rounded-r-none"></div>
                    <div class="skeleton dark:bg-base-100 skeletondark h-12 w-32 join-item rounded-none"></div>
                    <div class="skeleton dark:bg-base-100 skeletondark h-12 w-12 join-item rounded-l-none"></div>
                </div>
                <div class="join mt-2">
                    <div class="skeleton dark:bg-base-100 skeletondark h-12 w-24 join-item rounded-r-none"></div>
                    <div class="skeleton dark:bg-base-100 skeletondark h-12 w-24 join-item rounded-l-none"></div>
                </div>
            </div>
            <!-- Cards Skeleton -->
            <div class="w-full px-2 sm:px-4 pb-8">
                <div class="flex flex-wrap justify-center gap-6">
                    <div v-for="i in 11" :key="i" class="skeleton dark:bg-base-100 skeletondark w-[188px] rounded-xl shrink-0" style="aspect-ratio: 8/9;"></div>
                </div>
            </div>
        </div>

        <div v-else-if="hasError" role="container" class="flex flex-col h-full overflow-hidden">
            <h3 class="text-center text-2xl p-3">Ha ocurrido un error al obtener los datos del equipo de la semana :/ {{ errorText }}</h3>
            <div class="flex place-content-center p-6">
                <img src="/illustrations/bugfixingsvg.svg" class="w-full max-w-xs md:max-w-sm select-none pointer-events-none" alt="Image representing error">
            </div>
        </div>
        <EmptyState v-else-if="!selectedTotw" illustration="/illustrations/podium.svg" title="Todavía no hay equipo de la semana" text="El primero se calcula automáticamente cuando haya partidos suficientes. ¡Vuelve pronto!" />
        <div v-else role="container" class="w-full px-2 py-4 sm:p-4">
            <TotwItem :totw="selectedTotw" v-model:isBest="isBestValue" />
        </div>
    </div>
</template>

<script setup lang="ts">
    import { onBeforeMount, computed, ref, type Ref, type ComputedRef, onUnmounted, onMounted } from 'vue';
    import TotwAllService from "@/services/TotwAllService";
    import TotwScheduleService from "@/services/TotwScheduleService";
    import type { ITOTW as TotwEntity } from "@trueno-proclub-services/shared";
    import TotwTitle from './TotwTitle.vue';
    import TotwItem from './TotwItem.vue';
    import { getQueryParam } from "@/lib/query";
    import EmptyState from "@/components/ui/EmptyState.vue"
    import { onLiveEvent } from "@/composables/useLiveEvents";
    import { spreadLoad } from "@/composables/cachedResource";
    import LiveViewers from "@/components/ui/LiveViewers.vue";
    import { CLUB } from "@/config/club";

    // /totw?semana=<iso|número>&tipo=best|worst
    const props = {
        week: getQueryParam("semana"),
        type: getQueryParam("tipo", "best")
    }

    const totwAllService = new TotwAllService()
    const totwScheduleService = new TotwScheduleService()
    const totwList: Ref<Array<TotwEntity>> = totwAllService.getData()
    const totwSchedule: Ref<{ timezone: string, nextDate: string }> = totwScheduleService.getData()
    const isloading:Ref<boolean> = totwAllService.isloading as Ref<boolean>
    const errorText:Ref<string> = totwAllService.getError() as Ref<string>
    const hasError:Ref<boolean> = totwAllService.getHasError() as Ref<boolean>

    const selectedType:Ref<string> = ref(props.type)
    const selectedIndex:Ref<number> = ref(0)

    const totwSorted: ComputedRef<TotwEntity[]> = computed(() => {
        return totwList.value.slice().reverse()
    })
    const selectedTotw:Ref<TotwEntity | undefined> = computed(() => totwSorted.value.at(selectedIndex.value))


    onBeforeMount(async () => {
        // La fecha del próximo va a la vez y no se espera: la lista se enseña en cuanto llega
        void totwScheduleService.fetch()
        await totwAllService.fetch()

        const isIsoWeek = isNaN(Number(props.week))
        const paramsTotw:TotwEntity | undefined = totwSorted.value.find((totw) => {
            if (isIsoWeek) {
                return totw.weekIso === props.week
            } else {
                return totw.weekNumber === Number(props.week)
            }
        })
        selectedIndex.value = paramsTotw ? totwSorted.value.indexOf(paramsTotw) : totwSorted.value.length-1
    })

    function getIsoWeekRange(weekKey: string) {
        const [yearStr, weekStr] = weekKey.split('-')
        const year = parseInt(yearStr)
        const week = parseInt(weekStr)

        const jan4 = new Date(year, 0, 4)
        const dayOfWeek = jan4.getDay() || 7
        const mondayOfWeek1 = new Date(jan4)
        mondayOfWeek1.setDate(jan4.getDate() - dayOfWeek + 1)

        const monday = new Date(mondayOfWeek1)
        monday.setDate(monday.getDate() + (week - 1) * 7)

        const sunday = new Date(monday)
        sunday.setDate(monday.getDate() + 6)

        return { monday, sunday }
    }


    function getTimeLeft(targetDate: Date) {
        const now = new Date()
        const diff = targetDate.getTime() - now.getTime()

        if (diff <= 0) return { days: "00", hours: "00", minutes: "00", seconds: "00" }

        const days = Math.floor(diff / (1000 * 60 * 60 * 24))
        const hours = Math.floor((diff / (1000 * 60 * 60)) % 24)
        const minutes = Math.floor((diff / (1000 * 60)) % 60)
        const seconds = Math.floor((diff / 1000) % 60)

        return { 
            days: days.toString().padStart(2, '0'), 
            hours: hours.toString().padStart(2, '0'), 
            minutes: minutes.toString().padStart(2, '0'), 
            seconds: seconds.toString().padStart(2, '0') 
        }
    }

    const weekRangeString: ComputedRef<string> = computed(() => {
        if (!selectedTotw.value) return ""
        const range = getIsoWeekRange(selectedTotw.value.weekIso)
        const dateOptions: Intl.DateTimeFormatOptions = { day: '2-digit', month: '2-digit', year: 'numeric' }
        return `${range.monday.toLocaleDateString('es-ES', dateOptions)} - ${range.sunday.toLocaleDateString('es-ES', dateOptions)}`
    })

    const isBestValue = computed({
        get: () => selectedType.value === 'best',
        set: (val) => selectedType.value = val ? 'best' : 'worst'
    })

    const targetDate = computed(() => {
        if (totwSchedule.value?.nextDate) {
            return new Date(totwSchedule.value.nextDate)
        }
        return new Date()
    })

    const timeLeft = ref(getTimeLeft(targetDate.value))

    let timer: number
    onMounted(() => {
        timer = window.setInterval(async () => {
            timeLeft.value = getTimeLeft(targetDate.value)
            // Cuenta atrás agotada: solo si había una fecha real y en el futuro (si no, se recargaba en bucle)
            const hadFuture = !!totwSchedule.value?.nextDate && new Date(totwSchedule.value.nextDate).getTime() > Date.now() - 2000
            if (hadFuture && targetDate.value.getTime() <= Date.now()) {
                clearInterval(timer)
                // Nuevo TOTW: se vuelve a pedir la lista y la siguiente fecha sin recargar la página
                await Promise.all([totwAllService.fetch(), totwScheduleService.fetch()])
                selectedIndex.value = totwSorted.value.length - 1
            }
        }, 1000)
    })

    // En directo: sale el TOTW mientras se está en la página. Se vuelve a pedir en silencio y, si se
    // estaba viendo la última semana, se pasa a la nueva (si se miraba otra, se deja donde estaba)
    let offLive: (() => void) | null = null
    onMounted(() => {
        offLive = onLiveEvent((e) => {
            if (e.type !== "totw.new" || e.club !== CLUB.id) return
            // Repartido en el tiempo: el evento llega a todos a la vez
            spreadLoad(async () => {
                const wasLatest = selectedIndex.value >= totwSorted.value.length - 1
                await Promise.all([totwAllService.fetch(true), totwScheduleService.fetch(true)])
                if (wasLatest) selectedIndex.value = totwSorted.value.length - 1
            })
        })
    })

    onUnmounted(() => {
        offLive?.()
        clearInterval(timer)
    })

</script>

<style scoped>
.skeletondark {
    background-image: linear-gradient( 105deg, transparent 0%, transparent 35%, rgba(108, 108, 108, 0.2) 50%, transparent 65%, transparent 100% );
}
</style>