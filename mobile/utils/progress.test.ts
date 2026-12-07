import { describe, expect, it } from 'vitest';
import { formatTime, isInProgress, listenedFraction, minutesLeft } from './progress';

const history = (position: number, total: number) => ({
    podcast: '',
    episode: '',
    timestamp: '',
    guid: '',
    action: 'play' as const,
    started: 0,
    position,
    total,
    device: 'mobile',
});

describe('progress', () => {
    it('is 0 without a history and clamps to 0..1', () => {
        expect(listenedFraction(undefined)).toBe(0);
        expect(listenedFraction(history(30, 60))).toBe(0.5);
        expect(listenedFraction(history(90, 60))).toBe(1);
    });

    it('falls back to the episode length when the history has no total', () => {
        expect(listenedFraction(history(30, 0), 120)).toBe(0.25);
    });

    it('counts started but unfinished episodes as in progress', () => {
        expect(isInProgress(history(0, 600))).toBe(false);
        expect(isInProgress(history(300, 600))).toBe(true);
        expect(isInProgress(history(599, 600))).toBe(false);
    });

    it('rounds the minutes left up to at least one', () => {
        expect(minutesLeft(history(590, 600))).toBe(1);
        expect(minutesLeft(history(0, 600))).toBe(10);
        expect(minutesLeft(history(600, 600))).toBe(0);
    });

    it('formats times with hours only when needed', () => {
        expect(formatTime(0)).toBe('0:00');
        expect(formatTime(309)).toBe('5:09');
        expect(formatTime(3909)).toBe('1:05:09');
    });
});
