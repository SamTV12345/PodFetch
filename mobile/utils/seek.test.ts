import { skipTarget } from './seek'

it.each([
    [100, -15, 1800, 85],
    [100, 30, 1800, 130],
    [5, -15, 1800, 0],
    [1790, 30, 1800, 1800],
    [100, 30, 0, 130],
])('from %p by %p (length %p) lands at %p', (current, delta, duration, target) => {
    expect(skipTarget(current, delta, duration)).toBe(target)
})
