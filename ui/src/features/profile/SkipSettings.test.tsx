import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'
import { API } from '../../../test/api'
import { server } from '../../../test/msw/server'
import { renderWithProviders } from '../../../test/render'
import { SkipSettings } from './SkipSettings'

const stored = {
    enabled: true,
    skipSponsor: true,
    skipSelfpromo: false,
    skipInteraction: false,
    skipIntro: false,
    skipOutro: false,
    skipPreview: false,
    skipFiller: false,
    skipMusicOfftopic: false,
}

const setup = (settings: Record<string, boolean> = stored) => {
    const saved: unknown[] = []
    server.use(
        http.get(`${API}/api/v1/settings/sponsorblock`, () => HttpResponse.json(settings)),
        http.put(`${API}/api/v1/settings/sponsorblock`, async ({ request }) => {
            const body = (await request.json()) as Record<string, boolean>
            saved.push(body)
            return HttpResponse.json(body)
        }),
    )
    renderWithProviders(<SkipSettings />)
    return { saved }
}

describe('SkipSettings', () => {
    it('shows detected ads as skipped when the server predates the switch', async () => {
        setup()
        expect(await screen.findByRole('switch', { name: 'Ads in any podcast' })).toBeChecked()
        expect(screen.getByRole('switch', { name: 'Sponsors' })).toBeChecked()
        expect(screen.getByRole('switch', { name: 'Intros' })).not.toBeChecked()
    })

    it('saves a switched category with the other preferences', async () => {
        const { saved } = setup({ ...stored, skipDetectedAds: true })
        await userEvent.click(await screen.findByRole('switch', { name: 'Intros' }))
        await waitFor(() => expect(saved).toEqual([{ ...stored, skipDetectedAds: true, skipIntro: true }]))
        await waitFor(() => expect(screen.getByRole('switch', { name: 'Intros' })).toBeChecked())
    })

    it('greys out the details while skipping is off', async () => {
        setup({ ...stored, enabled: false, skipDetectedAds: true })
        expect(await screen.findByRole('switch', { name: 'Ads in any podcast' })).toBeDisabled()
        expect(screen.getByRole('switch', { name: 'Skip segments' })).toBeEnabled()
    })
})
