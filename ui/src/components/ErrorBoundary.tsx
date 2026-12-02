import { Component, type ReactNode } from 'react'
import { ErrorScreen } from './ErrorScreen'

type ErrorBoundaryProps = { children: ReactNode }
type ErrorBoundaryState = { error?: unknown }

/**
 * The last line of defense around the whole app, for errors outside the
 * router (whose routes have their own errorElement). Error boundaries are
 * still class components in React 19.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
    override state: ErrorBoundaryState = {}

    static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
        return { error: error ?? new Error('Unknown error') }
    }

    override componentDidCatch(error: unknown) {
        console.error('Unhandled render error:', error)
    }

    override render() {
        return this.state.error === undefined ? this.props.children : <ErrorScreen error={this.state.error} />
    }
}
