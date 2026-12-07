import React from 'react';
import { View, Pressable, StyleSheet, ActivityIndicator, Alert, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useEpisodeDownload } from '@/hooks/useDownloads';
import { components } from '@/schema';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/ui/AppText';
import { useTheme } from '@/hooks/useTheme';

interface DownloadButtonProps {
    episode: components['schemas']['PodcastEpisodeDto'];
    podcast: components['schemas']['PodcastDto'];
    size?: number;
    color?: string;
    showProgress?: boolean;
}

/**
 * Download-Button für Podcast-Episoden
 * Zeigt den Download-Status und ermöglicht Download/Löschen
 */
export function DownloadButton({
    episode,
    podcast,
    size = 24,
    color,
    showProgress = true
}: DownloadButtonProps) {
    const { t } = useTranslation();
    const { colors } = useTheme();
    const {
        isDownloaded,
        isDownloading,
        progress,
        isLoading,
        startDownload,
        cancelDownload,
        deleteDownload
    } = useEpisodeDownload(episode.episode_id);
    const iconColor = color ?? colors.mutedForeground;

    if (isLoading) {
        return (
            <View style={[styles.button, { width: size + 16, height: size + 16 }]}>
                <ActivityIndicator size="small" color={iconColor} />
            </View>
        );
    }

    const handlePress = async () => {
        if (isDownloading) {
            // Frage ob abbrechen
            Alert.alert(
                t('download-cancel-title'),
                t('download-cancel-message'),
                [
                    { text: t('no'), style: 'cancel' },
                    { text: t('yes'), onPress: cancelDownload, style: 'destructive' }
                ]
            );
        } else if (isDownloaded) {
            // Frage ob löschen
            Alert.alert(
                t('download-delete-title'),
                t('download-delete-message'),
                [
                    { text: t('no'), style: 'cancel' },
                    { text: t('delete'), onPress: deleteDownload, style: 'destructive' }
                ]
            );
        } else {
            // Starte Download
            try {
                await startDownload(episode, podcast);
            } catch (error) {
                Alert.alert(
                    t('download-failed'),
                    error instanceof Error ? error.message : t('unknown-error')
                );
            }
        }
    };

    const getIconName = (): keyof typeof Ionicons.glyphMap => {
        if (isDownloading) return 'close-circle-outline';
        if (isDownloaded) return 'checkmark-circle';
        return 'arrow-down-circle-outline';
    };

    return (
        <Pressable
            onPress={handlePress}
            accessibilityRole="button"
            accessibilityLabel={t('download')}
            hitSlop={6}
            style={({ pressed }) => [styles.button, { width: size + 16, height: size + 16 }, pressed && { backgroundColor: colors.accent }]}
        >
            {isDownloading && showProgress && progress ? (
                <View style={styles.progressContainer}>
                    <ActivityIndicator size="small" color={colors.primary} />
                    <AppText variant="captionStrong" tone="primary" style={{ fontSize: 10, lineHeight: 12, marginTop: 2 }}>
                        {Math.round(progress.progress * 100)}%
                    </AppText>
                </View>
            ) : (
                <Ionicons
                    name={getIconName()}
                    size={size}
                    color={isDownloaded ? colors.success : isDownloading ? colors.primary : iconColor}
                />
            )}
        </Pressable>
    );
}

/**
 * Vereinfachter Download-Icon ohne interaktive Funktion
 * Zeigt nur den Status an
 */
export function DownloadStatusIcon({
    episodeId,
    size = 16,
    color,
    wrapperStyle,
}: {
    episodeId: string;
    size?: number;
    color?: string;
    /** Wraps the icon in a view (e.g. a chip over a cover); only rendered when downloaded. */
    wrapperStyle?: StyleProp<ViewStyle>;
}) {
    const { colors } = useTheme();
    const { isDownloaded, isLoading } = useEpisodeDownload(episodeId);

    if (isLoading || !isDownloaded) {
        return null;
    }

    const icon = <Ionicons name="arrow-down-circle" size={size} color={color ?? colors.success} />;
    return wrapperStyle ? <View style={wrapperStyle}>{icon}</View> : icon;
}

const styles = StyleSheet.create({
    button: {
        justifyContent: 'center',
        alignItems: 'center',
        borderRadius: 100,
    },
    progressContainer: {
        justifyContent: 'center',
        alignItems: 'center',
    },
});
