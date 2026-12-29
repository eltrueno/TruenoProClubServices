<script setup lang="ts">
/** La cuenta, en la cabecera: entrar (y volver aquí) o, con sesión, tu foto y el enlace a accounts, que es otra web */
import { useAccount } from "@/composables/useAccount"
import { ACCOUNTS_URL, LOGIN_URL } from "../config/site"

const { user, isPending } = useAccount()
</script>

<template>
    <span v-if="isPending && !user" class="block h-10 w-10 sm:w-32 rounded-full bg-base-200" aria-hidden="true"></span>
    <a v-else :href="user ? `${ACCOUNTS_URL}/` : LOGIN_URL" :aria-label="user ? 'Mi cuenta' : 'Entrar con tu cuenta'"
        class="h-10 min-w-10 inline-flex items-center justify-center gap-2 rounded-full bg-base-200 ring-1 ring-base-content/10 hover:ring-primary/40 p-1 sm:pr-4 text-sm font-bold transition-shadow">
        <img v-if="user?.image" :src="user.image" alt="" class="size-8 rounded-full object-cover" width="32" height="32" referrerpolicy="no-referrer" />
        <span v-else class="size-8 grid place-items-center rounded-full bg-brand text-white" aria-hidden="true">
            <svg class="size-4.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.5 20.118a7.5 7.5 0 0 1 15 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.5-1.632Z" /></svg>
        </span>
        <span class="max-sm:hidden">{{ user ? "Mi cuenta" : "Entrar" }}</span>
    </a>
</template>
