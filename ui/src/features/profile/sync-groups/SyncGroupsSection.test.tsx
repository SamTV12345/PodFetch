import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'
import { API } from '../../../../test/api'
import { server } from '../../../../test/msw/server'
import { renderWithProviders } from '../../../../test/render'
import { SyncGroupsSection } from './SyncGroupsSection'
import type { GPodderDevice, SyncGroups } from './syncGroups'

const device = (deviceId: string, kind = 'mobile'): GPodderDevice => ({ deviceId, kind, name: `${deviceId} name` })

const setup = () => {
    const phone = device('phone')
    const laptop = device('laptop', 'laptop')
    const web = device('web', 'webview')
    let groups: SyncGroups = { groups: [], notSynchronized: [phone, laptop, web] }
    const saved: string[][][] = []
    server.use(
        http.get(`${API}/api/v1/gpodder/sync-groups`, () => HttpResponse.json(groups)),
        http.put(`${API}/api/v1/gpodder/sync-groups`, async ({ request }) => {
            const body = (await request.json()) as { groups: string[][] }
            saved.push(body.groups)
            const byId = new Map([phone, laptop, web].map((d) => [d.deviceId, d]))
            const grouped = new Set(body.groups.flat())
            groups = {
                groups: body.groups.map((ids, index) => ({
                    groupId: index + 1,
                    devices: ids.map((id) => byId.get(id) as GPodderDevice),
                })),
                notSynchronized: [phone, laptop, web].filter((d) => !grouped.has(d.deviceId)),
            }
            return HttpResponse.json(groups)
        }),
    )
    renderWithProviders(<SyncGroupsSection />)
    return { saved }
}

describe('SyncGroupsSection', () => {
    it('forms a group from the picked devices and lets one leave it again', async () => {
        const { saved } = setup()
        const create = await screen.findByRole('button', { name: 'New group from selection' })
        expect(create).toBeDisabled()

        await userEvent.click(screen.getByRole('checkbox', { name: /phone name/ }))
        await userEvent.click(screen.getByRole('checkbox', { name: /laptop name/ }))
        await userEvent.click(create)

        const group = await screen.findByRole('region', { name: 'Group 1' })
        expect(saved).toEqual([[['phone', 'laptop']]])
        expect(within(group).getByText('phone name')).toBeInTheDocument()

        await userEvent.click(within(group).getAllByRole('button', { name: 'Remove from group' })[0] as HTMLElement)
        await waitFor(() => expect(saved.at(-1)).toEqual([['laptop']]))
    })
})
