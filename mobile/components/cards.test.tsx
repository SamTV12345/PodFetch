import { fireEvent, screen } from '@testing-library/react-native'
import { router } from 'expo-router'
import { useStore } from '@/store/store'
import { anEpisode, aPodcast } from '@/test/fixtures'
import { renderWithProviders } from '@/test/render'
import { PodcastCard } from './PodcastCard'
import { PodcastEpisodeCard } from './PodcastEpisodeCard'
import { TimelineEpisodeCard } from './TimelineEpisodeCard'

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }))

beforeEach(() => useStore.setState({ podcastEpisodeRecord: undefined, audioPlayer: undefined }))

it('PodcastCard opens the podcast page', async () => {
    await renderWithProviders(<PodcastCard podcast={aPodcast({ id: '7', name: 'Logbuch Netzpolitik' })} />)

    await fireEvent.press(screen.getByRole('link', { name: 'Logbuch Netzpolitik' }))

    expect(router.push).toHaveBeenCalledWith({ pathname: '/podcasts/[id]/details', params: { id: '7' } })
})

describe('PodcastEpisodeCard', () => {
    const watched = {
        podcastEpisode: anEpisode({ name: 'Folge 12', total_time: 3600 }),
        podcast: aPodcast({ name: 'Der Podcast' }),
        episode: { position: 900, total: 3600 },
    } as never

    it('shows how far the episode was listened to', async () => {
        await renderWithProviders(<PodcastEpisodeCard podcastEpisode={watched} />)

        expect(screen.getByText('Folge 12')).toBeOnTheScreen()
        expect(screen.getByText('Der Podcast')).toBeOnTheScreen()
        expect(screen.getByRole('progressbar')).toHaveAccessibilityValue({ min: 0, max: 100, now: 25 })
    })

    it('continues the episode on tap', async () => {
        await renderWithProviders(<PodcastEpisodeCard podcastEpisode={watched} />)

        await fireEvent.press(screen.getByRole('button', { name: 'Folge 12' }))

        expect(useStore.getState().podcastEpisodeRecord).toBe(watched)
    })
})

describe('TimelineEpisodeCard', () => {
    const timeline = (history: object | null = null) =>
        ({
            podcast_episode: anEpisode({ name: 'Neu', total_time: 1800, url: 'https://cdn.example/neu.mp3' }),
            podcast: aPodcast({ name: 'Der Podcast', rssfeed: 'https://feed.example/rss' }),
            history,
        }) as never

    it('shows podcast and length of a new episode', async () => {
        await renderWithProviders(<TimelineEpisodeCard episode={timeline()} />)

        expect(screen.getByText('Neu')).toBeOnTheScreen()
        expect(screen.getByText('Der Podcast · minutes-short')).toBeOnTheScreen()
    })

    it('plays a new episode from the start', async () => {
        await renderWithProviders(<TimelineEpisodeCard episode={timeline()} />)

        await fireEvent.press(screen.getByRole('button', { name: 'Neu' }))

        expect(useStore.getState().podcastEpisodeRecord?.episode).toMatchObject({
            position: 0,
            podcast: 'https://feed.example/rss',
            episode: 'https://cdn.example/neu.mp3',
            total: 1800,
        })
    })

    it('resumes from the history when there is one', async () => {
        await renderWithProviders(<TimelineEpisodeCard episode={timeline({ position: 600, total: 1800 })} />)

        await fireEvent.press(screen.getByRole('button', { name: 'Neu' }))

        expect(useStore.getState().podcastEpisodeRecord?.episode.position).toBe(600)
    })
})
