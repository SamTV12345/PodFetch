import { View } from 'react-native'
import { AppText } from '@/components/ui/AppText'

/** Serif title and a short explanation at the top of the card, like the web's AuthLayout. */
export const AuthHeading = ({ title, subtitle }: { title: string; subtitle?: string }) => (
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
