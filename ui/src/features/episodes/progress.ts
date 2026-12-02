import type { components } from '../../../schema'

type History = components['schemas']['EpisodeDto'] | null | undefined

/** How far into the episode the listener is, from 0 to 1; 0 without a history. */
export const listenedFraction = (history: History) =>
    history?.total ? Math.min(1, Math.max(0, (history.position ?? 0) / history.total)) : 0

/** Started but not finished. */
export const isInProgress = (history: History) => {
    const fraction = listenedFraction(history)
    return fraction > 0 && fraction < 0.98
}

/** Whole minutes still to go, at least 1 while anything is left. */
export const minutesLeft = (history: History) => {
    if (!history?.total) return 0
    const seconds = history.total - (history.position ?? 0)
    return seconds > 0 ? Math.max(1, Math.round(seconds / 60)) : 0
}
