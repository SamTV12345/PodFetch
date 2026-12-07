import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { EmptyState, Notice, ProgressBar } from './Feedback'

describe('ProgressBar', () => {
    it.each([
        [42.4, '42'],
        [-10, '0'],
        [180, '100'],
    ])('reports %s percent as %s', (percent, now) => {
        render(<ProgressBar percent={percent} />)

        expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe(now)
    })
})

describe('Notice', () => {
    it('is a button only when it can be pressed', () => {
        const onPress = vi.fn()
        const { rerender } = render(<Notice title="Offline" message="Downloads only" />)
        expect(screen.queryByRole('button')).toBeNull()

        rerender(<Notice title="Offline" message="Downloads only" onPress={onPress} />)
        fireEvent.click(screen.getByRole('button'))

        expect(onPress).toHaveBeenCalledTimes(1)
    })
})

describe('EmptyState', () => {
    it('shows title, message and action', () => {
        render(
            <EmptyState icon="mic-outline" title="No podcasts" message="Subscribe to one" action={<span>Add</span>} />,
        )

        expect(screen.getByText('No podcasts')).toBeTruthy()
        expect(screen.getByText('Subscribe to one')).toBeTruthy()
        expect(screen.getByText('Add')).toBeTruthy()
    })
})
