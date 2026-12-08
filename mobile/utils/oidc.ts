import * as Crypto from 'expo-crypto'

/**
 * PKCE (RFC 7636) and state for the app's OIDC login, like the web
 * (ui/src/features/auth/oidc.ts). A public client has no secret, so the
 * code verifier proves that the app which started the login is the one
 * redeeming the code; the state ties the callback to this login.
 */

const toBase64Url = (base64: string) => base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

/** Cryptographically random, URL-safe string (43 characters for 32 bytes). */
export const randomUrlSafeString = (byteLength = 32) =>
    toBase64Url(btoa(String.fromCharCode(...Crypto.getRandomBytes(byteLength))))

/** S256 code challenge: base64url(SHA-256(verifier)). */
export const createCodeChallenge = async (verifier: string) =>
    toBase64Url(
        await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, {
            encoding: Crypto.CryptoEncoding.BASE64,
        }),
    )
