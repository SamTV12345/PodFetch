import { Mic } from 'lucide-react'
import type { ReactNode } from 'react'
import { Heading2 } from '@/components/Heading2'

/** The centered card of the pages before sign-in (login, accepting an invite). */
export const AuthLayout = ({ title, children }: { title: string; children: ReactNode }) => (
    <div className="flex flex-col items-center xs:justify-center ui-surface h-full w-full">
        <span className="flex items-center gap-2 xs:mb-10 px-4 py-3 ui-text">
            <Mic className="ui-text-accent" size={22} aria-hidden="true" />
            <span className="font-bold">Podfetch</span>
        </span>
        <div className="ui-surface max-w-sm p-8 rounded-2xl shadow-[0_4px_16px_rgba(0,0,0,var(--shadow-opacity))] w-full">
            <Heading2 className="mb-10 text-center">{title}</Heading2>
            {children}
        </div>
    </div>
)

/** An error at the top of an auth form. */
export const AuthAlert = ({ title, message }: { title: string; message: string }) => (
    <div className="ui-danger-surface px-6 py-5 rounded-lg relative text-sm ui-text-danger" role="alert">
        <span className="block font-bold mb-2">{title}</span>
        <span className="block sm:inline">{message}</span>
    </div>
)
