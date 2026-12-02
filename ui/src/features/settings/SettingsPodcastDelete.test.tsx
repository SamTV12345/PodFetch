import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'
import { API, apiGet } from '../../../test/api'
import { aPodcast } from '../../../test/fixtures'
import { server } from '../../../test/msw/server'
import { renderWithProviders } from '../../../test/render'
import { SettingsPodcastDelete } from './SettingsPodcastDelete'

describe('SettingsPodcastDelete', () => {
    it('deletes the selected podcasts, with or without files, after confirming', async () => {
        const deleted: { id: string; body: unknown }[] = []
        server.use(
            apiGet('/api/v1/podcasts', [aPodcast({ id: 'p1', name: 'Daily' }), aPodcast({ id: 'p2', name: 'Weekly' })]),
            http.delete(`${API}/api/v1/podcasts/:id`, async ({ params, request }) => {
                deleted.push({ id: params.id as string, body: await request.json() })
                return new HttpResponse(null, { status: 200 })
            }),
        )
        renderWithProviders(<SettingsPodcastDelete />)

        const withoutFiles = screen.getByRole('button', { name: 'Delete podcast only' })
        expect(withoutFiles).toBeDisabled()
        await userEvent.click(await screen.findByRole('checkbox', { name: 'Weekly' }))
        await userEvent.click(withoutFiles)

        const dialog = await screen.findByRole('dialog')
        expect(dialog).toHaveTextContent('Weekly')
        await userEvent.click(within(dialog).getByRole('button', { name: 'Delete podcast' }))

        await waitFor(() => expect(deleted).toEqual([{ id: 'p2', body: { delete_files: false } }]))
        await waitFor(() => expect(screen.queryByRole('checkbox', { name: 'Weekly' })).not.toBeInTheDocument())
        expect(screen.getByRole('checkbox', { name: 'Daily' })).not.toBeChecked()
    })

    it('selects all podcasts at once', async () => {
        server.use(
            apiGet('/api/v1/podcasts', [aPodcast({ id: 'p1', name: 'Daily' }), aPodcast({ id: 'p2', name: 'Weekly' })]),
        )
        renderWithProviders(<SettingsPodcastDelete />)

        await userEvent.click(await screen.findByRole('checkbox', { name: 'All' }))
        expect(screen.getByRole('checkbox', { name: 'Daily' })).toBeChecked()
        expect(screen.getByRole('checkbox', { name: 'Weekly' })).toBeChecked()
    })
})
