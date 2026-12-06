// Shared Meta Graph client. The token is trimmed and sent only as
// Authorization: Bearer. It is never placed in the query string.

export type MetaGraphFetch = (url: string, init?: RequestInit) => Promise<Response>;

export function trimMetaToken(token: string): string {
  return token.trim();
}

/** True for an access_token query or hash param. Does not match input_token. */
function urlCarriesAccessToken(url: string): boolean {
  return /(?:^|[?&#])access_token=/i.test(url);
}

/** Drop access_token so a paging URL can be retried with the Authorization header. */
export function stripAccessToken(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.searchParams.delete('access_token');
    return parsed.toString();
  } catch {
    return url.replace(/([?&])access_token=[^&]*&?/gi, '$1').replace(/[?&]$/, '');
  }
}

export function scrubSecret(message: string, secret?: string): string {
  let next = message
    .replace(/bearer\s+\S+/gi, 'Bearer (redacted)')
    .replace(/input_token=[^\s&]+/gi, 'input_token=(redacted)')
    .replace(/(^|[^a-z_])access_token=[^\s&]+/gi, '$1access_token=(redacted)');
  const forms: string[] = [];
  const pushForm = (value: string) => {
    if (value.length >= 8 && !forms.includes(value)) forms.push(value);
  };
  if (secret) {
    pushForm(secret);
    const trimmed = secret.trim();
    if (trimmed) {
      pushForm(trimmed);
      pushForm(encodeURIComponent(trimmed));
    }
  }
  const ordered = forms.sort((a, b) => b.length - a.length);
  for (const value of ordered) {
    if (next.includes(value)) next = next.split(value).join('(redacted)');
  }
  return next.slice(0, 400);
}

/**
 * Graph GET (or any method in init). A URL that still carries access_token,
 * including a paging cursor Meta echoed back, is stripped before the request.
 * URLs that do not contain access_token are sent unchanged.
 */
export async function metaGraphFetch(
  url: string,
  token: string,
  init?: RequestInit,
  fetchImpl: MetaGraphFetch = fetch,
): Promise<Response> {
  const clean = urlCarriesAccessToken(url) ? stripAccessToken(url) : url;
  if (urlCarriesAccessToken(clean)) {
    throw new Error('Refusing to call Meta with access_token in the query string');
  }
  const headers = new Headers(init?.headers);
  headers.set('Authorization', `Bearer ${trimMetaToken(token)}`);
  return fetchImpl(clean, { ...init, headers });
}
