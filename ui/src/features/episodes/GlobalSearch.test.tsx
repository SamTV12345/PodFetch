import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiGet } from '../../../test/api'
import { anEpisode, aPodcast } from '../../../test/fixtures'
import { server } from '../../../test/msw/server'
import { renderWithProviders } from '../../../test/render'
import useAudioPlayer from '../player/AudioPlayerSlice'
import { MediaSlot, useMediaElement } from '../player/PlayerProvider'
import { GlobalSearch, snippetToSafeHtml } from './GlobalSearch'

const darknet = aPodcast({ id: 'p-dark', name: 'Darknet Diaries', author: 'Jack Rhysider' })
const radiolab = aPodcast({ id: 'p-radio', name: 'Radiolab', author: 'WNYC Studios' })
const conti = anEpisode({
    id: 'ep-conti',
    episode_id: 'conti',
    podcast_id: 'p-dark',
    name: '180: Conti',
    description: '<p>The <b>ransomware</b> gang that ran like a company.</p>',
    total_time: 3780,
    local_url: 'http://localhost/conti.mp3',
}).podcastEpisode

let media: HTMLMediaElement
const MediaProbe = () => {
    media = useMediaElement()
    return null
}

const Location = () => <span data-testid="location">{useLocation().pathname}</span>

const setup = () => {
    server.use(
        apiGet('/api/v1/podcasts', [darknet, radiolab]),
        apiGet('/api/v1/podcasts/{podcast}/query', ({ podcast }) => (podcast === 'ransomware' ? [conti] : [])),
        apiGet('/api/v1/transcripts/search', [
            {
                episodeId: 'ep-conti',
                episode: conti,
                hits: [
                    {
                        rank: 1,
                        snippet: 'they deployed <b>ransomware</b> on a Friday',
                        startMs: 754000,
                        transcriptId: 't1',
                    },
                    { rank: 2, snippet: 'paying the <b>ransomware</b> crew', startMs: 1810000, transcriptId: 't1' },
                    { rank: 3, snippet: 'a third hit that is not shown', startMs: 2000000, transcriptId: 't1' },
                ],
            },
        ]),
    )
    const onDone = vi.fn()
    renderWithProviders(
        <>
            <MediaProbe />
            <MediaSlot />
            <Routes>
                <Route path="*" element={<GlobalSearch onDone={onDone} />} />
            </Routes>
            <Location />
        </>,
    )
    vi.spyOn(media, 'play').mockResolvedValue()
    vi.spyOn(media, 'load').mockImplementation(() => {})
    vi.spyOn(media, 'pause').mockImplementation(() => {})
    return { onDone }
}

const search = async (text: string) => {
    await userEvent.type(screen.getByRole('combobox', { name: 'Search podcasts, episodes, transcripts' }), text)
}

afterEach(() => {
    useAudioPlayer.setState(useAudioPlayer.getInitialState())
    vi.restoreAllMocks()
})

describe('GlobalSearch', () => {
    it('shows a hint, no results, before something was typed', () => {
        setup()
        expect(screen.queryByRole('option')).not.toBeInTheDocument()
        expect(screen.getByText('Find podcasts, episodes and anything said in them.')).toBeInTheDocument()
    })

    it('finds episodes and what was said in them, with a short description instead of the feed HTML', async () => {
        setup()
        await search('ransomware')

        const said = await screen.findByRole('group', { name: 'Said in episodes' })
        expect(within(said).getByRole('option', { name: 'Play from 12:34' })).toHaveTextContent(
            'they deployed ransomware on a Friday',
        )
        expect(within(said).getByRole('option', { name: 'Play from 30:10' })).toBeInTheDocument()
        expect(within(said).queryByText(/a third hit/)).not.toBeInTheDocument()

        const episodes = screen.getByRole('group', { name: 'Episodes' })
        const row = within(episodes).getByRole('option', { name: /180: Conti/ })
        expect(row).toHaveTextContent('Darknet Diaries')
        expect(row).toHaveTextContent('63 min')
        expect(row).toHaveTextContent('The ransomware gang that ran like a company.')
        expect(row.querySelector('p, b')).toBeNull()

        expect(screen.queryByRole('group', { name: 'Podcasts' })).not.toBeInTheDocument()
    })

    it('finds subscriptions by name or author and opens them', async () => {
        const { onDone } = setup()
        await search('wnyc')

        const podcasts = await screen.findByRole('group', { name: 'Podcasts' })
        expect(within(podcasts).queryByText('Darknet Diaries')).not.toBeInTheDocument()
        await userEvent.click(within(podcasts).getByRole('option', { name: /Radiolab/ }))

        expect(screen.getByTestId('location')).toHaveTextContent('/podcasts/p-radio/episodes')
        expect(onDone).toHaveBeenCalledOnce()
    })

    it('plays an episode from the moment the words were said', async () => {
        const { onDone } = setup()
        await search('ransomware')

        await userEvent.click(await screen.findByRole('option', { name: 'Play from 12:34' }))

        await waitFor(() => expect(media.play).toHaveBeenCalled())
        expect(useAudioPlayer.getState().metadata?.currentTime).toBe(754)
        expect(onDone).toHaveBeenCalledOnce()
    })

    it('opens an episode', async () => {
        setup()
        await search('ransomware')

        const episodes = await screen.findByRole('group', { name: 'Episodes' })
        await userEvent.click(within(episodes).getByRole('option', { name: /180: Conti/ }))

        expect(screen.getByTestId('location')).toHaveTextContent('/podcasts/p-dark/episodes/ep-conti')
    })

    it('moves through the results with the arrow keys and opens one with Enter', async () => {
        const { onDone } = setup()
        await search('ransomware')
        const input = screen.getByRole('combobox', { name: 'Search podcasts, episodes, transcripts' })

        const said = await screen.findByRole('group', { name: 'Said in episodes' })
        const [first] = within(said).getAllByRole('option')
        if (!first) throw new Error('no result')
        expect(first).toHaveAttribute('aria-selected', 'true')
        expect(input).toHaveAttribute('aria-activedescendant', first.id)

        await userEvent.keyboard('{ArrowDown}')
        const hit = within(said).getByRole('option', { name: 'Play from 12:34' })
        expect(hit).toHaveAttribute('aria-selected', 'true')
        expect(first).toHaveAttribute('aria-selected', 'false')

        // Up from the top goes round to the last result.
        await userEvent.keyboard('{ArrowUp}{ArrowUp}')
        const episodes = screen.getByRole('group', { name: 'Episodes' })
        expect(within(episodes).getByRole('option', { name: /180: Conti/ })).toHaveAttribute('aria-selected', 'true')

        await userEvent.keyboard('{Enter}')
        expect(screen.getByTestId('location')).toHaveTextContent('/podcasts/p-dark/episodes/ep-conti')
        expect(onDone).toHaveBeenCalledOnce()
    })

    it('says when nothing was found', async () => {
        setup()
        server.use(apiGet('/api/v1/transcripts/search', []))
        await search('xylophone')

        expect(await screen.findByText(/No results found for/)).toHaveTextContent('No results found for "xylophone"')
    })
})

describe('snippetToSafeHtml', () => {
    it('keeps the match markers and escapes everything else', () => {
        expect(snippetToSafeHtml('<b>hit</b> <img src=x onerror=alert(1)>').__html).toBe(
            '<b>hit</b> &lt;img src=x onerror=alert(1)&gt;',
        )
    })
})
