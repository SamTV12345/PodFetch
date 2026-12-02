import { isRouteErrorResponse, useRouteError } from 'react-router-dom'
import { ErrorScreen } from '@/components/ErrorScreen'

/** errorElement of the routes: a failed page instead of a blank screen. */
export const RouteError = () => {
    const error = useRouteError()
    const normalized = isRouteErrorResponse(error) ? new Error(`${error.status} ${error.statusText}`) : error
    return <ErrorScreen error={normalized} homeHref={import.meta.env.BASE_URL} />
}
