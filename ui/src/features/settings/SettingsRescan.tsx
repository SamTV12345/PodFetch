import { type FC, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { CustomCheckbox } from '@/components/CustomCheckbox'
import { SettingsInfoIcon } from '@/components/SettingsInfoIcon'
import { $api } from '@/lib/http'
import { useSnackbar } from '@/lib/toast'
import type { components } from '../../../schema'

type RescanOptionsModel = components['schemas']['RescanOptions']

const OPTION_KEYS = ['applyFilenames', 'applyTranscode', 'applyCovers', 'applyMetadata'] as const

export const SettingsRescan: FC = () => {
    const { t } = useTranslation()
    const { enqueueSnackbar } = useSnackbar()
    const rescanEpisodesMutation = $api.useMutation('post', '/api/v1/settings/rescan-episodes')
    const [options, setOptions] = useState<Required<RescanOptionsModel>>({
        applyFilenames: false,
        applyTranscode: false,
        applyCovers: false,
        applyMetadata: false,
        refetchSponsorblock: false,
        regenerateNfo: false,
    })

    const setOption = (key: (typeof OPTION_KEYS)[number], value: boolean) => {
        setOptions((prev) => ({ ...prev, [key]: value }))
    }

    return (
        <div className="flex flex-col gap-6 text-foreground">
            <p className="text-muted-foreground">{t('rescan-audio-files-description')}</p>

            <div className="flex flex-col gap-3">
                {OPTION_KEYS.map((key) => (
                    <div key={key} className="flex items-center gap-3">
                        <CustomCheckbox
                            id={`rescan-${key}`}
                            value={options[key]}
                            onChange={(checked) => setOption(key, checked === true)}
                        />
                        <label htmlFor={`rescan-${key}`} className="cursor-pointer">
                            {t(`rescan-option-${key}`)}
                        </label>
                        <SettingsInfoIcon
                            headerKey={`rescan-option-${key}`}
                            textKey={`rescan-option-${key}-explanation`}
                        />
                    </div>
                ))}
            </div>

            <div>
                <CustomButtonPrimary
                    loading={rescanEpisodesMutation.isPending}
                    onClick={() =>
                        rescanEpisodesMutation.mutate(
                            { body: options },
                            { onSuccess: () => enqueueSnackbar(t('rescan-done'), { variant: 'success' }) },
                        )
                    }
                >
                    {t('rescan-audio-files')}
                </CustomButtonPrimary>
            </div>
        </div>
    )
}
