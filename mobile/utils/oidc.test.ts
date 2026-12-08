import { createCodeChallenge, randomUrlSafeString } from './oidc'

it('creates url-safe, unpredictable verifiers of 43 characters', () => {
    const verifier = randomUrlSafeString()

    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(randomUrlSafeString()).not.toBe(verifier)
})

it('derives the S256 challenge of RFC 7636', async () => {
    // The example from RFC 7636, appendix B.
    expect(await createCodeChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(
        'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    )
})
