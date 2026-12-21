import { fireEvent, render, screen } from '@testing-library/react-native'
import { useStore } from '@/store/store'
import { COVER_RETRIES, Cover, coverCandidates } from './Cover'

beforeEach(() => useStore.setState({ serverUrl: 'https://pod.example/' }))

/** Lets the shown image fail until it has been given up on. */
const failForGood = async () => {
    for (let attempt = 0; attempt <= COVER_RETRIES; attempt++) await fireEvent(screen.getByTestId('cover'), 'error')
}

it('falls back to the podcast cover and then the server default when images fail', async () => {
    await render(<Cover sources={['https://feed.example/gone.jpg', 'https://pod.example/cover.jpg']} />)
    expect(screen.getByTestId('cover').props.source).toEqual({ uri: 'https://feed.example/gone.jpg' })

    await failForGood()
    expect(screen.getByTestId('cover').props.source).toEqual({ uri: 'https://pod.example/cover.jpg' })
    await failForGood()
    expect(screen.getByTestId('cover').props.source).toEqual({ uri: 'https://pod.example/ui/default.jpg' })
})

it('tries a failed image again before giving up on it', async () => {
    await render(<Cover sources={['https://feed.example/slow.jpg', 'https://pod.example/cover.jpg']} />)

    for (let attempt = 0; attempt < COVER_RETRIES; attempt++) {
        await fireEvent(screen.getByTestId('cover'), 'error')
        expect(screen.getByTestId('cover').props.source).toEqual({ uri: 'https://feed.example/slow.jpg' })
    }
    await fireEvent(screen.getByTestId('cover'), 'error')
    expect(screen.getByTestId('cover').props.source).toEqual({ uri: 'https://pod.example/cover.jpg' })
})

it('shows a tile with the first letter of the label when no image loads', async () => {
    await render(<Cover sources={['https://feed.example/gone.jpg']} label="  lage der Nation" />)

    await failForGood() // the feed's image
    await failForGood() // the server default
    expect(screen.queryByTestId('cover')).not.toBeOnTheScreen()
    expect(screen.getByText('L')).toBeOnTheScreen()
})

it('shows a question mark on the tile when there is no label', async () => {
    await render(<Cover sources={[]} />)
    await failForGood()

    expect(screen.getByText('?')).toBeOnTheScreen()
})

it('skips blanks and repeats', () => {
    expect(coverCandidates(['x.jpg', '', undefined, 'x.jpg'], null)).toEqual(['x.jpg'])
})
