import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { TextField } from './TextField'

describe('TextField', () => {
    it('is named by its label and reports typing', () => {
        const onChangeText = vi.fn()
        render(<TextField label="Username" value="" onChangeText={onChangeText} />)

        fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'sam' } })

        expect(screen.getByText('Username')).toBeTruthy()
        expect(onChangeText).toHaveBeenCalledWith('sam')
    })

    it('hides a password until it is revealed', () => {
        render(<TextField label="Password" value="secret" onChangeText={() => {}} password />)
        const input = screen.getByLabelText('Password') as HTMLInputElement

        expect(input.type).toBe('password')
        fireEvent.click(screen.getByRole('button', { name: 'show-password' }))
        expect(input.type).not.toBe('password')
        fireEvent.click(screen.getByRole('button', { name: 'hide-password' }))
        expect(input.type).toBe('password')
    })

    it('shows the error instead of the hint', () => {
        render(<TextField label="URL" hint="Your server's address" error="Server not found" />)

        expect(screen.getByText('Server not found')).toBeTruthy()
        expect(screen.queryByText("Your server's address")).toBeNull()
    })
})
