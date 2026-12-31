import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'
import type { components } from '../../../schema'
import { API, apiGet } from '../../../test/api'
import { server } from '../../../test/msw/server'
import { renderWithProviders } from '../../../test/render'
import { SettingsData } from './SettingsData'

type Setting = components['schemas']['Setting']

const settings: Setting = {
    id: '1',
    autoCleanup: false,
    autoCleanupDays: 30,
    autoDownload: true,
    autoTranscodeOpus: false,
    autoUpdate: true,
    directPaths: false,
    episodeFormat: '{}',
    podcastFormat: '{}',
    podcastPrefill: 5,
    replaceInvalidCharacters: true,
    replacementStrategy: 'remove',
    useExistingFilename: false,
    useOneCoverForAllEpisodes: false,
}

describe('SettingsData', () => {
    it('keeps edits as a draft until they are saved', async () => {
        let saved: Setting | undefined
        server.use(
            apiGet('/api/v1/settings', settings),
            http.put(`${API}/api/v1/settings`, async ({ request }) => {
                saved = (await request.json()) as Setting
                return HttpResponse.json(saved)
            }),
        )
        const { queryClient } = renderWithProviders(<SettingsData />)
        const autoUpdate = await screen.findByRole('switch', { name: /Automatically update podcasts/ })
        await waitFor(() => expect(autoUpdate).toBeChecked())

        await userEvent.click(autoUpdate)

        expect(autoUpdate).not.toBeChecked()
        const cached = queryClient.getQueriesData<Setting>({ queryKey: ['get', '/api/v1/settings'] })
        expect(cached[0]?.[1]?.autoUpdate).toBe(true)

        await userEvent.click(screen.getByRole('button', { name: 'Save' }))

        await waitFor(() => expect(saved?.autoUpdate).toBe(false))
        await waitFor(() =>
            expect(
                queryClient.getQueriesData<Setting>({ queryKey: ['get', '/api/v1/settings'] })[0]?.[1]?.autoUpdate,
            ).toBe(false),
        )
    })

    it('turns on the same loudness for all episodes', async () => {
        let saved: Setting | undefined
        server.use(
            apiGet('/api/v1/settings', settings),
            http.put(`${API}/api/v1/settings`, async ({ request }) => {
                saved = (await request.json()) as Setting
                return HttpResponse.json(saved)
            }),
        )
        renderWithProviders(<SettingsData />)

        await userEvent.click(await screen.findByRole('switch', { name: /Same loudness/ }))
        await userEvent.click(screen.getByRole('button', { name: 'Save' }))

        await waitFor(() => expect(saved?.normalizeLoudness).toBe(true))
    })

    it('sets the User-Agent, an emptied field meaning a browser', async () => {
        let saved: Setting | undefined
        server.use(
            apiGet('/api/v1/settings', settings),
            http.put(`${API}/api/v1/settings`, async ({ request }) => {
                saved = (await request.json()) as Setting
                return HttpResponse.json(saved)
            }),
        )
        renderWithProviders(<SettingsData />)
        const field = await screen.findByRole('textbox', { name: /User-Agent/ })
        expect(field).toHaveAttribute('placeholder', 'Like a current Chrome')

        await userEvent.type(field, 'PodFetch')
        await userEvent.click(screen.getByRole('button', { name: 'Save' }))
        await waitFor(() => expect(saved?.userAgent).toBe('PodFetch'))

        await userEvent.clear(field)
        await userEvent.click(screen.getByRole('button', { name: 'Save' }))
        await waitFor(() => expect(saved?.userAgent).toBeNull())
    })

    it('sets how often feeds are checked as a number and a unit, Standard meaning POLLING_INTERVAL', async () => {
        let saved: Setting | undefined
        server.use(
            apiGet('/api/v1/settings', settings),
            http.put(`${API}/api/v1/settings`, async ({ request }) => {
                saved = (await request.json()) as Setting
                return HttpResponse.json(saved)
            }),
        )
        renderWithProviders(<SettingsData />)

        const unit = await screen.findByRole('combobox', { name: 'Check for new episodes every' })
        expect(unit).toHaveTextContent('Standard (1 week)')
        expect(screen.queryByRole('spinbutton', { name: 'Number' })).not.toBeInTheDocument()

        await userEvent.click(unit)
        await userEvent.click(await screen.findByRole('option', { name: 'Days' }))
        const amount = screen.getByRole('spinbutton', { name: 'Number' })
        expect(amount).toHaveValue(1)
        await userEvent.clear(amount)
        await userEvent.type(amount, '3')
        await userEvent.click(screen.getByRole('button', { name: 'Save' }))
        await waitFor(() => expect(saved?.pollingInterval).toBe(3 * 24 * 60))

        // Typing 60 minutes stays 60 minutes; it isn't turned into 1 hour.
        await userEvent.click(unit)
        await userEvent.click(await screen.findByRole('option', { name: 'Minutes' }))
        await userEvent.clear(amount)
        await userEvent.type(amount, '60')
        expect(unit).toHaveTextContent('Minutes')
        await userEvent.click(screen.getByRole('button', { name: 'Save' }))
        await waitFor(() => expect(saved?.pollingInterval).toBe(60))

        await userEvent.click(unit)
        await userEvent.click(await screen.findByRole('option', { name: 'Standard (1 week)' }))
        await userEvent.click(screen.getByRole('button', { name: 'Save' }))
        await waitFor(() => expect(saved?.pollingInterval).toBeNull())
    })
})
