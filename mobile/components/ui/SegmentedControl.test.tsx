import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { SegmentedControl } from './SegmentedControl'

const segments = [
    { value: 'system', label: 'System' },
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark', disabled: true },
] as const

describe('SegmentedControl', () => {
    it('marks the current value as selected', () => {
        render(<SegmentedControl segments={segments} value="light" onChange={() => {}} />)

        expect(screen.getByRole('tab', { name: 'Light' }).getAttribute('aria-selected')).toBe('true')
        expect(screen.getByRole('tab', { name: 'System' }).getAttribute('aria-selected')).toBe('false')
    })

    it('reports the chosen value', () => {
        const onChange = vi.fn()
        render(<SegmentedControl segments={segments} value="light" onChange={onChange} />)

        fireEvent.click(screen.getByRole('tab', { name: 'System' }))

        expect(onChange).toHaveBeenCalledWith('system')
    })

    it('does not report disabled segments', () => {
        const onChange = vi.fn()
        render(<SegmentedControl segments={segments} value="light" onChange={onChange} />)

        fireEvent.click(screen.getByRole('tab', { name: 'Dark' }))

        expect(onChange).not.toHaveBeenCalled()
    })
})
