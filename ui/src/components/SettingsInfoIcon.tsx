import { Info } from 'lucide-react'
import type { FC } from 'react'
import { useTranslation } from 'react-i18next'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog'

type SettingsInfoIconProps = {
    headerKey: string
    textKey: string
    className?: string
}

export const SettingsInfoIcon: FC<SettingsInfoIconProps> = ({ textKey, headerKey, className }) => {
    const { t } = useTranslation()

    return (
        <Dialog>
            <DialogTrigger
                render={
                    <button
                        type="button"
                        aria-label={t('explain-setting', { name: t(headerKey) })}
                        className={`inline-flex items-center align-middle ml-1 cursor-pointer ${className ?? ''}`}
                    >
                        <Info size={16} className="active:scale-95" aria-hidden="true" />
                    </button>
                }
            />
            <DialogContent className="max-w-2xl">
                <DialogTitle className="font-bold leading-tight! text-xl xs:text-2xl text-foreground mb-4">
                    {t(headerKey)}
                </DialogTitle>
                <p className="leading-[1.75] text-sm text-foreground">{t(textKey)}</p>
            </DialogContent>
        </Dialog>
    )
}
