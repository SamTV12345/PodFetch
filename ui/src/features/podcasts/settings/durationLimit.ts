/** A duration limit is stored in seconds, and entered in whole minutes. */

/** The minutes a limit of `seconds` is shown as; '' for no limit. */
export const secondsToMinutes = (seconds: number | null | undefined): number | '' =>
    seconds ? Math.max(1, Math.round(seconds / 60)) : ''

/** The limit in seconds that the entered text stands for; null for none. */
export const minutesToSeconds = (entered: string): number | null => {
    const minutes = Math.round(Number(entered))
    return entered.trim() !== '' && minutes > 0 ? minutes * 60 : null
}

/** Whether a minimum longer than the maximum was entered: nothing would be shown. */
export const limitsContradict = (min: number | null | undefined, max: number | null | undefined): boolean =>
    !!min && !!max && min > max
