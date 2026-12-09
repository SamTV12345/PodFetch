import type { ReactNode } from 'react'
import { View } from 'react-native'
import { AppText } from '@/components/ui/AppText'

/** An uppercase label over a group of settings, like the web sidebar's groups. */
export const Group = ({ label, children }: { label: string; children: ReactNode }) => (
    <View style={{ gap: 8 }}>
        <AppText variant="overline" style={{ paddingHorizontal: 4 }}>
            {label}
        </AppText>
        {children}
    </View>
)
