import { aPodcast } from '@/test/fixtures'
import { matchesPodcast, snippetParts } from './search'

it('finds podcasts by name or author, whatever the case', () => {
    const podcast = aPodcast({ name: 'Lage der Nation', author: 'Philip & Ulf' })

    expect(matchesPodcast(podcast, 'NATION')).toBe(true)
    expect(matchesPodcast(podcast, 'ulf')).toBe(true)
    expect(matchesPodcast(podcast, 'sport')).toBe(false)
})

it('splits a snippet at the matches and shows other tags as text', () => {
    expect(snippetParts('about <b>ransomware</b> and <i>')).toEqual([
        { text: 'about ', match: false },
        { text: 'ransomware', match: true },
        { text: ' and <i>', match: false },
    ])
})
