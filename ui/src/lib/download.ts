/** Lets the browser save `source` (a URL or the content itself) as `filename`. */
export const downloadFile = (source: string | Blob, filename: string) => {
    const href = typeof source === 'string' ? source : URL.createObjectURL(source)
    const link = document.createElement('a')
    link.href = href
    link.download = filename
    link.rel = 'noopener'
    link.click()
    if (typeof source !== 'string') {
        URL.revokeObjectURL(href)
    }
}
