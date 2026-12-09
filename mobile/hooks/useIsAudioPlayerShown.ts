import { useSegments } from 'expo-router'

/** The mini player shows everywhere but on the tabs (they have their own), the full player and the setup. */
export function useIsAudioPlayerShown() {
    const [first] = useSegments()
    return first !== 'server-setup' && first !== 'player' && first !== '(tabs)'
}
