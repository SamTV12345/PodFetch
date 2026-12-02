import sanitizeHtml, { type IOptions } from 'sanitize-html'

const OPTIONS: IOptions = {
    allowedTags: ['b', 'i', 'em', 'strong', 'a'],
    allowedAttributes: { a: ['href', 'target', 'rel'] },
    // Links in feed descriptions leave PodFetch: open them in a new tab,
    // without giving that page a handle on ours.
    transformTags: {
        a: sanitizeHtml.simpleTransform('a', { target: '_blank', rel: 'noopener noreferrer' }),
    },
}

/** Feed-supplied HTML reduced to basic formatting and links, ready for `dangerouslySetInnerHTML`. */
export const sanitizedHtml = (html: string) => ({ __html: sanitizeHtml(html, OPTIONS) })
