import type { components } from '@/schema';

type History = components['schemas']['EpisodeDto'] | null | undefined;

/** How far into the episode the listener is, from 0 to 1; 0 without a history. */
export const listenedFraction = (history: History, fallbackTotal?: number) => {
    const total = history?.total || fallbackTotal || 0;
    return total ? Math.min(1, Math.max(0, (history?.position ?? 0) / total)) : 0;
};

/** Started but not finished. */
export const isInProgress = (history: History, fallbackTotal?: number) => {
    const fraction = listenedFraction(history, fallbackTotal);
    return fraction > 0 && fraction < 0.98;
};

/** Whole minutes still to go, at least 1 while anything is left. */
export const minutesLeft = (history: History, fallbackTotal?: number) => {
    const total = history?.total || fallbackTotal || 0;
    if (!total) return 0;
    const seconds = total - (history?.position ?? 0);
    return seconds > 0 ? Math.max(1, Math.round(seconds / 60)) : 0;
};

/** 1:05:09 or 5:09. */
export const formatTime = (seconds: number): string => {
    if (!seconds || seconds <= 0 || !Number.isFinite(seconds)) return '0:00';
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    const mm = h > 0 ? m.toString().padStart(2, '0') : m.toString();
    return `${h > 0 ? `${h}:` : ''}${mm}:${s.toString().padStart(2, '0')}`;
};
