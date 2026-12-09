import { toDirectoryHits } from './directory'

it('maps iTunes results and skips entries without an id', () => {
    const data = {
        resultCount: 2,
        results: [
            {
                collectionId: 1,
                collectionName: 'Lage',
                artistName: 'Ulf',
                primaryGenreName: 'News',
                artworkUrl60: 'small.jpg',
            },
            { trackName: 'kein Podcast' },
        ],
    }

    expect(toDirectoryHits('itunes', data)).toEqual([
        { id: 1, title: 'Lage', author: 'Ulf', genre: 'News', image: 'small.jpg' },
    ])
})

it('maps Podindex feeds, with the owner when there is no author', () => {
    const data = { feeds: [{ id: 7, title: 'Index', ownerName: 'Owner', image: 'i.jpg' }] }

    expect(toDirectoryHits('podindex', data)).toEqual([{ id: 7, title: 'Index', author: 'Owner', image: 'i.jpg' }])
})

it('ignores an answer of the other directory', () => {
    expect(toDirectoryHits('podindex', { results: [{ collectionId: 1 }] })).toEqual([])
    expect(toDirectoryHits('itunes', null)).toEqual([])
})
