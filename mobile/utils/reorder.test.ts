import { dropIndex, makesWay, moved } from './reorder'

it('moves an item up, down and to the ends', () => {
    expect(moved(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b'])
    expect(moved(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c'])
    expect(moved(['a', 'b', 'c'], 0, 3)).toEqual(['a', 'b', 'c'])
    expect(moved(['a', 'b', 'c'], 0, -1)).toEqual(['a', 'b', 'c'])
})

it('drops a row where most of it is, and never outside the list', () => {
    expect(dropIndex(1, 40, 100, 4)).toBe(1)
    expect(dropIndex(1, 60, 100, 4)).toBe(2)
    expect(dropIndex(1, -160, 100, 4)).toBe(0)
    expect(dropIndex(1, 5000, 100, 4)).toBe(3)
})

it('lets only the rows between make way', () => {
    const rows = [0, 1, 2, 3]
    expect(rows.map((row) => makesWay(row, 0, 2))).toEqual([0, -1, -1, 0])
    expect(rows.map((row) => makesWay(row, 3, 1))).toEqual([0, 1, 1, 0])
    expect(rows.map((row) => makesWay(row, 1, 1))).toEqual([0, 0, 0, 0])
})
