import { act, fireEvent, screen, waitFor } from '@testing-library/react-native'
import { Alert, type AlertButton } from 'react-native'
import { downloadManager } from '@/store/downloadManager'
import { downloads, type FakeDownload, files, flush } from '@/test/fileSystem'
import { anEpisode, aPodcast } from '@/test/fixtures'
import { renderWithProviders } from '@/test/render'
import { DownloadButton, DownloadStatusIcon } from './DownloadButton'

// The button on top of the real download manager: tapping really starts,
// cancels or deletes a download, the Alert is answered like a user would.

let nextId = 0
const freshEpisode = () => anEpisode({ episode_id: `button-episode-${++nextId}` })

const nextDownload = async (count = 1) => {
    for (let i = 0; i < 20 && downloads.length < count; i++) await act(flush)
    return downloads[count - 1]
}

/** Presses the button of the open Alert that has this label. */
const answerAlert = async (alert: jest.SpyInstance, label: string) => {
    const buttons = alert.mock.calls.at(-1)?.[2] as AlertButton[]
    await act(async () => {
        await buttons.find((button) => button.text === label)?.onPress?.()
    })
}

let alert: jest.SpyInstance
beforeEach(() => {
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
    jest.spyOn(console, 'log').mockImplementation(() => {})
    jest.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => jest.restoreAllMocks())

/** The press handler waits for the whole download; this settles the download meanwhile, outside act. */
const whenDownloadStarts = async (settle: (download: FakeDownload) => Promise<void>) => {
    for (let i = 0; i < 50 && downloads.length === 0; i++) await flush()
    const download = downloads[0]
    if (!download) throw new Error('no download started')
    await settle(download)
}

it('downloads an episode on tap and then shows it as downloaded', async () => {
    const episode = freshEpisode()
    await renderWithProviders(<DownloadButton episode={episode} podcast={aPodcast()} />)
    expect(await screen.findByTestId('icon-arrow-down-circle-outline')).toBeOnTheScreen()

    const finished = whenDownloadStarts((download) => download.finish())
    await fireEvent.press(screen.getByRole('button', { name: 'download' }))
    await finished

    expect(await screen.findByTestId('icon-checkmark-circle')).toBeOnTheScreen()
    expect(await downloadManager.isDownloaded(episode.episode_id)).toBe(true)
})

it('shows the progress of a running download', async () => {
    const episode = freshEpisode()
    const done = downloadManager.downloadEpisode(episode, aPodcast())
    const download = await nextDownload()
    await renderWithProviders(<DownloadButton episode={episode} podcast={aPodcast()} />)

    await act(async () => download.reportProgress(420, 1000))
    expect(screen.getByText('42%')).toBeOnTheScreen()

    await act(() => download.finish())
    await done
    expect(await screen.findByTestId('icon-checkmark-circle')).toBeOnTheScreen()
})

it('asks before cancelling a running download', async () => {
    const episode = freshEpisode()
    const done = downloadManager.downloadEpisode(episode, aPodcast())
    const download = await nextDownload()
    await renderWithProviders(<DownloadButton episode={episode} podcast={aPodcast()} />)

    await fireEvent.press(await screen.findByRole('button', { name: 'download' }))
    expect(alert).toHaveBeenCalledWith('download-cancel-title', 'download-cancel-message', expect.any(Array))
    await answerAlert(alert, 'no')
    expect(download.paused).toBe(false)

    await fireEvent.press(screen.getByRole('button', { name: 'download' }))
    await answerAlert(alert, 'yes')
    await done

    expect(download.paused).toBe(true)
    expect(await screen.findByTestId('icon-arrow-down-circle-outline')).toBeOnTheScreen()
})

it('asks before deleting a downloaded episode', async () => {
    const episode = freshEpisode()
    const done = downloadManager.downloadEpisode(episode, aPodcast())
    await (await nextDownload()).finish()
    await done
    await renderWithProviders(<DownloadButton episode={episode} podcast={aPodcast()} />)

    await fireEvent.press(await screen.findByRole('button', { name: 'download' }))
    expect(alert).toHaveBeenCalledWith('download-delete-title', 'download-delete-message', expect.any(Array))
    await answerAlert(alert, 'delete')

    expect(await screen.findByTestId('icon-arrow-down-circle-outline')).toBeOnTheScreen()
    expect(files.size).toBe(0)
})

it('tells the user why a download failed', async () => {
    await renderWithProviders(<DownloadButton episode={freshEpisode()} podcast={aPodcast()} />)
    const failed = whenDownloadStarts((download) => download.fail(new Error('Kein Speicherplatz')))
    await fireEvent.press(await screen.findByRole('button', { name: 'download' }))
    await failed

    await waitFor(() => expect(alert).toHaveBeenCalledWith('download-failed', 'Kein Speicherplatz'))
    expect(screen.getByTestId('icon-arrow-down-circle-outline')).toBeOnTheScreen()
})

describe('DownloadStatusIcon', () => {
    it('shows nothing for an episode that is not on the device', async () => {
        await renderWithProviders(<DownloadStatusIcon episodeId="not-downloaded" />)
        await act(flush)

        expect(screen.queryByTestId('icon-arrow-down-circle')).toBeNull()
    })

    it('marks a downloaded episode', async () => {
        const episode = freshEpisode()
        const done = downloadManager.downloadEpisode(episode, aPodcast())
        await (await nextDownload()).finish()
        await done

        await renderWithProviders(<DownloadStatusIcon episodeId={episode.episode_id} wrapperStyle={{}} />)

        expect(await screen.findByTestId('icon-arrow-down-circle')).toBeOnTheScreen()
    })
})
