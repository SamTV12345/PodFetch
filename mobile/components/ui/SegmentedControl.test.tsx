import { fireEvent, render, screen } from '@testing-library/react-native'
import { SegmentedControl } from './SegmentedControl'

const segments = [
    { value: 'system', label: 'System' },
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark', disabled: true },
] as const

describe('SegmentedControl', () => {
    it('marks the current value as selected', async () => {
        await render(<SegmentedControl segments={segments} value="light" onChange={() => {}} />)

        expect(screen.getByRole('tab', { name: 'Light' })).toBeSelected()
        expect(screen.getByRole('tab', { name: 'System' })).not.toBeSelected()
    })

    it('reports the chosen value', async () => {
        const onChange = jest.fn()
        await render(<SegmentedControl segments={segments} value="light" onChange={onChange} />)

        await fireEvent.press(screen.getByRole('tab', { name: 'System' }))

        expect(onChange).toHaveBeenCalledWith('system')
    })

    it('does not report disabled segments', async () => {
        const onChange = jest.fn()
        await render(<SegmentedControl segments={segments} value="light" onChange={onChange} />)

        const dark = screen.getByRole('tab', { name: 'Dark' })
        expect(dark).toBeDisabled()
        await fireEvent.press(dark)

        expect(onChange).not.toHaveBeenCalled()
    })
})
