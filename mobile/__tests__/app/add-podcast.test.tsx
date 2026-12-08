import { act, fireEvent, screen, waitFor } from '@testing-library/react-native'
import * as DocumentPicker from 'expo-document-picker'
import { router } from 'expo-router'
import { Alert, type AlertButton } from 'react-native'
import AddPodcastScreen from '@/app/add-podcast'
import { useStore } from '@/store/store'
import { mockApi, requestsTo } from '@/test/api'
import { textFiles } from '@/test/fileSystem'
import { renderWithProviders } from '@/test/render'

jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }))

const ITUNES_SEARCH = 'GET /api/v1/podcasts/0/{podcast}/search'
const PODINDEX_SEARCH = 'GET /api/v1/podcasts/1/{podcast}/search'

const itunesHit = (collectionId: number, collectionName: string) => ({
    collectionId,
    collectionName,
    artistName: 'Autorin',
    primaryGenreName: 'News',
    artworkUrl100: 'https://img.example/100.jpg',
})

const answerAlert = async (alert: jest.SpyInstance, label: string) => {
    const buttons = alert.mock.calls.at(-1)?.[2] as AlertButton[]
    await act(async () => {
        await buttons.find((button) => button.text === label)?.onPress?.()
    })
}

const search = async (query: string) => {
    await fireEvent.changeText(screen.getByPlaceholderText('search-podcast-placeholder'), query)
    await fireEvent.press(screen.getByRole('button', { name: 'search' }))
}

let alert: jest.SpyInstance
beforeEach(() => {
    useStore.setState({
        serverUrl: 'https://pod.example',
        authType: 'none',
        serverConfig: { podindexConfigured: true } as never,
    })
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
    jest.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => jest.restoreAllMocks())

describe('iTunes', () => {
    it('finds podcasts and adds one', async () => {
        mockApi({
            [ITUNES_SEARCH]: {
                json: { resultCount: 2, results: [itunesHit(1, 'Lage der Nation'), itunesHit(2, 'Logbuch')] },
            },
            'POST /api/v1/podcasts/itunes': { json: {} },
        })
        await renderWithProviders(<AddPodcastScreen />)

        await search('  lage ')

        expect(await screen.findByText('Lage der Nation')).toBeOnTheScreen()
        expect(requestsTo(ITUNES_SEARCH)[0].path).toBe('/api/v1/podcasts/0/lage/search')
        expect(screen.getByText('search-results:2')).toBeOnTheScreen()

        await fireEvent.press(screen.getAllByRole('button', { name: 'add-podcast-button' })[0])
        await waitFor(() => expect(alert).toHaveBeenCalledWith('success', 'podcast-added', expect.any(Array)))
        expect(requestsTo('POST /api/v1/podcasts/itunes')[0].body).toEqual({ trackId: 1, userId: 0 })

        await answerAlert(alert, 'OK')
        expect(router.back).toHaveBeenCalled()
    })

    it('only says "no results" after searching, not while typing', async () => {
        mockApi({ [ITUNES_SEARCH]: { json: { resultCount: 0, results: [] } } })
        await renderWithProviders(<AddPodcastScreen />)

        await fireEvent.changeText(screen.getByPlaceholderText('search-podcast-placeholder'), 'gibt es nicht')
        expect(screen.queryByText('no-results')).toBeNull()

        await fireEvent.press(screen.getByRole('button', { name: 'search' }))
        expect(await screen.findByText('no-results')).toBeOnTheScreen()

        await fireEvent.changeText(screen.getByPlaceholderText('search-podcast-placeholder'), 'etwas anderes')
        expect(screen.queryByText('no-results')).toBeNull()
    })

    it('reports a failed search', async () => {
        mockApi({ [ITUNES_SEARCH]: { status: 502, json: {} } })
        await renderWithProviders(<AddPodcastScreen />)

        await search('lage')

        await waitFor(() => expect(alert).toHaveBeenCalledWith('error', 'search-failed'))
    })

    it('reports a podcast the server could not add', async () => {
        mockApi({
            [ITUNES_SEARCH]: { json: { resultCount: 1, results: [itunesHit(1, 'Lage der Nation')] } },
            'POST /api/v1/podcasts/itunes': { status: 500, json: {} },
        })
        await renderWithProviders(<AddPodcastScreen />)
        await search('lage')

        await fireEvent.press(await screen.findByRole('button', { name: 'add-podcast-button' }))

        await waitFor(() => expect(alert).toHaveBeenCalledWith('error', 'add-podcast-failed'))
        expect(router.back).not.toHaveBeenCalled()
    })
})

describe('Podindex', () => {
    it('searches the podcast index and adds a feed', async () => {
        mockApi({
            [PODINDEX_SEARCH]: { json: { feeds: [{ id: 77, title: 'Index-Podcast', author: 'Jemand', image: '' }] } },
            'POST /api/v1/podcasts/podindex': { json: {} },
        })
        await renderWithProviders(<AddPodcastScreen />)
        await fireEvent.press(screen.getByRole('tab', { name: 'Podindex' }))

        await search('index')
        await fireEvent.press(await screen.findByRole('button', { name: 'add-podcast-button' }))

        await waitFor(() =>
            expect(requestsTo('POST /api/v1/podcasts/podindex')[0]?.body).toEqual({ trackId: 77, userId: 0 }),
        )
    })

    it('is not available when the server has no Podindex key', async () => {
        useStore.setState({ serverConfig: { podindexConfigured: false } as never })

        await renderWithProviders(<AddPodcastScreen />)

        expect(screen.getByRole('tab', { name: 'Podindex' })).toBeDisabled()
        expect(screen.getByText('podindex-not-configured')).toBeOnTheScreen()
    })
})

describe('RSS', () => {
    it('adds a feed by its address', async () => {
        mockApi({ 'POST /api/v1/podcasts/feed': { json: {} } })
        await renderWithProviders(<AddPodcastScreen />)
        await fireEvent.press(screen.getByRole('tab', { name: 'RSS' }))
        expect(screen.getByRole('button', { name: 'add-podcast-button' })).toBeDisabled()

        await fireEvent.changeText(
            screen.getByPlaceholderText('https://example.com/podcast/feed.xml'),
            ' https://feed.example/rss ',
        )
        await fireEvent.press(screen.getByRole('button', { name: 'add-podcast-button' }))

        await waitFor(() => expect(alert).toHaveBeenCalledWith('success', 'podcast-added', expect.any(Array)))
        expect(requestsTo('POST /api/v1/podcasts/feed')[0].body).toEqual({ rssFeedUrl: 'https://feed.example/rss' })
    })
})

describe('OPML', () => {
    const pick = (uri: string) =>
        jest.mocked(DocumentPicker.getDocumentAsync).mockResolvedValue({
            canceled: false,
            assets: [{ uri, name: 'export.opml', mimeType: 'text/x-opml', lastModified: 0 }],
        } as never)

    it('imports the subscriptions of another app', async () => {
        textFiles.set(
            'file:///cache/export.opml',
            '<opml><body><outline xmlUrl="https://a.example/rss"/></body></opml>',
        )
        pick('file:///cache/export.opml')
        mockApi({ 'POST /api/v1/podcasts/opml': { json: {} } })
        await renderWithProviders(<AddPodcastScreen />)
        await fireEvent.press(screen.getByRole('tab', { name: 'OPML' }))

        await fireEvent.press(screen.getByRole('button', { name: 'select-file' }))

        await waitFor(() => expect(alert).toHaveBeenCalledWith('success', 'opml-imported', expect.any(Array)))
        expect(requestsTo('POST /api/v1/podcasts/opml')[0].body).toEqual({
            content: '<opml><body><outline xmlUrl="https://a.example/rss"/></body></opml>',
        })
    })

    it('does nothing when no file is picked', async () => {
        jest.mocked(DocumentPicker.getDocumentAsync).mockResolvedValue({ canceled: true, assets: null } as never)
        await renderWithProviders(<AddPodcastScreen />)
        await fireEvent.press(screen.getByRole('tab', { name: 'OPML' }))

        await fireEvent.press(screen.getByRole('button', { name: 'select-file' }))

        expect(requestsTo('POST /api/v1/podcasts/opml')).toEqual([])
        expect(alert).not.toHaveBeenCalled()
    })

    it('reports a file that cannot be read', async () => {
        pick('file:///cache/missing.opml')
        await renderWithProviders(<AddPodcastScreen />)
        await fireEvent.press(screen.getByRole('tab', { name: 'OPML' }))

        await fireEvent.press(screen.getByRole('button', { name: 'select-file' }))

        await waitFor(() => expect(alert).toHaveBeenCalledWith('error', 'opml-import-failed'))
    })
})
