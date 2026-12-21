import { useQuery } from '@tanstack/react-query'
import { isAuthError, validatePodFetchServer } from '@/client'
import { useStore } from '@/store/store'

export type ServerProblem = 'auth-required' | 'connection-failed'

/**
 * Whether the configured server can be used as the app is logged in: it may be
 * unreachable, or have started to require a login the app doesn't have.
 */
export function useServerStatus() {
    const serverUrl = useStore((state) => state.serverUrl)
    const offlineMode = useStore((state) => state.offlineMode)
    const authType = useStore((state) => state.authType)

    const query = useQuery({
        queryKey: ['server-status', serverUrl, authType],
        queryFn: async (): Promise<ServerProblem | null> => {
            // validatePodFetchServer throws when the host cannot be reached.
            const result = await validatePodFetchServer(serverUrl ?? '').catch(() => null)
            if (!result?.success) return 'connection-failed'
            const needsLogin = result.config.basicAuth || result.config.oidcConfigured
            return needsLogin && authType === 'none' ? 'auth-required' : null
        },
        enabled: Boolean(serverUrl) && !offlineMode,
    })

    return { problem: query.data ?? null, isChecking: query.isPending && query.fetchStatus !== 'idle' }
}

/** What a failed API request says about the server. */
export const problemOf = (error: unknown): ServerProblem | null => {
    if (!error) return null
    if (isAuthError(error)) return 'auth-required'
    const message = String(error)
    return message.includes('Network') || message.includes('fetch') ? 'connection-failed' : null
}
