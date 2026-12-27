import type { AchievementRarity, NotificationTone } from "@trueno-proclub-services/shared"

/**
 * El color del icono de cada notificación (`notificationView().tone`). El mismo archivo en la web de los
 * clubes y en accounts: las clases tienen que estar escritas en cada app para que Tailwind las genere.
 */
export const TONE_ICON: Record<NotificationTone, string> = {
    common: "bg-base-300 text-base-content",
    rare: "bg-sky-500/20 text-sky-700 dark:text-sky-300",
    epic: "bg-violet-500/25 text-violet-700 dark:text-violet-200",
    legendary: "bg-amber-400/30 text-amber-700 dark:text-amber-200",
    "streak-wins": "bg-orange-500/20 text-orange-600 dark:text-orange-300",
    "streak-unbeaten": "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300",
    "streak-scoring": "bg-primary/15 text-primary",
    "streak-involved": "bg-sky-500/20 text-sky-700 dark:text-sky-300",
    "streak-mvp": "bg-amber-400/30 text-amber-700 dark:text-amber-200",
    win: "bg-success/20 text-success",
    loss: "bg-error/15 text-error",
    neutral: "bg-base-300 text-base-content/70",
    off: "bg-base-300 text-base-content/50",
    account: "bg-primary/15 text-primary",
    chat: "bg-sky-500/20 text-sky-700 dark:text-sky-300",
    fit: "bg-violet-500/20 text-violet-700 dark:text-violet-200",
    warning: "bg-warning/20 text-warning",
    star: "bg-amber-400/30 text-amber-700 dark:text-amber-200",
    live: "bg-red-500/20 text-red-700 dark:text-red-300",
}

/** La rareza de un logro, en texto */
export const RARITY_TEXT: Record<AchievementRarity, string> = {
    common: "text-base-content/60",
    rare: "text-sky-700 dark:text-sky-300",
    epic: "text-violet-700 dark:text-violet-300",
    legendary: "text-amber-700 dark:text-amber-300",
}
