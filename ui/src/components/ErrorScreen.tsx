import { useTranslation } from 'react-i18next'
import { CustomButtonPrimary } from './CustomButtonPrimary'
import { CustomButtonSecondary } from './CustomButtonSecondary'

/** After a deploy, an open tab asks for page chunks that no longer exist; reloading fixes that. */
export const isOutdatedBuild = (error: unknown) =>
    error instanceof Error &&
    /dynamically imported module|Importing a module script failed|error loading dynamically imported/i.test(
        error.message,
    )

type ErrorScreenProps = {
    error: unknown
    /** Where "Back to start" leads; without it the button is not shown. */
    homeHref?: string
}

/** What the user sees instead of a blank page when rendering failed. */
export const ErrorScreen = ({ error, homeHref }: ErrorScreenProps) => {
    const { t } = useTranslation()
    const outdated = isOutdatedBuild(error)
    const details = error instanceof Error ? error.message : String(error)

    return (
        <div role="alert" className="mx-auto max-w-xl px-6 py-16 text-foreground">
            <h1 className="text-2xl font-semibold mb-3">
                {t(outdated ? 'error-page-outdated-title' : 'error-page-title')}
            </h1>
            <p className="text-muted-foreground mb-6">
                {t(outdated ? 'error-page-outdated-description' : 'error-page-description')}
            </p>
            <div className="flex flex-wrap gap-3 mb-8">
                <CustomButtonPrimary onClick={() => window.location.reload()}>{t('reload-page')}</CustomButtonPrimary>
                {homeHref && (
                    <CustomButtonSecondary onClick={() => window.location.assign(homeHref)}>
                        {t('back-to-start')}
                    </CustomButtonSecondary>
                )}
            </div>
            {!outdated && (
                <details className="text-xs text-muted-foreground">
                    <summary className="cursor-pointer">{t('error-page-details')}</summary>
                    <pre className="mt-2 whitespace-pre-wrap break-words">{details}</pre>
                </details>
            )}
        </div>
    )
}
