import { QueryClient } from '@tanstack/react-query'

/**
 * The app's one query client. React code reaches it through
 * QueryClientProvider (useQueryClient); only code that runs before the first
 * render (the auth bootstrap) imports it directly.
 */
export const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            retry: false,
        },
    },
})
