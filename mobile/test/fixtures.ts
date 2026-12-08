import type { components } from '@/schema'

type Episode = components['schemas']['PodcastEpisodeDto']
type Podcast = components['schemas']['PodcastDto']

export const anEpisode = (overrides: Partial<Episode> = {}): Episode => ({
    id: '1',
    episode_id: 'ep-1',
    podcast_id: 'pod-1',
    guid: 'guid-1',
    name: 'Folge 1',
    description: 'Beschreibung',
    url: 'https://cdn.example/episode-1.mp3',
    local_url: '',
    image_url: 'https://cdn.example/episode-1.jpg',
    local_image_url: '',
    total_time: 1800,
    date_of_recording: '2026-01-01T00:00:00Z',
    deleted: false,
    episode_numbering_processed: true,
    status: false,
    ...overrides,
})

export const aPodcast = (overrides: Partial<Podcast> = {}): Podcast => ({
    id: 'pod-1',
    name: 'Der Podcast',
    active: true,
    directory_id: 'dir',
    directory_name: 'der-podcast',
    favorites: false,
    image_url: 'https://cdn.example/podcast.jpg',
    original_image_url: 'https://cdn.example/podcast.jpg',
    podfetch_feed: '',
    rssfeed: 'https://feed.example/rss',
    tags: [],
    ...overrides,
})
