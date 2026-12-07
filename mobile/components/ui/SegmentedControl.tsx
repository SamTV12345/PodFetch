import { Ionicons } from '@expo/vector-icons';
import { Pressable, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';
import { AppText } from '@/components/ui/AppText';
import type { IconName } from '@/components/ui/Button';
import { radius, type Theme } from '@/constants/theme';
import { useTheme, useThemedStyles } from '@/hooks/useTheme';

export type Segment<T extends string> = {
    value: T;
    label: string;
    icon?: IconName;
    disabled?: boolean;
};

type SegmentedControlProps<T extends string> = {
    segments: readonly Segment<T>[];
    value: T;
    onChange: (value: T) => void;
    style?: StyleProp<ViewStyle>;
};

const makeStyles = ({ colors }: Theme) =>
    StyleSheet.create({
        track: {
            flexDirection: 'row',
            backgroundColor: colors.muted,
            borderRadius: radius.lg,
            padding: 3,
            gap: 3,
        },
        segment: {
            flex: 1,
            minHeight: 36,
            borderRadius: radius.md,
            alignItems: 'center',
            justifyContent: 'center',
            flexDirection: 'row',
            gap: 6,
            paddingHorizontal: 8,
        },
        selected: {
            backgroundColor: colors.card,
            borderWidth: 1,
            borderColor: colors.border,
        },
    });

/** A row of mutually exclusive options, like the web's SegmentedControl. */
export const SegmentedControl = <T extends string>({ segments, value, onChange, style }: SegmentedControlProps<T>) => {
    const { colors } = useTheme();
    const styles = useThemedStyles(makeStyles);

    return (
        <View style={[styles.track, style]} accessibilityRole="tablist">
            {segments.map((segment) => {
                const selected = segment.value === value;
                const fg = selected ? colors.foreground : colors.mutedForeground;
                return (
                    <Pressable
                        key={segment.value}
                        accessibilityRole="tab"
                        aria-selected={selected}
                        aria-disabled={!!segment.disabled}
                        disabled={segment.disabled}
                        onPress={() => onChange(segment.value)}
                        style={[styles.segment, selected && styles.selected, segment.disabled && { opacity: 0.4 }]}
                    >
                        {segment.icon && <Ionicons name={segment.icon} size={15} color={fg} />}
                        <AppText variant="label" style={{ color: fg, fontSize: 13 }} numberOfLines={1}>
                            {segment.label}
                        </AppText>
                    </Pressable>
                );
            })}
        </View>
    );
};
