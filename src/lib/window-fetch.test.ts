import { describe, expect, it } from 'vitest';
import { bindWindowFetch } from '@/lib/window-fetch';

describe('bindWindowFetch', () => {
  it('keeps a browser fetch callable after it is stored on an object', async () => {
    function windowFetch(this: unknown, input: RequestInfo | URL): Promise<Response> {
      if (this != null && this !== globalThis) {
        throw new TypeError("Failed to execute 'fetch' on 'Window': Illegal invocation");
      }
      return Promise.resolve(new Response(String(input), { status: 200 }));
    }

    const detached = { fetch: windowFetch };
    expect(() => detached.fetch('/api/batch-name')).toThrow(/Illegal invocation/);

    const bound = { fetch: bindWindowFetch(windowFetch) };
    const res = await bound.fetch('/api/batch-name', { method: 'POST' });
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('/api/batch-name');
  });
});
