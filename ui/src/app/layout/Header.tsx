import { Notifications } from '@/features/notifications/Notifications'
import { SearchField } from './SearchField'
import { UserMenu } from './UserMenu'

export const Header = () => (
    <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-border bg-background py-3.5 pl-20 pr-4 md:px-8">
        <SearchField />
        <div className="ml-auto flex flex-none items-center gap-3">
            <Notifications />
            <UserMenu />
        </div>
    </header>
)
