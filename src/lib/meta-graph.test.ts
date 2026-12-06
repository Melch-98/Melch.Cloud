import { describe, expect, it } from 'vitest';
import { metaGraphFetch, scrubSecret, stripAccessToken } from '@/lib/meta-graph';

const TOKEN = 'meta-token-should-not-leak';

describe('metaGraphFetch', () => {
  it('sends a trimmed token as a Bearer header and strips it from the URL', async () => {
    let seenUrl = '';
    let seenAuth = '';
    const res = await metaGraphFetch(
      `https://graph.facebook.com/v21.0/act_1/ads?limit=1&access_token=${TOKEN}&after=cursor`,
      `  ${TOKEN}\n`,
      undefined,
      async (url, init) => {
        seenUrl = url;
        seenAuth = new Headers(init?.headers).get('authorization') || '';
        return new Response(JSON.stringify({ data: [] }), { status: 200 });
      },
    );
    expect(res.ok).toBe(true);
    expect(seenAuth).toBe(`Bearer ${TOKEN}`);
    expect(seenUrl).not.toContain('access_token');
    expect(seenUrl).not.toContain(TOKEN);
    expect(seenUrl).not.toContain('%0A');
    expect(new URL(seenUrl).searchParams.get('limit')).toBe('1');
    expect(new URL(seenUrl).searchParams.get('after')).toBe('cursor');
    expect(stripAccessToken(seenUrl)).toBe(seenUrl);
  });

  it('keeps debug_token input_token and still strips access_token', async () => {
    let seenUrl = '';
    let seenAuth = '';
    await metaGraphFetch(
      'https://graph.facebook.com/v21.0/debug_token?input_token=inspect-me&access_token=sekret-token-value',
      '  sekret-token-value\n',
      undefined,
      async (url, init) => {
        seenUrl = url;
        seenAuth = new Headers(init?.headers).get('authorization') || '';
        return new Response('{}', { status: 200 });
      },
    );
    expect(seenAuth).toBe('Bearer sekret-token-value');
    expect(seenUrl).toContain('input_token=inspect-me');
    expect(seenUrl).not.toContain('access_token');
    expect(seenUrl).not.toContain('sekret-token-value');
  });

  it('leaves a URL that has no access_token unchanged', async () => {
    const url = 'https://graph.facebook.com/v21.0/act_1/insights?time_range={"since":"2026-01-01"}';
    let seenUrl = '';
    await metaGraphFetch(url, TOKEN, undefined, async (called) => {
      seenUrl = called;
      return new Response('{}', { status: 200 });
    });
    expect(seenUrl).toBe(url);
  });

  it('refuses a URL that still contains access_token after stripping', async () => {
    let called = false;
    await expect(metaGraphFetch(
      'https://graph.facebook.com/v21.0/act_1/ads#access_token=sekret',
      TOKEN,
      undefined,
      async () => {
        called = true;
        return new Response('{}', { status: 200 });
      },
    )).rejects.toThrow(/access_token in the query string/);
    expect(called).toBe(false);
  });

  it('keeps other headers and overwrites Authorization', async () => {
    let seenAuth = '';
    let seenAgent = '';
    await metaGraphFetch(
      'https://graph.facebook.com/v21.0/me',
      TOKEN,
      { headers: { 'User-Agent': 'melch-cloud', Authorization: 'Bearer stale' } },
      async (_url, init) => {
        const headers = new Headers(init?.headers);
        seenAuth = headers.get('authorization') || '';
        seenAgent = headers.get('user-agent') || '';
        return new Response('{}', { status: 200 });
      },
    );
    expect(seenAuth).toBe(`Bearer ${TOKEN}`);
    expect(seenAgent).toBe('melch-cloud');
  });
});

describe('scrubSecret', () => {
  it('removes the token, a padded copy, and an access_token query echo', () => {
    const message = scrubSecret(
      `Malformed access_token=${TOKEN} and raw ${TOKEN}\n`,
      `  ${TOKEN}\n`,
    );
    expect(message).toContain('access_token=(redacted)');
    expect(message).not.toContain(TOKEN);
  });
});
