import type { HTMLAttributes } from 'react'
import { sanitizedHtml } from '@/lib/sanitize'

type SafeHtmlProps = Omit<HTMLAttributes<HTMLElement>, 'children' | 'dangerouslySetInnerHTML'> & {
    /** Untrusted HTML, e.g. a feed's episode description. */
    html: string | null | undefined
    as?: 'div' | 'span' | 'p'
    /** Turns the HTML into markup that is safe to render; sanitizes by default. */
    sanitize?: (html: string) => { __html: string }
}

/**
 * The one place PodFetch renders HTML from outside (feeds, notifications,
 * search snippets): always through a sanitizer.
 */
export const SafeHtml = ({ html, as: Tag = 'div', sanitize = sanitizedHtml, ...rest }: SafeHtmlProps) => (
    // biome-ignore lint/security/noDangerouslySetInnerHtml: the content is sanitized right here
    <Tag {...rest} dangerouslySetInnerHTML={sanitize(html ?? '')} />
)
