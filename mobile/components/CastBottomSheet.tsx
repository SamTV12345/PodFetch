import { useCallback } from 'react';
import {
    View,
    ActivityIndicator,
    ScrollView,
    Alert,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/Button';
import { ListCard, ListRow } from '@/components/ui/Card';
import { EmptyState, LoadingView } from '@/components/ui/Feedback';
import { useTheme } from '@/hooks/useTheme';
import { $api } from '@/client';
import { useStore } from '@/store/store';
import { components } from '@/schema';
import { getAuthenticatedMediaUrl } from '@/utils/mediaUrl';

type CastDevice = components['schemas']['CastDeviceResponse'];

const isOnline = (agentId?: string | null, lastSeenAt?: string | null): boolean => {
    if (!agentId || !lastSeenAt) return false;
    const seen = Date.parse(lastSeenAt);
    if (Number.isNaN(seen)) return false;
    return Date.now() - seen < 60_000;
};

type Props = {
    visible: boolean;
    onClose: () => void;
};

export const CastBottomSheet = ({ visible, onClose }: Props) => {
    const { t } = useTranslation();
    const { colors } = useTheme();
    const selectedPodcastEpisode = useStore((s) => s.podcastEpisodeRecord);
    const stopAndClearPlayer = useStore((s) => s.stopAndClearPlayer);
    const setCastSession = useStore((s) => s.setCastSession);
    const serverUrl = useStore((s) => s.serverUrl);
    const authType = useStore((s) => s.authType);
    const userApiKey = useStore((s) => s.userApiKey);
    const audioPlayer = useStore((s) => s.audioPlayer);

    const { data: devices, isLoading, refetch } = $api.useQuery(
        'get',
        '/api/v1/cast/devices',
        {},
        { enabled: visible },
    );

    const startSessionMutation = $api.useMutation('post', '/api/v1/cast/sessions');

    const handleSelectDevice = useCallback(
        async (device: CastDevice) => {
            if (!selectedPodcastEpisode?.podcastEpisode || !serverUrl) return;
            const ep = selectedPodcastEpisode.podcastEpisode;
            const apiKey = authType === 'basic' ? userApiKey : null;
            const playableUrl = ep.local_url
                ? getAuthenticatedMediaUrl(ep.local_url, serverUrl, apiKey)
                : ep.url;

            try {
                const session = await startSessionMutation.mutateAsync({
                    body: {
                        chromecast_uuid: device.chromecast_uuid,
                        episode_id: ep.episode_id,
                        url: playableUrl,
                        mime: 'audio/mpeg',
                        title: ep.name,
                        artwork_url: ep.image_url || null,
                        duration_secs: ep.total_time || null,
                    },
                });

                if (audioPlayer) {
                    try {
                        audioPlayer.pause();
                    } catch {
                        // ignore
                    }
                }
                stopAndClearPlayer();
                setCastSession(session, device.name);
                onClose();
            } catch (err) {
                console.error('Failed to start cast session:', err);
                Alert.alert(
                    t('error', { defaultValue: 'Error' }),
                    t('cast-start-failed', { defaultValue: 'Could not start casting.' }),
                );
            }
        },
        [
            selectedPodcastEpisode,
            serverUrl,
            authType,
            userApiKey,
            audioPlayer,
            stopAndClearPlayer,
            setCastSession,
            startSessionMutation,
            onClose,
            t,
        ],
    );

    return (
        <Sheet visible={visible} onClose={onClose} title={t('cast-to', { defaultValue: 'Cast to' })} maxHeight="80%">
            {isLoading ? (
                <LoadingView />
            ) : !devices || devices.length === 0 ? (
                <View style={{ padding: 18 }}>
                    <EmptyState
                        icon="tv-outline"
                        title={t('cast-empty-title', { defaultValue: 'No cast devices' })}
                        message={t('cast-no-devices', {
                            defaultValue: 'No cast devices available. An agent on your home LAN is required.',
                        })}
                        action={
                            <Button
                                variant="secondary"
                                block={false}
                                icon="refresh"
                                label={t('refresh', { defaultValue: 'Refresh' })}
                                onPress={() => refetch()}
                            />
                        }
                    />
                </View>
            ) : (
                <ScrollView contentContainerStyle={{ padding: 18 }}>
                    <ListCard>
                        {devices.map((device) => {
                            const online = isOnline(device.agent_id, device.last_seen_at);
                            const disabled = !online || startSessionMutation.isPending;
                            const kind = device.kind === 'chromecast_shared'
                                ? t('cast-kind-shared', { defaultValue: 'Shared' })
                                : t('cast-kind-personal', { defaultValue: 'Personal' });
                            return (
                                <ListRow
                                    key={device.chromecast_uuid}
                                    icon="tv-outline"
                                    iconColor={online ? colors.primary : undefined}
                                    title={device.name}
                                    subtitle={`${online ? t('online', { defaultValue: 'Online' }) : t('offline', { defaultValue: 'Offline' })} · ${kind}`}
                                    disabled={disabled}
                                    chevron={false}
                                    onPress={() => handleSelectDevice(device)}
                                    trailing={startSessionMutation.isPending
                                        ? <ActivityIndicator size="small" color={colors.primary} />
                                        : undefined}
                                />
                            );
                        })}
                    </ListCard>
                </ScrollView>
            )}
        </Sheet>
    );
};
