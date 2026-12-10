/**
 * Logging for development builds only: release builds stay quiet, errors are
 * always reported. Use instead of console.log in app code.
 */
const isDev = typeof __DEV__ === 'undefined' ? process.env.NODE_ENV !== 'production' : __DEV__

export const log = {
    debug: (...args: unknown[]) => {
        if (isDev) console.log(...args)
    },
    warn: (...args: unknown[]) => {
        if (isDev) console.warn(...args)
    },
    error: (...args: unknown[]) => console.error(...args),
}
