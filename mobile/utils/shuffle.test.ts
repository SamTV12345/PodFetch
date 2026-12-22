import { shuffled } from './shuffle'

it('returns every item once and leaves the list as it was', () => {
    const items = [1, 2, 3, 4]

    const result = shuffled(items, () => 0)

    expect(result).toEqual([2, 3, 4, 1])
    expect(items).toEqual([1, 2, 3, 4])
})
