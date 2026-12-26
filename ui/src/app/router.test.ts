import type { RouteObject } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { routes } from './router'

const lazyRoutes = (list: RouteObject[], parent = ''): [string, NonNullable<RouteObject['lazy']>][] =>
    list.flatMap((route) => {
        const path = route.index ? `${parent}/(index)` : `${parent}/${route.path ?? ''}`.replace(/\/+/g, '/')
        const own: [string, NonNullable<RouteObject['lazy']>][] =
            typeof route.lazy === 'function' ? [[path, route.lazy]] : []
        return [...own, ...lazyRoutes(route.children ?? [], route.index ? parent : path)]
    })

describe('routes', () => {
    // A renamed export or moved page only fails when someone opens the page; catch it here.
    // The first page loads everything the pages share, which takes a slow CI machine longer than the usual limit.
    it.each(lazyRoutes(routes))('%s loads a page component', { timeout: 60_000 }, async (_path, lazy) => {
        const module = await (lazy as () => Promise<{ Component?: unknown }>)()
        expect(typeof module.Component).toBe('function')
    })
})
