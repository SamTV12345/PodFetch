import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { afterEach, describe, expect, it } from 'vitest'
import { getConfigFromHtmlFile } from '@/lib/config'
import type { components } from '../../../schema'
import { API } from '../../../test/api'
import { server } from '../../../test/msw/server'
import { renderWithProviders } from '../../../test/render'
import { SettingsTranscription } from './SettingsTranscription'

type Settings = components['schemas']['TranscriptionSettingsDto']
type Update = components['schemas']['TranscriptionSettingsUpdate']

const off: Settings = {
    baseUrl: '',
    model: 'whisper-1',
    timeoutSeconds: 600,
    hasApiKey: false,
    baseUrlFixed: false,
    modelFixed: false,
    timeoutFixed: false,
    apiKeyFixed: false,
}

/** A small server that keeps the settings and what was sent. */
const setup = (initial: Partial<Settings> = {}) => {
    let current: Settings = { ...off, ...initial }
    const sent: Update[] = []
    server.use(
        http.get(`${API}/api/v1/settings/transcription`, () => HttpResponse.json(current)),
        http.put(`${API}/api/v1/settings/transcription`, async ({ request }) => {
            const { apiKey, ...update } = (await request.json()) as Update
            sent.push({ apiKey, ...update })
            current = { ...current, ...update, hasApiKey: apiKey == null ? current.hasApiKey : apiKey !== '' }
            return HttpResponse.json(current)
        }),
    )
    renderWithProviders(<SettingsTranscription />)
    return sent
}

const save = () => userEvent.click(screen.getByRole('button', { name: 'Save' }))

describe('SettingsTranscription', () => {
    afterEach(() => document.getElementById('config')?.remove())

    it('sets up the service and turns transcriptions on in the open page', async () => {
        const config = document.createElement('div')
        config.id = 'config'
        config.setAttribute('data-config', JSON.stringify({ transcriptionEnabled: false }))
        document.body.append(config)
        const sent = setup()

        await userEvent.type(await screen.findByLabelText('Address of the service'), 'http://speaches:8000')
        await userEvent.type(screen.getByLabelText('API key'), 'secret')
        const limit = screen.getByLabelText('Time limit per episode (seconds)')
        await userEvent.clear(limit)
        await userEvent.type(limit, '7200')
        await save()

        await waitFor(() => expect(sent).toHaveLength(1))
        expect(sent[0]).toEqual({
            baseUrl: 'http://speaches:8000',
            model: 'whisper-1',
            timeoutSeconds: 7200,
            apiKey: 'secret',
        })
        await waitFor(() => expect(getConfigFromHtmlFile()?.transcriptionEnabled).toBe(true))
        expect(screen.getByLabelText('API key')).toHaveValue('')
    })

    it('keeps the stored key unless it is replaced or removed', async () => {
        const sent = setup({ baseUrl: 'http://speaches:8000', hasApiKey: true })
        await screen.findByLabelText('Address of the service')
        await save()
        await waitFor(() => expect(sent).toHaveLength(1))
        expect(sent[0]?.apiKey).toBeNull()

        await userEvent.click(screen.getByRole('switch', { name: 'Remove the stored API key' }))
        await save()
        await waitFor(() => expect(sent).toHaveLength(2))
        expect(sent[1]?.apiKey).toBe('')
    })

    it('says which values an environment variable sets', async () => {
        setup({ baseUrl: 'http://from-env', baseUrlFixed: true, hasApiKey: true, apiKeyFixed: true })

        expect(await screen.findByLabelText('Address of the service')).toBeDisabled()
        expect(screen.getByLabelText('API key')).toBeDisabled()
        expect(screen.getByText(/TRANSCRIPTION_API_BASE_URL/)).toBeInTheDocument()
        expect(screen.getByText(/TRANSCRIPTION_API_KEY/)).toBeInTheDocument()
        expect(screen.queryByRole('switch', { name: 'Remove the stored API key' })).not.toBeInTheDocument()
        expect(screen.getByLabelText('Model')).toBeEnabled()
    })
})
