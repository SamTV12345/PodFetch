import { requireOptionalNativeModule } from 'expo'
import { Platform } from 'react-native'

type PodfetchAutoModule = {
    setConnection(serverUrl: string, apiKey: string): void
    clearConnection(): void
}

// Android only; missing on iOS, the web and in tests.
const native = Platform.OS === 'android' ? requireOptionalNativeModule<PodfetchAutoModule>('PodfetchAuto') : null

/**
 * Tells Android Auto which server to use. It signs in with the API key, so
 * it works with basic auth, OIDC and a reverse proxy alike; a server without
 * login needs none. Without a server (logged out) the car is signed out.
 */
export const shareConnectionWithCar = (serverUrl: string | null, apiKey: string | null, needsKey: boolean) => {
    if (!native) return
    if (serverUrl && (apiKey || !needsKey)) {
        native.setConnection(serverUrl, apiKey ?? '')
    } else {
        native.clearConnection()
    }
}
