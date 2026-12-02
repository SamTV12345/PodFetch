import { t } from 'i18next'

export type ErrorDetails = {
    errorCode: string
    arguments?: Record<string, string>
}

/** An error the API answered with: a translation key and its arguments. */
export class APIError extends Error {
    details: ErrorDetails

    constructor(details: ErrorDetails = { errorCode: 'UNKNOWN_ERROR' }) {
        // i18next 27 no longer accepts `undefined` as options.
        super(t(details.errorCode, details.arguments ?? {}))
        this.name = 'APIError'
        this.details = details
    }

    toString() {
        return this.message
    }
}

/** A message to show for anything a request (or other code) threw. */
export const errorMessage = (error: unknown): string => {
    if (error instanceof Error) {
        return error.message
    }
    return typeof error === 'string' ? error : t('UNKNOWN_ERROR')
}
