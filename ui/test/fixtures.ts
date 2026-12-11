import type { components } from '../schema'

type User = components['schemas']['UserWithApiKey']
type Config = components['schemas']['ConfigModel']

export const aUser = (overrides: Partial<User> = {}): User => ({
    id: 'user-1',
    username: 'alice',
    role: 'user',
    createdAt: '2026-01-01T00:00:00Z',
    explicitConsent: true,
    readOnly: false,
    apiKey: 'api-key',
    ...overrides,
})

export const aConfig = (overrides: Partial<Config> = {}): Config => ({
    basicAuth: false,
    oidcConfigured: false,
    mopidyIntegrationEnabled: false,
    podindexConfigured: false,
    reverseProxy: false,
    transcriptionEnabled: false,
    pollingIntervalDefault: 10080,
    rssFeed: 'http://localhost:3000/rss',
    serverUrl: 'http://localhost:3000/',
    wsUrl: 'ws://localhost:3000/',
    ...overrides,
})

type Podcast = components['schemas']['PodcastDto']
type EpisodeWithHistory = components['schemas']['PodcastEpisodeWithHistory']

export const aPodcast = (overrides: Partial<Podcast> = {}): Podcast => ({
    id: 'podcast-1',
    name: 'Fixture Podcast',
    active: true,
    favorites: false,
    directory_id: 'dir-1',
    directory_name: 'fixture-podcast',
    image_url: 'http://localhost:3000/cover.jpg',
    original_image_url: 'http://example.com/cover.jpg',
    podfetch_feed: 'http://localhost:3000/rss/podcast-1',
    rssfeed: 'http://example.com/feed.xml',
    tags: [],
    ...overrides,
})

export const anEpisode = (
    overrides: Partial<EpisodeWithHistory['podcastEpisode']> = {},
    history?: EpisodeWithHistory['podcastHistoryItem'],
): EpisodeWithHistory => ({
    podcastEpisode: {
        id: `id-${overrides.episode_id ?? 'ep-1'}`,
        episode_id: 'ep-1',
        podcast_id: 'podcast-1',
        name: 'Episode 1',
        guid: 'guid-1',
        description: 'An episode',
        date_of_recording: '2026-01-01T00:00:00Z',
        deleted: false,
        episode_numbering_processed: false,
        image_url: 'http://example.com/ep.jpg',
        local_image_url: 'http://localhost:3000/ep.jpg',
        local_url: 'http://localhost:3000/ep.mp3',
        url: 'http://example.com/ep.mp3',
        status: false,
        total_time: 600,
        ...overrides,
    },
    podcastHistoryItem: history,
})
