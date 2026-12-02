import { afterEach, describe, expect, it } from 'vitest'
import { applyThemeToDOM, getStoredThemePreference, setThemePreference } from './theme'

afterEach(() => {
    localStorage.clear()
    document.documentElement.classList.remove('dark')
})

describe('theme', () => {
    it('follows the system unless light or dark was chosen', () => {
        expect(getStoredThemePreference()).toBe('system')
        localStorage.setItem('theme', 'nonsense')
        expect(getStoredThemePreference()).toBe('system')
    })

    it('stores the choice and applies it', () => {
        setThemePreference('dark')
        expect(getStoredThemePreference()).toBe('dark')
        expect(document.documentElement).toHaveClass('dark')

        setThemePreference('system')
        expect(localStorage.getItem('theme')).toBeNull()
        expect(document.documentElement).not.toHaveClass('dark')
    })

    it('applies light without touching the stored choice', () => {
        localStorage.setItem('theme', 'dark')
        applyThemeToDOM('light')
        expect(document.documentElement).not.toHaveClass('dark')
        expect(getStoredThemePreference()).toBe('dark')
    })
})
