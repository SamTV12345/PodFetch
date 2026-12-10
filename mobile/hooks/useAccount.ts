import { useMutation } from '@tanstack/react-query'
import { fetchUserProfile, generateNewApiKey, updateUserProfile, validateBasicAuth } from '@/client'
import { useStore } from '@/store/store'

/** Credentials of the basic-auth login, read when a request runs. */
const credentials = () => {
    const { serverUrl, basicAuthUsername, basicAuthPassword } = useStore.getState()
    if (!serverUrl || !basicAuthUsername || !basicAuthPassword) throw new Error('Not logged in with basic auth')
    return { serverUrl, username: basicAuthUsername, password: basicAuthPassword }
}

/** Loads the profile again from the server (role, read-only state, API key). */
export function useRefreshProfile() {
    return useMutation({
        mutationFn: async () => {
            const { serverUrl, username, password } = credentials()
            const profile = await fetchUserProfile(serverUrl, username, password)
            if (!profile) throw new Error('Profile could not be loaded')
            return profile
        },
        onSuccess: (profile) => useStore.getState().setUserProfile(profile),
    })
}

/** Changes the password and uses the new one for every following request. */
export function useChangePassword() {
    return useMutation({
        mutationFn: async (newPassword: string) => {
            const { serverUrl, username, password } = credentials()
            const profile = await updateUserProfile(serverUrl, username, password, { username, password: newPassword })
            if (!profile) throw new Error('Password could not be changed')
            // With two-factor login on, the app logs in with a session token,
            // which stays valid; the new password alone would be refused.
            const secret = (await validateBasicAuth(serverUrl, username, newPassword)) ? newPassword : password
            return { profile, secret }
        },
        onSuccess: ({ profile, secret }) =>
            useStore.setState({
                userProfile: profile,
                userApiKey: profile.apiKey ?? null,
                basicAuthPassword: secret,
            }),
    })
}

/** Replaces the API key; the old one stops working. */
export function useRegenerateApiKey() {
    return useMutation({
        mutationFn: async () => {
            const { serverUrl, username, password } = credentials()
            const profile = await updateUserProfile(serverUrl, username, password, {
                username,
                apiKey: generateNewApiKey(),
            })
            if (!profile) throw new Error('API key could not be generated')
            return profile
        },
        onSuccess: (profile) => useStore.getState().setUserProfile(profile),
    })
}
