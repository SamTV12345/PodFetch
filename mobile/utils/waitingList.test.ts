import { anEpisode } from '@/test/fixtures'
import { type QueuedEpisode, remainingMinutes, sorted } from './waitingList'

const item = (id: string, total_time: number, date_of_recording: string, position = 0) => ({
    podcastEpisode: anEpisode({ id, total_time, date_of_recording }),
    podcastHistoryItem: { position, total: total_time } as never,
})

const items = [
    item('a', 3600, '2026-02-01T00:00:00Z', 1800),
    item('b', 600, '2026-03-01T00:00:00Z'),
    item('c', 1200, '2026-01-01T00:00:00Z', 1200),
]
const ids = (list: QueuedEpisode[]) => list.map((entry) => entry.podcastEpisode.id)

it('counts what is left, not what was heard', () => {
    expect(remainingMinutes(items)).toBe(40)
    expect(remainingMinutes([])).toBe(0)
})

it('sorts by date and by length', () => {
    expect(ids(sorted(items, 'newest'))).toEqual(['b', 'a', 'c'])
    expect(ids(sorted(items, 'oldest'))).toEqual(['c', 'a', 'b'])
    expect(ids(sorted(items, 'shortest'))).toEqual(['b', 'c', 'a'])
    expect(ids(items)).toEqual(['a', 'b', 'c'])
})
