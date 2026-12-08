/**
 * A tiny fetch router: tests declare what the server answers for
 * "METHOD /path/{param}", every request is recorded. Unmatched requests
 * answer 404, so a missing route shows up as a failed request.
 */
type Recorded = { method: string; url: string; path: string; headers: Headers; body: unknown }
type Answer = { status?: number; json?: unknown } | ((request: Recorded) => { status?: number; json?: unknown })

const routes = new Map<string, Answer>()
export const requests: Recorded[] = []

const matches = (pattern: string, path: string) => new RegExp(`^${pattern.replace(/\{[^/]+\}/g, '[^/]+')}$`).test(path)

export const mockApi = (answers: Record<string, Answer>) => {
    for (const [route, answer] of Object.entries(answers)) routes.set(route, answer)
}

export const resetApi = () => {
    routes.clear()
    requests.length = 0
}

/** Requests whose "METHOD /path" matches, e.g. `requestsTo('POST /api/v1/podcasts/episode')`. */
export const requestsTo = (route: string) => {
    const [method, pattern] = route.split(' ')
    return requests.filter((request) => request.method === method && matches(pattern, request.path))
}

const readBody = async (request: Request) => {
    const text = await request.text()
    if (!text) return undefined
    try {
        return JSON.parse(text)
    } catch {
        return text
    }
}

export const fetchMock = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(input, init)
    const url = new URL(request.url)
    const recorded: Recorded = {
        method: request.method,
        url: request.url,
        path: url.pathname,
        headers: request.headers,
        body: await readBody(request),
    }
    requests.push(recorded)

    const route = [...routes.keys()].find((key) => {
        const [method, pattern] = key.split(' ')
        return method === recorded.method && matches(pattern, recorded.path)
    })
    const answer = route ? routes.get(route) : { status: 404, json: { error: 'no mock for this route' } }
    const { status = 200, json } = typeof answer === 'function' ? answer(recorded) : (answer ?? {})
    return new Response(json === undefined ? null : JSON.stringify(json), {
        status,
        headers: { 'Content-Type': 'application/json' },
    })
})
