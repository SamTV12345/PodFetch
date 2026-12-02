import { create } from 'zustand'

/** An OPML import: the server reports each feed of the file over the socket. */
type OpmlImportState = {
    /** Feeds in the uploaded file. */
    expected: number
    /** One entry per reported feed: added or failed. */
    results: boolean[]
    errors: string[]
    start: (expected: number) => void
    recordAdded: () => void
    recordFailed: (message: string) => void
}

const useOpmlImport = create<OpmlImportState>((set) => ({
    expected: 0,
    results: [],
    errors: [],
    start: (expected) => set({ expected, results: [], errors: [] }),
    recordAdded: () => set((state) => ({ results: [...state.results, true] })),
    recordFailed: (message) =>
        set((state) => ({ results: [...state.results, false], errors: [...state.errors, message] })),
}))

export const isImporting = (state: Pick<OpmlImportState, 'expected' | 'results'>) =>
    state.expected > 0 && state.results.length < state.expected

/** Feed URLs in an OPML document (the outlines' xmlUrl attributes). */
export const countFeeds = (opml: string) => (opml.match(/xmlUrl\s*=/gi) ?? []).length

export default useOpmlImport
