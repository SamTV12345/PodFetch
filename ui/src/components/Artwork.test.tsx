import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Artwork, artworkCandidates, DEFAULT_ARTWORK } from './Artwork'

describe('Artwork', () => {
    it('falls back to the podcast cover and then the default when images fail', () => {
        render(<Artwork sources={['https://feed.example/gone.jpg', 'https://pod.example/cover.jpg']} alt="cover" />)
        const image = screen.getByRole('img', { name: 'cover' })
        expect(image).toHaveAttribute('src', 'https://feed.example/gone.jpg')

        fireEvent.error(image)
        expect(image).toHaveAttribute('src', 'https://pod.example/cover.jpg')
        fireEvent.error(image)
        expect(image).toHaveAttribute('src', DEFAULT_ARTWORK)
        // The default stays, even if it fails too.
        fireEvent.error(image)
        expect(image).toHaveAttribute('src', DEFAULT_ARTWORK)
    })

    it('shows the next episode right away after a failed one', () => {
        const { rerender } = render(<Artwork sources={['a.jpg', 'podcast.jpg']} alt="cover" />)
        fireEvent.error(screen.getByRole('img'))
        rerender(<Artwork sources={['b.jpg', 'podcast.jpg']} alt="cover" />)
        expect(screen.getByRole('img')).toHaveAttribute('src', 'b.jpg')
    })

    it('skips blanks and repeats', () => {
        expect(artworkCandidates(['x.jpg', '', undefined, null, ' ', 'x.jpg'])).toEqual(['x.jpg', DEFAULT_ARTWORK])
    })
})
