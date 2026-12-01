import {DependencyList, EffectCallback, useEffect, useRef} from "react";
import {useAnimationFrame} from "./AnimationFrameHook";

const defaultDeps: DependencyList = []

/** Runs `fn` `wait` ms after `deps` last changed (not on mount). */
export const useDebounce = (
    fn: EffectCallback,
    wait = 0,
    deps = defaultDeps
): void => {
    const isFirstRender = useRef(true)
    const render = useAnimationFrame(fn, wait)

    useEffect(() => {
        if (isFirstRender.current) {
            isFirstRender.current = false
            return
        }
        render()
        // The caller's dependency list decides when to debounce.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, deps)
}
