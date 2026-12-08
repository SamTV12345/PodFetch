import * as Linking from 'expo-linking'
import { useRouter } from 'expo-router'
import * as WebBrowser from 'expo-web-browser'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native'
import { exchangeOidcCode, fetchUserProfile, validateBasicAuth, validatePodFetchServer } from '@/client'
import { AppText } from '@/components/ui/AppText'
import { BrandMark } from '@/components/ui/BrandMark'
import { Button } from '@/components/ui/Button'
import { Card, ListCard, ListRow } from '@/components/ui/Card'
import { Notice } from '@/components/ui/Feedback'
import { Screen } from '@/components/ui/Screen'
import { TextField } from '@/components/ui/TextField'
import { SCREEN_PADDING } from '@/constants/theme'
import type { components } from '@/schema'
import { useStore } from '@/store/store'
import { createCodeChallenge, randomUrlSafeString } from '@/utils/oidc'
import { oidcAuthorizationEndpoint, oidcTokenEndpoint } from '@/utils/oidcEndpoints'

type AuthStep = 'url' | 'auth-choice' | 'basic-auth' | 'oidc'

const ServerSetupScreen = () => {
    const { t } = useTranslation()
    const router = useRouter()
    const {
        setServerUrl,
        setServerConfig,
        setAuthType,
        setBasicAuthUsername,
        setBasicAuthPassword,
        setOidcAccessToken,
        setOidcRefreshToken,
        setOidcTokenExpiry,
        setUserProfile,
    } = useStore()

    const [url, setUrl] = useState('')
    const [username, setUsername] = useState('')
    const [password, setPassword] = useState('')
    const [isValidating, setIsValidating] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [authStep, setAuthStep] = useState<AuthStep>('url')
    const [serverConfig, setLocalServerConfig] = useState<components['schemas']['ConfigModel'] | null>(null)
    const [normalizedUrl, setNormalizedUrl] = useState('')

    const normalizeUrl = (inputUrl: string): string => {
        let normalized = inputUrl.trim()
        if (!normalized.startsWith('http://') && !normalized.startsWith('https://')) {
            normalized = `http://${normalized}`
        }
        return normalized.replace(/\/$/, '')
    }

    const handleConnect = async () => {
        if (!url.trim()) {
            setError(t('server-url-required'))
            return
        }

        setIsValidating(true)
        setError(null)

        try {
            const result = await validatePodFetchServer(url)

            if (result.success) {
                const normalized = normalizeUrl(url)
                setNormalizedUrl(normalized)
                setLocalServerConfig(result.config)

                if (result.config.basicAuth && result.config.oidcConfigured) {
                    setAuthStep('auth-choice')
                } else if (result.config.basicAuth) {
                    setAuthStep('basic-auth')
                } else if (result.config.oidcConfigured) {
                    setAuthStep('oidc')
                } else {
                    // No auth required - connect directly
                    setServerUrl(normalized)
                    setServerConfig(result.config)
                    setAuthType('none')
                    router.replace('/(tabs)')
                }
            } else {
                setError(t('server-not-found'))
            }
        } catch {
            setError(t('connection-failed'))
        } finally {
            setIsValidating(false)
        }
    }

    const handleBasicAuth = async () => {
        if (!username.trim() || !password.trim()) {
            setError(t('auth-failed'))
            return
        }

        setIsValidating(true)
        setError(null)

        try {
            const isValid = await validateBasicAuth(normalizedUrl, username, password)

            if (isValid) {
                // Fetch user profile to get API key
                const userProfile = await fetchUserProfile(normalizedUrl, username, password)

                setServerUrl(normalizedUrl)
                setServerConfig(serverConfig)
                setAuthType('basic')
                setBasicAuthUsername(username)
                setBasicAuthPassword(password)

                if (userProfile) {
                    setUserProfile(userProfile)
                }

                router.replace('/(tabs)')
            } else {
                setError(t('auth-failed'))
            }
        } catch {
            setError(t('auth-failed'))
        } finally {
            setIsValidating(false)
        }
    }

    const handleOidcLogin = useCallback(async () => {
        if (!serverConfig?.oidcConfig) {
            setError(t('oidc-failed'))
            return
        }

        setIsValidating(true)
        setError(null)

        try {
            const oidcConfig = serverConfig.oidcConfig
            const redirectUri = Linking.createURL('auth/callback')
            const scope = oidcConfig.scope.includes('offline_access')
                ? oidcConfig.scope
                : `${oidcConfig.scope} offline_access`

            // PKCE and state, like the web: the app has no client secret.
            const codeVerifier = randomUrlSafeString()
            const state = randomUrlSafeString(16)
            const codeChallenge = await createCodeChallenge(codeVerifier)

            const authUrl = new URL(oidcAuthorizationEndpoint(oidcConfig))
            authUrl.searchParams.set('client_id', oidcConfig.clientId)
            authUrl.searchParams.set('redirect_uri', redirectUri)
            authUrl.searchParams.set('response_type', 'code')
            authUrl.searchParams.set('scope', scope)
            authUrl.searchParams.set('state', state)
            authUrl.searchParams.set('code_challenge', codeChallenge)
            authUrl.searchParams.set('code_challenge_method', 'S256')
            authUrl.searchParams.set('prompt', 'consent') // Ensure we get refresh token

            // Open browser for authentication
            const result = await WebBrowser.openAuthSessionAsync(authUrl.toString(), redirectUri)

            if (result.type === 'success' && result.url) {
                // Parse the callback URL to extract the authorization code
                const callbackUrl = new URL(result.url)
                const code = callbackUrl.searchParams.get('code')
                // A callback that doesn't carry our state belongs to another login: ignore its code.
                const stateMatches = callbackUrl.searchParams.get('state') === state

                if (code && stateMatches) {
                    // Exchange code for tokens
                    const tokenEndpoint = oidcTokenEndpoint(oidcConfig)
                    const tokenResult = await exchangeOidcCode(
                        tokenEndpoint,
                        code,
                        oidcConfig.clientId,
                        redirectUri,
                        codeVerifier,
                    )

                    if (tokenResult) {
                        setServerUrl(normalizedUrl)
                        setServerConfig(serverConfig)
                        setAuthType('oidc')
                        setOidcAccessToken(tokenResult.access_token)
                        if (tokenResult.refresh_token) {
                            setOidcRefreshToken(tokenResult.refresh_token)
                        }
                        if (tokenResult.expires_in) {
                            setOidcTokenExpiry(Date.now() + tokenResult.expires_in * 1000)
                        }
                        router.replace('/(tabs)')
                        return
                    }
                }
            }

            setError(t('oidc-failed'))
        } catch (err) {
            console.error('OIDC login error:', err)
            setError(t('oidc-failed'))
        } finally {
            setIsValidating(false)
        }
    }, [
        serverConfig,
        normalizedUrl,
        t,
        router,
        setServerUrl,
        setServerConfig,
        setAuthType,
        setOidcAccessToken,
        setOidcRefreshToken,
        setOidcTokenExpiry,
    ])

    const handleBack = () => {
        setAuthStep('url')
        setError(null)
        setUsername('')
        setPassword('')
    }

    const errorNotice = error ? <Notice tone="destructive" message={error} /> : null

    const renderUrlStep = () => (
        <>
            <AuthHeading title={t('server-url')} subtitle={t('server-setup-description')} />

            <TextField
                icon="globe-outline"
                placeholder={t('server-url-placeholder')}
                value={url}
                onChangeText={(text) => {
                    setUrl(text)
                    setError(null)
                }}
                error={error}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                returnKeyType="go"
                onSubmitEditing={handleConnect}
            />

            <Button label={t('connect')} onPress={handleConnect} loading={isValidating} />

            <AppText variant="caption" align="center">
                {t('server-setup-help')}
            </AppText>
        </>
    )

    const renderAuthChoice = () => (
        <>
            <AuthHeading title={t('auth-required')} subtitle={t('choose-auth-method')} />
            <ListCard>
                <ListRow
                    icon="person-outline"
                    title={t('login')}
                    subtitle={t('basic-auth-description')}
                    onPress={() => setAuthStep('basic-auth')}
                />
                <ListRow
                    icon="key-outline"
                    title={t('login-with-sso')}
                    subtitle={t('oidc-auth-description')}
                    onPress={() => setAuthStep('oidc')}
                />
            </ListCard>
        </>
    )

    const renderBasicAuth = () => (
        <>
            <AuthHeading title={t('login')} subtitle={t('basic-auth-description')} />
            {errorNotice}
            <TextField
                label={t('username')}
                placeholder={t('username-placeholder')}
                value={username}
                onChangeText={(text) => {
                    setUsername(text)
                    setError(null)
                }}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="username"
                textContentType="username"
            />
            <TextField
                label={t('password')}
                placeholder={t('password-placeholder')}
                value={password}
                onChangeText={(text) => {
                    setPassword(text)
                    setError(null)
                }}
                password
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="password"
                textContentType="password"
                returnKeyType="go"
                onSubmitEditing={handleBasicAuth}
            />
            <Button label={t('login')} onPress={handleBasicAuth} loading={isValidating} style={{ marginTop: 4 }} />
        </>
    )

    const renderOidcAuth = () => (
        <>
            <AuthHeading title={t('login-with-sso')} subtitle={t('oidc-auth-description')} />
            {errorNotice}
            <Button
                icon="key-outline"
                label={isValidating ? t('logging-in') : t('login-with-sso')}
                onPress={handleOidcLogin}
                loading={isValidating}
            />
        </>
    )

    const renderContent = () => {
        switch (authStep) {
            case 'url':
                return renderUrlStep()
            case 'auth-choice':
                return renderAuthChoice()
            case 'basic-auth':
                return renderBasicAuth()
            case 'oidc':
                return renderOidcAuth()
        }
    }

    return (
        <Screen edges={['top', 'bottom']}>
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
                {authStep !== 'url' && (
                    <View style={{ paddingHorizontal: SCREEN_PADDING, paddingTop: 8 }}>
                        <Button
                            variant="ghost"
                            size="sm"
                            block={false}
                            icon="chevron-back"
                            label={t('back')}
                            onPress={handleBack}
                            style={{ paddingHorizontal: 4 }}
                        />
                    </View>
                )}

                <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
                    <View style={{ alignItems: 'center' }}>
                        <BrandMark size={34} />
                    </View>
                    <Card style={styles.card}>{renderContent()}</Card>
                    {normalizedUrl && authStep !== 'url' ? (
                        <AppText variant="caption" tone="subtle" align="center" numberOfLines={1}>
                            {normalizedUrl}
                        </AppText>
                    ) : null}
                </ScrollView>
            </KeyboardAvoidingView>
        </Screen>
    )
}

/** Serif title and a short explanation at the top of the card, like the web's AuthLayout. */
const AuthHeading = ({ title, subtitle }: { title: string; subtitle?: string }) => (
    <View style={{ gap: 6, marginBottom: 4 }}>
        <AppText variant="title" align="center" accessibilityRole="header">
            {title}
        </AppText>
        {subtitle ? (
            <AppText variant="caption" align="center">
                {subtitle}
            </AppText>
        ) : null}
    </View>
)

const styles = StyleSheet.create({
    scroll: {
        flexGrow: 1,
        justifyContent: 'center',
        paddingHorizontal: SCREEN_PADDING,
        paddingVertical: 24,
        gap: 28,
    },
    card: {
        gap: 14,
        padding: 22,
    },
})

export default ServerSetupScreen
