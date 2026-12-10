import { fireEvent, render, screen } from '@testing-library/react-native'
import { useStore } from '@/store/store'
import { Cover, coverCandidates } from './Cover'

beforeEach(() => useStore.setState({ serverUrl: 'https://pod.example/' }))

it('falls back to the podcast cover and then the server default when images fail', async () => {
    await render(<Cover sources={['https://feed.example/gone.jpg', 'https://pod.example/cover.jpg']} />)
    const cover = screen.getByTestId('cover')
    expect(cover.props.source).toEqual({ uri: 'https://feed.example/gone.jpg' })

    await fireEvent(cover, 'error')
    expect(screen.getByTestId('cover').props.source).toEqual({ uri: 'https://pod.example/cover.jpg' })
    await fireEvent(screen.getByTestId('cover'), 'error')
    expect(screen.getByTestId('cover').props.source).toEqual({ uri: 'https://pod.example/ui/default.jpg' })
    // Nothing left: the background shows instead of a broken image.
    await fireEvent(screen.getByTestId('cover'), 'error')
    expect(screen.getByTestId('cover').props.source).toBeUndefined()
})

it('skips blanks and repeats', () => {
    expect(coverCandidates(['x.jpg', '', undefined, 'x.jpg'], null)).toEqual(['x.jpg'])
})
