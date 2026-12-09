import { reportedHeight } from './html'

it.each([
    ['{"height":120}', 120],
    ['{"height":900}', 300],
    ['{"height":0}', null],
    ['{"height":"120"}', null],
    ['not json', null],
])('%p reports %p', (message, height) => {
    expect(reportedHeight(message)).toBe(height)
})
