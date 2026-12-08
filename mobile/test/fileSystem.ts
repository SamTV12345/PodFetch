/**
 * expo-file-system/legacy in memory. Downloads don't finish on their own:
 * a test resolves, fails or reports progress for each one.
 */
type Progress = { totalBytesWritten: number; totalBytesExpectedToWrite: number }

export type FakeDownload = {
    url: string
    path: string
    reportProgress: (written: number, total: number) => void
    finish: (bytes?: number) => Promise<void>
    fail: (error: Error) => Promise<void>
    paused: boolean
}

export const files = new Map<string, number>()
export const downloads: FakeDownload[] = []

export const documentDirectory = 'file:///documents/'

export const getInfoAsync = jest.fn(async (path: string) =>
    files.has(path) || [...files.keys()].some((file) => file.startsWith(path))
        ? { exists: true, isDirectory: !files.has(path), size: files.get(path) ?? 0, uri: path }
        : { exists: false, isDirectory: false, uri: path },
)

/** Text files a test puts on the device, e.g. a picked OPML export. */
export const textFiles = new Map<string, string>()

export const readAsStringAsync = jest.fn(async (path: string) => {
    const content = textFiles.get(path)
    if (content === undefined) throw new Error(`File ${path} does not exist`)
    return content
})

export const makeDirectoryAsync = jest.fn(async () => {})

export const deleteAsync = jest.fn(async (path: string) => {
    files.delete(path)
})

export const createDownloadResumable = jest.fn(
    (url: string, path: string, _options: unknown, onProgress?: (progress: Progress) => void) => {
        let settle: { resolve: (value: { uri: string } | undefined) => void; reject: (error: Error) => void }
        const done = new Promise<{ uri: string } | undefined>((resolve, reject) => {
            settle = { resolve, reject }
        })
        const download: FakeDownload = {
            url,
            path,
            paused: false,
            reportProgress: (written, total) =>
                onProgress?.({ totalBytesWritten: written, totalBytesExpectedToWrite: total }),
            finish: async (bytes = 1000) => {
                files.set(path, bytes)
                settle.resolve({ uri: path })
                await flush()
            },
            fail: async (error) => {
                settle.reject(error)
                await flush().catch(() => {})
            },
        }
        downloads.push(download)
        return {
            downloadAsync: () => done,
            // Like expo: pausing settles a running downloadAsync without a result.
            pauseAsync: jest.fn(async () => {
                download.paused = true
                settle.resolve(undefined)
            }),
        }
    },
)

/** Lets awaited promise chains run to the end. */
export const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

export const resetFileSystem = () => {
    files.clear()
    textFiles.clear()
    downloads.length = 0
}
