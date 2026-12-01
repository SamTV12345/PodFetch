import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'
import { API, apiGet } from '../../../test/api'
import { server } from '../../../test/msw/server'
import { renderWithProviders } from '../../../test/render'
import { TagsPage } from './TagsPage'
import type { Tag } from './tags'

const aTag = (id: string, name: string): Tag => ({
    id,
    name,
    color: 'Green',
    created_at: '2026-01-01T00:00:00Z',
    user_id: 'u1',
})

describe('TagsPage', () => {
    it('adds a tag, but not one whose name is taken', async () => {
        server.use(
            apiGet('/api/v1/tags', [aTag('1', 'News')]),
            http.post(`${API}/api/v1/tags`, async ({ request }) => {
                const body = (await request.json()) as { name: string; color: string }
                return HttpResponse.json({ ...aTag('2', body.name), color: body.color })
            }),
        )
        renderWithProviders(<TagsPage />)
        const name = await screen.findByRole('textbox', { name: 'Add tag' })
        const add = screen.getByRole('button', { name: 'Add' })

        await userEvent.type(name, ' news ')
        expect(add).toBeDisabled()

        await userEvent.clear(name)
        await userEvent.type(name, 'Tech')
        await userEvent.click(add)

        expect(await screen.findByDisplayValue('Tech')).toBeInTheDocument()
        expect(name).toHaveValue('')
    })

    it('renames a tag in place', async () => {
        let renamed: unknown
        server.use(
            apiGet('/api/v1/tags', [aTag('1', 'News')]),
            http.put(`${API}/api/v1/tags/:id`, async ({ request }) => {
                renamed = await request.json()
                return new HttpResponse(null, { status: 200 })
            }),
        )
        renderWithProviders(<TagsPage />)
        const row = (await screen.findByDisplayValue('News')).closest('div.grid') as HTMLElement
        const save = within(row.parentElement as HTMLElement).getByRole('button', { name: 'Save' })
        expect(save).toBeDisabled()

        await userEvent.type(screen.getByDisplayValue('News'), ' & Politics')
        await userEvent.click(save)

        await waitFor(() => expect(renamed).toEqual({ name: 'News & Politics', color: 'Green' }))
        await waitFor(() => expect(save).toBeDisabled())
    })
})
