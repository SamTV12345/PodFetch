import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ListCard, ListRow } from './Card'

describe('ListCard', () => {
    it('separates its rows and skips the ones that are not rendered', () => {
        const showDownload = false
        const { container } = render(
            <ListCard>
                {showDownload && <ListRow title="Download" />}
                <ListRow title="Share" />
                <ListRow title="Go to podcast" />
                {null}
                <ListRow title="Episode info" />
            </ListCard>,
        )

        expect(screen.queryByText('Download')).toBeNull()
        expect(screen.getByText('Share')).toBeTruthy()
        // Three rows, two hairlines between them (rows render as divs with text, dividers are empty).
        const card = container.firstElementChild as HTMLElement
        const dividers = Array.from(card.children).filter((child) => child.textContent === '')
        expect(dividers).toHaveLength(2)
    })
})

describe('ListRow', () => {
    it('navigates on press and shows a chevron', () => {
        const onPress = vi.fn()
        const { container } = render(<ListRow title="Users" subtitle="Manage users" onPress={onPress} />)

        fireEvent.click(screen.getByRole('button'))

        expect(onPress).toHaveBeenCalledTimes(1)
        expect(screen.getByText('Manage users')).toBeTruthy()
        expect(container.querySelector('[data-icon="chevron-forward"]')).not.toBeNull()
    })

    it('shows a lock instead of the chevron and ignores presses when disabled', () => {
        const onPress = vi.fn()
        const { container } = render(<ListRow title="Users" onPress={onPress} disabled />)

        fireEvent.click(screen.getByRole('button'))

        expect(onPress).not.toHaveBeenCalled()
        expect(container.querySelector('[data-icon="lock-closed-outline"]')).not.toBeNull()
    })

    it('puts a trailing element in place of the chevron', () => {
        const { container } = render(<ListRow title="Offline mode" onPress={() => {}} trailing={<span>switch</span>} />)

        expect(screen.getByText('switch')).toBeTruthy()
        expect(container.querySelector('[data-icon="chevron-forward"]')).toBeNull()
    })
})
