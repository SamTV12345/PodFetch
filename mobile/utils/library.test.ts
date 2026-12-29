import { aPodcast } from '@/test/fixtures'
import { gridColumns, type LibrarySort, libraryPodcasts } from './library'

const podcasts = [
    aPodcast({ id: 'z', name: 'Zeitsprung' }),
    aPodcast({ id: 'a', name: 'ärztefunk', author: 'Dr. Kim' }),
    aPodcast({ id: 'b', name: 'Bits' }),
    aPodcast({ id: 'n', name: 'Neu ohne Folgen' }),
]
const overview = [
    { podcastId: 'z', unplayed: 3, newestEpisode: '2026-03-01T00:00:00Z' },
    { podcastId: 'a', unplayed: 0, newestEpisode: '2026-04-01T00:00:00Z' },
    { podcastId: 'b', unplayed: 3, newestEpisode: '2026-02-01T00:00:00Z' },
]
const ids = (query: string, sort: LibrarySort) =>
    libraryPodcasts(podcasts, overview, query, sort).map((item) => item.podcast.id)

it('sorts by name, newest episode or unplayed episodes', () => {
    expect(ids('', 'name')).toEqual(['a', 'b', 'n', 'z'])
    expect(ids('', 'updated')).toEqual(['a', 'z', 'b', 'n'])
    expect(ids('', 'unplayed')).toEqual(['b', 'z', 'a', 'n'])
})

it('finds podcasts by name and author', () => {
    expect(ids(' zeit ', 'name')).toEqual(['z'])
    expect(ids('kim', 'name')).toEqual(['a'])
    expect(ids('xyz', 'name')).toEqual([])
})

it('shows three columns on a phone and more on a tablet', () => {
    expect(gridColumns(360 - 36, 14)).toBe(3)
    expect(gridColumns(430 - 36, 14)).toBe(3)
    expect(gridColumns(800 - 36, 14)).toBe(7)
    expect(gridColumns(200, 14)).toBe(2)
})
