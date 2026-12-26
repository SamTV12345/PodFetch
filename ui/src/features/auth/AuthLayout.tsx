import { Mic } from 'lucide-react'
import type { ReactNode } from 'react'
import { Heading2 } from '@/components/Heading2'

/** The centered card of the pages before sign-in (login, accepting an invite). */
export const AuthLayout = ({ title, children }: { title: string; children: ReactNode }) => (
    <div className="flex flex-col items-center xs:justify-center bg-background h-full w-full">
        <span className="flex items-center gap-2 xs:mb-10 px-4 py-3 text-foreground">
            <Mic className="text-foreground" size={22} aria-hidden="true" />
            <span className="font-bold">Podfetch</span>
        </span>
        {/* --input: the edges of the fields and the checkbox in the forms. */}
        <div className="bg-card border border-border max-w-sm p-8 rounded-2xl shadow-raised w-full [--input:var(--input-strong)]">
            <Heading2 className="mb-10 text-center">{title}</Heading2>
            {children}
        </div>
    </div>
)

/** An error at the top of an auth form. */
export const AuthAlert = ({ title, message }: { title: string; message: string }) => (
    <div className="bg-destructive/10 px-6 py-5 rounded-lg relative text-sm text-destructive" role="alert">
        <span className="block font-bold mb-2">{title}</span>
        <span className="block sm:inline">{message}</span>
    </div>
)
