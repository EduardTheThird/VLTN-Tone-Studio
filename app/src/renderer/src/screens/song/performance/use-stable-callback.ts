import { useCallback, useInsertionEffect, useRef } from "react";

/**
 * A function whose identity never changes and that always runs the latest `fn`. The Performance views are memoised, so a handler
 * passed to them keeps its identity and a view re-renders only when the values it shows change. The latest `fn` is taken before any
 * layout or passive effect of the commit runs, so a child effect never calls an older one.
 */
export function useStableCallback<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const latest = useRef(fn);
  useInsertionEffect(() => {
    latest.current = fn;
  });
  return useCallback((...args: A) => latest.current(...args), []);
}
