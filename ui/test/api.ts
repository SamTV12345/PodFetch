import { http, HttpResponse, type JsonBodyType } from 'msw'
import type { paths } from '../schema'

/** The API origin the app talks to in tests (see vitest.config.ts). */
export const API = 'http://localhost:3000'

type JsonOf<Path extends keyof paths, Method extends 'get' | 'post' | 'put' | 'delete'> =
    paths[Path][Method] extends { responses: { 200: { content: { 'application/json': infer Body } } } }
        ? Body
        : never

/** Turns an OpenAPI path like `/api/v1/users/{username}` into an MSW path. */
const toMswPath = (path: string) => API + path.replace(/\{([^}]+)\}/g, ':$1')

/**
 * A typed GET handler: the response body must match the OpenAPI schema of
 * the endpoint.
 */
export const apiGet = <Path extends keyof paths>(
    path: Path,
    body: JsonOf<Path, 'get'> | ((params: Record<string, string>) => JsonOf<Path, 'get'>),
) =>
    http.get(toMswPath(path as string), ({ params }) =>
        HttpResponse.json(
            (typeof body === 'function'
                ? (body as (p: Record<string, string>) => unknown)(params as Record<string, string>)
                : body) as JsonBodyType,
        ),
    )
