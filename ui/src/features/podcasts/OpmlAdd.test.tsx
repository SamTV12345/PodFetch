import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { afterEach, describe, expect, it } from 'vitest'
import { API } from '../../../test/api'
import { server } from '../../../test/msw/server'
import { renderWithProviders } from '../../../test/render'
import { OpmlAdd } from './OpmlAdd'
import useOpmlImport, { countFeeds } from './opmlImportSlice'

const opml = `<opml><body>
<outline text="A" xmlUrl="https://a.example/feed"/>
<outline text="B" xmlUrl = "https://b.example/feed"/>
</body></opml>`

afterEach(() => useOpmlImport.setState(useOpmlImport.getInitialState()))

describe('OpmlAdd', () => {
    it('counts the feeds of an OPML file', () => {
        expect(countFeeds(opml)).toBe(2)
        expect(countFeeds('<opml/>')).toBe(0)
    })

    it('uploads the chosen file and shows the progress the server reports', async () => {
        let uploaded: unknown
        server.use(
            http.post(`${API}/api/v1/podcasts/opml`, async ({ request }) => {
                uploaded = await request.json()
                return new HttpResponse(null, { status: 200 })
            }),
        )
        renderWithProviders(<OpmlAdd />)
        const upload = screen.getByRole('button', { name: 'Upload OPML' })
        expect(upload).toBeDisabled()

        await userEvent.upload(screen.getByTestId('opml-file-input'), new File([opml], 'subs.opml'))
        expect(await screen.findByText('subs.opml')).toBeInTheDocument()
        await userEvent.click(upload)

        await waitFor(() => expect(uploaded).toEqual({ content: opml }))
        expect(screen.getByText('Progress: 0/2')).toBeInTheDocument()
        expect(upload).toBeDisabled()

        act(() => {
            useOpmlImport.getState().recordAdded()
            useOpmlImport.getState().recordFailed('B could not be fetched')
        })

        expect(screen.getByText('Progress: 2/2')).toBeInTheDocument()
        expect(screen.getByText('B could not be fetched')).toBeInTheDocument()
        expect(upload).toBeEnabled()
    })

    it('lets a chosen file be removed again', async () => {
        renderWithProviders(<OpmlAdd />)
        await userEvent.upload(screen.getByTestId('opml-file-input'), new File([opml], 'subs.opml'))
        await userEvent.click(await screen.findByRole('button', { name: 'Remove' }))
        expect(screen.getByText('Drag here')).toBeInTheDocument()
    })
})
