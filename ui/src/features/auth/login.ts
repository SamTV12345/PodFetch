type LoginObject = {
    loginType: 'oidc' | 'basic'
    rememberMe: boolean
}

export const LoginKey = 'login'

export const getLogin = (): LoginObject | null => {
    const item = localStorage.getItem(LoginKey) || sessionStorage.getItem(LoginKey)
    if (item) {
        return JSON.parse(item) as LoginObject
    }
    return null
}

/** Stores the credential (basic auth string or id token) where the login type says: kept or per session. */
export const setAuth = (auth: string) => {
    const login = getLogin()
    if (login) {
        ;(login.rememberMe ? localStorage : sessionStorage).setItem('auth', auth)
    }
}

export const setLogin = (login: LoginObject) => {
    localStorage.setItem('login', JSON.stringify(login))
}

export const removeLogin = () => {
    sessionStorage.removeItem('auth')
    localStorage.removeItem('auth')
}
