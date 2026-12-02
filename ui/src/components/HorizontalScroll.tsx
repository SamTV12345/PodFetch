import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/**
 * Scrolls its content sideways within the page's width: the viewport minus
 * the page padding, and minus the sidebar from md on. Shadows at the edges
 * show there is more.
 */
export const HorizontalScroll = ({ children, className }: { children: ReactNode; className?: string }) => (
    <div
        className={cn(
            'scrollbox-x w-[calc(100vw-2rem)] xs:w-[calc(100vw-4rem)] md:w-[calc(100vw-18rem-4rem)]',
            className,
        )}
    >
        {children}
    </div>
)
