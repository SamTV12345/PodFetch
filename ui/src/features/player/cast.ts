import type { components } from '../../../schema'

export type CastDevice = components['schemas']['CastDeviceResponse']

const MIME_BY_EXTENSION: Record<string, string> = {
    m4a: 'audio/mp4',
    mp4: 'audio/mp4',
    aac: 'audio/mp4',
    ogg: 'audio/ogg',
    opus: 'audio/ogg',
    webm: 'audio/webm',
    wav: 'audio/wav',
    flac: 'audio/flac',
}

/** The MIME type a cast device needs, from the file extension; MP3 unless known otherwise. */
export const guessMimeFromUrl = (url: string | undefined | null): string => {
    const extension = url?.split('?')[0]?.split('.').pop()?.toLowerCase() ?? ''
    return MIME_BY_EXTENSION[extension] ?? 'audio/mpeg'
}

/** Translation key of the kind of cast device. */
export const deviceKindKey = (device: CastDevice) => {
    if (device.kind.startsWith('mopidy')) return 'cast-kind-mopidy'
    return device.kind === 'chromecast_shared' ? 'cast-kind-shared' : 'cast-kind-personal'
}
