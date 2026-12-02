import type { FC, PropsWithChildren } from 'react'
import useCommon from '../CommonSlice'

export const MainContentPanel: FC<PropsWithChildren> = ({ children }) => {
    const setSidebarCollapsed = useCommon((state) => state.setSidebarCollapsed)
    const sidebarCollapsed = useCommon((state) => state.sidebarCollapsed)

    return (
        <div className="flex min-w-0 flex-col overflow-y-auto pb-40 md:pb-28">
            {/* Scrim for sidebar */}
            <div
                aria-hidden="true"
                className={`fixed inset-0 z-10 ${sidebarCollapsed ? 'hidden' : 'block md:hidden'}`}
                onClick={() => {
                    setSidebarCollapsed(!sidebarCollapsed)
                }}
            ></div>

            {children}
        </div>
    )
}
