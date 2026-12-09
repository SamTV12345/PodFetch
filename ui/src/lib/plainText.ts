/**
 * The text of an HTML snippet without any markup, e.g. a feed's episode
 * description for a one-line preview. Nothing is rendered or executed:
 * DOMParser builds an inert document.
 */
export const plainText = (html: string | null | undefined): string => {
    if (!html) {
        return ''
    }
    const body = new DOMParser().parseFromString(html, 'text/html').body
    for (const element of body.querySelectorAll('script, style')) {
        element.remove()
    }
    const text = body.textContent ?? ''
    return text.replace(/\s+/g, ' ').trim()
}
