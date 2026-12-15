/**
 * `window.fetch` throws `TypeError: Failed to execute 'fetch' on 'Window':
 * Illegal invocation` when it is called as a method (`deps.fetch(url)`),
 * because `this` is no longer the window. A bare `fetch(url)` call is fine.
 * Return a function that always invokes the original with the window as `this`.
 */
export function bindWindowFetch(fetchImpl: typeof fetch): typeof fetch {
  return (input: RequestInfo | URL, init?: RequestInit) => fetchImpl.call(globalThis, input, init);
}
