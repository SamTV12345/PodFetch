/** Stable keys for a list of loading placeholders, which have no ids of their own. */
export const placeholderKeys = (count: number): string[] =>
    Array.from({ length: count }, (_, position) => `placeholder-${position}`)
