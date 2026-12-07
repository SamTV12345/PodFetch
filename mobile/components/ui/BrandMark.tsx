import { Ionicons } from '@expo/vector-icons';
import { View } from 'react-native';
import { AppText } from '@/components/ui/AppText';
import { radius } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';

/** The microphone tile and serif name from the web sidebar. */
export const BrandMark = ({ size = 28, showName = true }: { size?: number; showName?: boolean }) => {
    const { colors } = useTheme();
    return (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: size * 0.36 }}>
            <View
                style={{
                    width: size,
                    height: size,
                    borderRadius: size > 40 ? radius.xl : radius.sm,
                    backgroundColor: colors.foreground,
                    alignItems: 'center',
                    justifyContent: 'center',
                }}
            >
                <Ionicons name="mic" size={size * 0.56} color={colors.background} />
            </View>
            {showName && (
                <AppText variant="heading" style={{ fontSize: size * 0.66, lineHeight: size * 0.9 }}>
                    PodFetch
                </AppText>
            )}
        </View>
    );
};
