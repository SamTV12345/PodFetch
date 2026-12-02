import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'
import { API } from '../../../test/api'
import { server } from '../../../test/msw/server'
import { renderWithProviders } from '../../../test/render'
import { EditableHeading } from './EditableHeading'

const setup = () => {
    const renames: unknown[] = []
    server.use(
        http.put(`${API}/api/v1/podcasts/:id/name`, async ({ request }) => {
            renames.push(await request.json())
            return new HttpResponse(null, { status: 200 })
        }),
    )
    renderWithProviders(<EditableHeading podcastId="p1" initialText="Daily" allowedToEdit />)
    return { renames, field: screen.getByRole('textbox', { name: 'Podcast name' }) }
}

describe('EditableHeading', () => {
    it('renames the podcast when Enter is pressed', async () => {
        const { renames, field } = setup()
        await userEvent.clear(field)
        await userEvent.type(field, ' Daily News {Enter}')
        await waitFor(() => expect(renames).toEqual([{ name: 'Daily News' }]))
    })

    it('saves nothing when the name is unchanged, and refuses an empty name', async () => {
        const { renames, field } = setup()
        await userEvent.click(field)
        await userEvent.tab()
        await userEvent.clear(field)
        await userEvent.tab()

        expect(field).toHaveValue('Daily')
        expect(renames).toEqual([])
    })

    it('is a plain heading for non-admins', () => {
        renderWithProviders(<EditableHeading podcastId="p1" initialText="Daily" />)
        expect(screen.getByRole('heading', { name: 'Daily' })).toBeInTheDocument()
        expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    })
})
