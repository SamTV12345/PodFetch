import { useEffect } from 'react'
import { shareConnectionWithCar } from '@/modules/podfetch-auto'
import { useStore } from '@/store/store'

/** Keeps Android Auto signed in to the server the app uses. */
export const useCarConnection = () => {
    const serverUrl = useStore((state) => state.serverUrl)
    const apiKey = useStore((state) => state.userApiKey)
    const authType = useStore((state) => state.authType)

    useEffect(() => {
        shareConnectionWithCar(serverUrl, apiKey, authType !== 'none')
    }, [serverUrl, apiKey, authType])
}
