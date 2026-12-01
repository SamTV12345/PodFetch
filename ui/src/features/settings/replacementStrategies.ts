/** How characters that are invalid in file names are replaced, with their translation keys. */
export const REPLACEMENT_STRATEGIES = [
    { translationKey: 'dash-separated', value: 'replace-with-dash' },
    { translationKey: 'dash-separated-with-space', value: 'replace-with-dash-and-underscore' },
    { translationKey: 'remove', value: 'remove' },
]
