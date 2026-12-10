import { useQueryClient } from '@tanstack/react-query'
import { Copy, Download, ShieldCheck } from 'lucide-react'
import { type FormEvent, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { CustomButtonSecondary } from '@/components/CustomButtonSecondary'
import { CustomInput } from '@/components/CustomInput'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { setAuth } from '@/features/auth/loginStorage'
import { useCurrentUser } from '@/features/auth/useCurrentUser'
import { $api } from '@/lib/http'
import { getKey } from '@/lib/queryKeys'

const STATUS = '/api/v1/two-factor'

type Step = 'off' | 'setup' | 'disable' | 'recovery'

/** The client keeps sending its credential as basic auth; with two-factor on that is a session token. */
const useSwapCredential = () => {
    const username = useCurrentUser().data?.username
    return (secret: string) => {
        if (username) setAuth(btoa(`${username}:${secret}`))
    }
}

const CodeField = ({
    value,
    onChange,
    label,
}: {
    value: string
    onChange: (value: string) => void
    label?: string
}) => {
    const { t } = useTranslation()
    return (
        <div className="flex flex-col gap-2">
            <label className="text-sm text-foreground" htmlFor="two-factor-code">
                {label ?? t('totp-code')}
            </label>
            <CustomInput
                autoComplete="one-time-code"
                className="w-full tracking-widest"
                id="two-factor-code"
                inputMode="numeric"
                placeholder="123456"
                value={value}
                onChange={(event) => onChange(event.target.value)}
                required
            />
        </div>
    )
}

/** The recovery codes, shown once, to copy or save as a file. */
const RecoveryCodes = ({ codes, onDone }: { codes: string[]; onDone: () => void }) => {
    const { t } = useTranslation()
    const text = codes.join('\n')
    const download = () => {
        const url = URL.createObjectURL(new Blob([`${text}\n`], { type: 'text/plain' }))
        const link = document.createElement('a')
        link.href = url
        link.download = 'podfetch-recovery-codes.txt'
        link.click()
        URL.revokeObjectURL(url)
    }
    return (
        <div className="flex flex-col gap-4">
            <DialogTitle>{t('totp-recovery-codes')}</DialogTitle>
            <DialogDescription>{t('totp-recovery-codes-hint')}</DialogDescription>
            <ul
                aria-label={t('totp-recovery-codes')}
                className="grid grid-cols-2 gap-x-6 gap-y-1 rounded-lg border border-border bg-muted p-4 font-mono text-sm"
            >
                {codes.map((code) => (
                    <li key={code}>{code}</li>
                ))}
            </ul>
            <div className="flex flex-wrap justify-end gap-2">
                <CustomButtonSecondary onClick={() => void navigator.clipboard?.writeText(text)}>
                    <Copy size={16} aria-hidden="true" />
                    {t('copy')}
                </CustomButtonSecondary>
                <CustomButtonSecondary onClick={download}>
                    <Download size={16} aria-hidden="true" />
                    {t('download')}
                </CustomButtonSecondary>
                <CustomButtonPrimary onClick={onDone}>{t('totp-saved-codes')}</CustomButtonPrimary>
            </div>
        </div>
    )
}

/** Scan the QR code, type the code it shows, then keep the recovery codes. */
const SetupFlow = ({ onDone }: { onDone: () => void }) => {
    const { t } = useTranslation()
    const swapCredential = useSwapCredential()
    const setup = $api.useMutation('post', '/api/v1/two-factor/setup')
    const enable = $api.useMutation('post', '/api/v1/two-factor/enable')
    const [code, setCode] = useState('')
    const [codes, setCodes] = useState<string[] | null>(null)
    const { mutate: startSetup } = setup

    useEffect(() => startSetup({}), [startSetup])

    if (codes) {
        return <RecoveryCodes codes={codes} onDone={onDone} />
    }

    const submit = (event: FormEvent) => {
        event.preventDefault()
        enable.mutate(
            { body: { code } },
            {
                onSuccess: (enabled) => {
                    swapCredential(enabled.sessionToken)
                    setCodes(enabled.recoveryCodes)
                },
            },
        )
    }

    return (
        <form className="flex flex-col gap-4" onSubmit={submit}>
            <DialogTitle>{t('totp-turn-on')}</DialogTitle>
            <DialogDescription>{t('totp-scan')}</DialogDescription>
            {setup.data ? (
                <>
                    <img
                        alt={t('totp-qr-code')}
                        className="mx-auto size-48 rounded-lg bg-white p-2"
                        src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(setup.data.qrCodeSvg)}`}
                    />
                    <p className="text-center text-xs text-muted-foreground">
                        {t('totp-enter-manually')}{' '}
                        <code className="select-all break-all font-mono text-foreground">{setup.data.secret}</code>
                    </p>
                </>
            ) : (
                <div className="mx-auto size-48 animate-pulse rounded-lg bg-muted" />
            )}
            <CodeField value={code} onChange={setCode} />
            <CustomButtonPrimary className="self-end" type="submit" loading={enable.isPending} disabled={!setup.data}>
                {t('totp-turn-on')}
            </CustomButtonPrimary>
        </form>
    )
}

const DisableForm = ({ onDone }: { onDone: () => void }) => {
    const { t } = useTranslation()
    const swapCredential = useSwapCredential()
    const disable = $api.useMutation('post', '/api/v1/two-factor/disable')
    const [password, setPassword] = useState('')
    const [code, setCode] = useState('')

    const submit = (event: FormEvent) => {
        event.preventDefault()
        disable.mutate(
            { body: { password, code } },
            {
                onSuccess: () => {
                    // The session token ended with two-factor; the password works alone again.
                    swapCredential(password)
                    onDone()
                },
            },
        )
    }

    return (
        <form className="flex flex-col gap-4" onSubmit={submit}>
            <DialogTitle>{t('totp-turn-off')}</DialogTitle>
            <DialogDescription>{t('totp-turn-off-hint')}</DialogDescription>
            <div className="flex flex-col gap-2">
                <label className="text-sm text-foreground" htmlFor="two-factor-password">
                    {t('password')}
                </label>
                <CustomInput
                    autoComplete="current-password"
                    className="w-full"
                    id="two-factor-password"
                    type="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                />
            </div>
            <CodeField value={code} onChange={setCode} label={t('totp-code-or-recovery')} />
            <CustomButtonPrimary className="self-end" type="submit" loading={disable.isPending}>
                {t('totp-turn-off')}
            </CustomButtonPrimary>
        </form>
    )
}

const NewRecoveryCodes = ({ onDone }: { onDone: () => void }) => {
    const { t } = useTranslation()
    const regenerate = $api.useMutation('post', '/api/v1/two-factor/recovery-codes')
    const [code, setCode] = useState('')

    if (regenerate.data) {
        return <RecoveryCodes codes={regenerate.data.recoveryCodes} onDone={onDone} />
    }
    return (
        <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
                event.preventDefault()
                regenerate.mutate({ body: { code } })
            }}
        >
            <DialogTitle>{t('totp-new-recovery-codes')}</DialogTitle>
            <DialogDescription>{t('totp-new-recovery-codes-hint')}</DialogDescription>
            <CodeField value={code} onChange={setCode} />
            <CustomButtonPrimary className="self-end" type="submit" loading={regenerate.isPending}>
                {t('totp-new-recovery-codes')}
            </CustomButtonPrimary>
        </form>
    )
}

/** Turning two-factor login on and off for the signed-in user. */
export const TwoFactorSettings = () => {
    const { t } = useTranslation()
    const queryClient = useQueryClient()
    const status = $api.useQuery('get', STATUS).data
    const [step, setStep] = useState<Step>('off')

    if (!status?.available) {
        return null
    }
    const close = () => {
        setStep('off')
        void queryClient.invalidateQueries({ queryKey: getKey(STATUS) })
    }

    return (
        <div className="flex flex-col gap-4">
            {status.enabled ? (
                <p className="flex items-center gap-2 text-sm text-foreground">
                    <ShieldCheck size={18} className="text-primary" aria-hidden="true" />
                    {t('totp-on', { count: status.recoveryCodesLeft })}
                </p>
            ) : (
                <p className="text-sm text-muted-foreground">{t('totp-off')}</p>
            )}
            <p className="text-xs text-muted-foreground">{t('totp-sync-apps')}</p>
            <div className="flex flex-wrap justify-end gap-2">
                {status.enabled ? (
                    <>
                        <CustomButtonSecondary onClick={() => setStep('recovery')}>
                            {t('totp-new-recovery-codes')}
                        </CustomButtonSecondary>
                        <CustomButtonSecondary onClick={() => setStep('disable')}>
                            {t('totp-turn-off')}
                        </CustomButtonSecondary>
                    </>
                ) : (
                    <CustomButtonPrimary onClick={() => setStep('setup')}>{t('totp-turn-on')}</CustomButtonPrimary>
                )}
            </div>
            <Dialog open={step !== 'off'} onOpenChange={(open) => !open && close()}>
                <DialogContent className="w-full max-w-md">
                    {step === 'setup' && <SetupFlow onDone={close} />}
                    {step === 'disable' && <DisableForm onDone={close} />}
                    {step === 'recovery' && <NewRecoveryCodes onDone={close} />}
                </DialogContent>
            </Dialog>
        </div>
    )
}
