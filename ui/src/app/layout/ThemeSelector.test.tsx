import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { renderWithProviders } from '../../../test/render'
import { ThemeSelector } from './ThemeSelector'

afterEach(() => {
    localStorage.clear()
    document.documentElement.classList.remove('dark')
})

describe('ThemeSelector', () => {
    it('applies and remembers the chosen theme', async () => {
        renderWithProviders(<ThemeSelector />)

        await userEvent.click(screen.getByRole('button', { name: 'Dark' }))
        expect(document.documentElement).toHaveClass('dark')
        expect(localStorage.getItem('theme')).toBe('dark')

        await userEvent.click(screen.getByRole('button', { name: 'System' }))
        expect(localStorage.getItem('theme')).toBeNull()
    })
})
