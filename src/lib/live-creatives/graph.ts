// Meta Graph calls for live creatives. Auth goes through metaGraphFetch:
// the token is trimmed, sent as Authorization: Bearer, and never put in the URL.

import {
  metaGraphFetch,
  scrubSecret,
  stripAccessToken,
  type MetaGraphFetch,
} from '@/lib/meta-graph';

const GRAPH = 'https://graph.facebook.com/v21.0';

export function graphBase(): string {
  return GRAPH;
}

export { scrubSecret, stripAccessToken };

export type GraphFetch = MetaGraphFetch;

export async function metaGraphGet(
  url: string,
  token: string,
  fetchImpl: GraphFetch = fetch,
): Promise<any> {
  const res = await metaGraphFetch(url, token, undefined, fetchImpl);
  const json = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
  if (!res.ok || json?.error) {
    const message = json?.error?.message || `Meta HTTP ${res.status}`;
    throw new Error(scrubSecret(message, token));
  }
  return json;
}

export function tokenDead(message: string): boolean {
  return /access token|oauth|session has expired|validating access token|error validating/i.test(message);
}

/** True while the run still has reserveMs left inside budgetMs. */
export function brandBudgetOpen(
  startedAt: number,
  now: number,
  budgetMs: number,
  reserveMs = 20_000,
): boolean {
  return now - startedAt < budgetMs - reserveMs;
}
