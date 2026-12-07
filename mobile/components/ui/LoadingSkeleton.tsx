import { View } from 'react-native';
import SkeletonLoading from '@/components/Skeleton';
import { radius } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';

type LoadingSkeletonProps = {
    /** tile: a cover with two text lines; row: a continue-listening card. */
    variant?: 'tile' | 'row';
    width?: number;
};

/** Placeholder in the muted paper tone while a shelf loads. */
export const LoadingSkeleton = ({ variant = 'tile', width = 144 }: LoadingSkeletonProps) => {
    const { colors } = useTheme();
    const block = colors.foreground;

    return (
        <SkeletonLoading background={colors.muted} highlight={colors.accent}>
            {variant === 'row' ? (
                <View style={{ width, height: 90, borderRadius: radius.xl, backgroundColor: block }} />
            ) : (
                <View style={{ width, gap: 8 }}>
                    <View style={{ width, height: width, borderRadius: radius.xl, backgroundColor: block }} />
                    <View style={{ width: width * 0.85, height: 10, borderRadius: 5, backgroundColor: block }} />
                    <View style={{ width: width * 0.55, height: 10, borderRadius: 5, backgroundColor: block }} />
                </View>
            )}
        </SkeletonLoading>
    );
};
