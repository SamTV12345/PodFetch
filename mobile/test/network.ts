/** expo-network with a connection the test sets. */
const state = { isConnected: true, isInternetReachable: true }

export const getNetworkStateAsync = jest.fn(async () => ({ ...state }))

export const setOnline = (online: boolean) => {
    state.isConnected = online
    state.isInternetReachable = online
}
