import DOMPurify from 'dompurify'

const sanitizer = DOMPurify()

// Links in feed descriptions leave PodFetch: open them in a new tab, without
// giving that page a handle on ours.
sanitizer.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A') {
        node.setAttribute('target', '_blank')
        node.setAttribute('rel', 'noopener noreferrer')
    }
})

const OPTIONS = {
    ALLOWED_TAGS: ['b', 'i', 'em', 'strong', 'a'],
    ALLOWED_ATTR: ['href', 'target', 'rel'],
}

/**
 * Feed-supplied HTML reduced to basic formatting and links, ready for
 * `dangerouslySetInnerHTML`. Parsing uses the browser's own HTML parser
 * (DOMPurify), so no parser ships in the bundle.
 */
export const sanitizedHtml = (html: string) => ({ __html: sanitizer.sanitize(html, OPTIONS) })
