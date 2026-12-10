import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert, View } from 'react-native'
import { AppText } from '@/components/ui/AppText'
import { Button } from '@/components/ui/Button'
import { TextField } from '@/components/ui/TextField'
import { useChangePassword } from '@/hooks/useAccount'

/** "Change password" button that opens a small form. */
export const PasswordForm = () => {
    const { t } = useTranslation()
    const [open, setOpen] = useState(false)
    const [password, setPassword] = useState('')
    const [confirmation, setConfirmation] = useState('')
    const changePassword = useChangePassword()

    const close = () => {
        setOpen(false)
        setPassword('')
        setConfirmation('')
    }

    const save = () => {
        const error = t('error', { defaultValue: 'Fehler' })
        if (!password || !confirmation) {
            Alert.alert(error, t('password-required', { defaultValue: 'Bitte gib ein neues Passwort ein.' }))
            return
        }
        if (password !== confirmation) {
            Alert.alert(error, t('passwords-no-match', { defaultValue: 'Die Passwörter stimmen nicht überein.' }))
            return
        }
        changePassword.mutate(password, {
            onSuccess: () => {
                close()
                Alert.alert(
                    t('success', { defaultValue: 'Erfolg' }),
                    t('password-changed', { defaultValue: 'Passwort wurde geändert.' }),
                )
            },
            onError: () =>
                Alert.alert(
                    error,
                    t('password-change-failed', { defaultValue: 'Passwort konnte nicht geändert werden.' }),
                ),
        })
    }

    if (!open) {
        return (
            <Button
                variant="secondary"
                icon="key-outline"
                label={t('change-password', { defaultValue: 'Passwort ändern' })}
                onPress={() => setOpen(true)}
            />
        )
    }

    return (
        <View style={{ gap: 12 }}>
            <AppText variant="heading">{t('change-password', { defaultValue: 'Passwort ändern' })}</AppText>
            <TextField
                password
                placeholder={t('new-password', { defaultValue: 'Neues Passwort' })}
                value={password}
                onChangeText={setPassword}
            />
            <TextField
                password
                placeholder={t('confirm-password', { defaultValue: 'Passwort bestätigen' })}
                value={confirmation}
                onChangeText={setConfirmation}
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
                <Button variant="secondary" style={{ flex: 1 }} label={t('cancel')} onPress={close} />
                <Button
                    style={{ flex: 1 }}
                    label={t('save', { defaultValue: 'Speichern' })}
                    onPress={save}
                    loading={changePassword.isPending}
                />
            </View>
        </View>
    )
}
