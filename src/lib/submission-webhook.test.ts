import { createHmac } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  GALWAY_BRAND_ID,
  SUBMISSION_WEBHOOK_MAX_ATTEMPTS,
  SUBMISSION_WEBHOOK_RETRY_LIMIT,
  buildSubmissionWebhookPayload,
  configuredSubmissionWebhook,
  isCodeOnlyPartnership,
  isRetryableWebhookFailure,
  maybeDeliverSubmissionSyncedWebhook,
  retryUndeliveredSubmissionWebhooks,
  signSubmissionWebhookBody,
  submissionWebhookEnvSuffix,
} from '@/lib/submission-webhook';

const OTHER_BRAND_ID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const SUBMISSION_ID = '1f2e7c52-8790-4152-86d6-0b50e6792e7d';
const TEST_SECRET = 'test-webhook-secret';

type DeliveryRow = {
  submission_id: string;
  brand_id: string;
  event_id: string;
  claimed_at: string;
  delivered_at?: string | null;
  last_status?: number | null;
  last_error?: string | null;
  attempt_count?: number | null;
  last_attempt_at?: string | null;
  retry_lock_until?: string | null;
};

function galwayEnv(url: string): Record<string, string | undefined> {
  const suffix = submissionWebhookEnvSuffix(GALWAY_BRAND_ID);
  return {
    [`SUBMISSION_WEBHOOK_URL_${suffix}`]: url,
    [`SUBMISSION_WEBHOOK_SECRET_${suffix}`]: TEST_SECRET,
  };
}

function sampleSubmission(overrides: Record<string, unknown> = {}) {
  return {
    id: SUBMISSION_ID,
    brand_id: GALWAY_BRAND_ID,
    batch_name: 'GAL_261223_0002',
    creative_type: 'static',
    platform: 'meta',
    batch_status: 'new',
    is_carousel: false,
    is_flexible: false,
    is_whitelist: false,
    creator_name: '',
    creator_social_handle: null,
    partnership_delivery: null,
    ad_code: null,
    landing_page_url: 'https://galwaybaygolf.com/pages/stocking-stuffer-event#vip-tier-final-sale',
    copy_headline: null,
    copy_body: '',
    copy_title: '',
    copy_cta: null,
    notes: 'A few more iterations',
    file_count: 1,
    drive_sync_status: 'synced',
    drive_folder_url: 'https://www.dropbox.com/home/Galway',
    created_at: '2026-12-23T19:39:41Z',
    brands: { id: GALWAY_BRAND_ID, slug: 'galway-bay-apparel', name: 'Galway Bay Apparel' },
    ...overrides,
  };
}

function sampleFile() {
  return {
    id: 'file-1',
    file_name: '2f332d9b-5978-4d44-a360-d9fb91d359b4.png',
    original_file_name: '2f332d9b-5978-4d44-a360-d9fb91d359b4.png',
    file_type: 'image/png',
    aspect_ratio: '4x5',
    width: 1122,
    height: 1402,
    file_url: `${GALWAY_BRAND_ID}/GAL_261223_0002/2f332d9b-5978-4d44-a360-d9fb91d359b4.png`,
    dropbox_path: '/Galway Bay Apparel/GAL_261223_0002/2f332d9b-5978-4d44-a360-d9fb91d359b4.png',
    product_name: null,
    ad_name: null,
  };
}

function rowMatchesOr(row: DeliveryRow, clause: string): boolean {
  if (clause.includes('retry_lock_until.is.null')) {
    if (!row.retry_lock_until) return true;
    const before = clause.split('retry_lock_until.lt.')[1];
    return Boolean(before && Date.parse(row.retry_lock_until) < Date.parse(before));
  }
  if (clause.includes('last_status.gte.500')) {
    if (typeof row.last_status === 'number' && row.last_status >= 500) return true;
    if (row.last_status === 429) return true;
    return row.last_status == null && Boolean(row.last_error);
  }
  return true;
}

function fakeSupabase(options: {
  submission?: Record<string, unknown> | null;
  files?: Array<Record<string, unknown>>;
  missingTable?: boolean;
  claimDelayMs?: number;
  filesError?: boolean;
  existingClaims?: DeliveryRow[];
} = {}) {
  const claims = new Map<string, DeliveryRow>();
  for (const row of options.existingClaims || []) claims.set(row.submission_id, { ...row });
  const submission = options.submission === undefined ? sampleSubmission() : options.submission;
  const files = options.files ?? [sampleFile()];

  const supabase = {
    from(table: string) {
      const filters: Record<string, unknown> = {};
      const nullFilters = new Set<string>();
      const orClauses: string[] = [];
      const comparisons: Array<{ op: 'lt' | 'lte' | 'gte'; column: string; value: unknown }> = [];
      let patch: Record<string, unknown> | null = null;
      let inserted: Record<string, unknown> | null = null;
      let selecting = false;
      let rowLimit: number | null = null;
      const api: Record<string, unknown> = {};
      api.select = () => {
        selecting = true;
        return api;
      };
      api.insert = (value: Record<string, unknown>) => {
        inserted = value;
        return api;
      };
      api.update = (value: Record<string, unknown>) => {
        patch = value;
        return api;
      };
      api.eq = (column: string, value: unknown) => {
        filters[column] = value;
        return api;
      };
      api.is = (column: string, value: unknown) => {
        if (value === null) nullFilters.add(column);
        return api;
      };
      api.or = (clause: string) => {
        orClauses.push(clause);
        filters.or = clause;
        return api;
      };
      api.lt = (column: string, value: unknown) => {
        comparisons.push({ op: 'lt', column, value });
        return api;
      };
      api.lte = (column: string, value: unknown) => {
        comparisons.push({ op: 'lte', column, value });
        return api;
      };
      api.gte = (column: string, value: unknown) => {
        comparisons.push({ op: 'gte', column, value });
        return api;
      };
      api.order = () => api;
      api.limit = (value: number) => {
        rowLimit = value;
        return api;
      };
      api.maybeSingle = async () => {
        if (table === 'submission_webhook_deliveries' && patch) {
          const id = String(filters.submission_id);
          const row = claims.get(id);
          if (!row) return { data: null, error: null };
          if (filters.attempt_count !== undefined && row.attempt_count !== filters.attempt_count) {
            return { data: null, error: null };
          }
          if (nullFilters.has('delivered_at') && row.delivered_at) {
            return { data: null, error: null };
          }
          if (typeof filters.or === 'string' && row.retry_lock_until) {
            const before = String(filters.or).split('retry_lock_until.lt.')[1];
            if (before && Date.parse(row.retry_lock_until) >= Date.parse(before)) {
              return { data: null, error: null };
            }
          }
          Object.assign(row, patch);
          return { data: { submission_id: id }, error: null };
        }
        return { data: null, error: null };
      };
      api.single = async () => {
        if (table === 'submissions') {
          if (!submission || submission.id !== filters.id) {
            return { data: null, error: { message: 'not found' } };
          }
          return { data: submission, error: null };
        }
        return { data: null, error: { message: 'unexpected single' } };
      };
      api.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => {
        const run = async () => {
          if (table === 'submission_files') {
            if (options.filesError) return { data: null, error: { message: 'file read failed' } };
            return { data: files, error: null };
          }
          if (table === 'submission_webhook_deliveries' && inserted) {
            if (options.missingTable) {
              return {
                data: null,
                error: { code: 'PGRST205', message: "Could not find the table 'public.submission_webhook_deliveries' in the schema cache" },
              };
            }
            const id = String(inserted.submission_id);
            if (claims.has(id)) {
              return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint' } };
            }
            claims.set(id, {
              submission_id: id,
              brand_id: String(inserted.brand_id),
              event_id: String(inserted.event_id),
              claimed_at: String(inserted.claimed_at || '2026-12-29T15:00:00.000Z'),
              delivered_at: null,
              attempt_count: typeof inserted.attempt_count === 'number' ? inserted.attempt_count : 1,
              last_attempt_at: typeof inserted.last_attempt_at === 'string' ? inserted.last_attempt_at : null,
              retry_lock_until: typeof inserted.retry_lock_until === 'string' ? inserted.retry_lock_until : null,
            });
            if (options.claimDelayMs) {
              await new Promise((wait) => setTimeout(wait, options.claimDelayMs));
            }
            return { data: inserted, error: null };
          }
          if (table === 'submission_webhook_deliveries' && patch) {
            const id = String(filters.submission_id);
            const row = claims.get(id);
            if (row) Object.assign(row, patch);
            return { data: null, error: null };
          }
          if (table === 'submission_webhook_deliveries' && selecting) {
            const rows = Array.from(claims.values())
              .filter((row) => (nullFilters.has('delivered_at') ? !row.delivered_at : true))
              .filter((row) =>
                comparisons.every((comparison) => {
                  const current = row[comparison.column as keyof DeliveryRow];
                  if (current == null) return false;
                  if (comparison.op === 'lt') return current < (comparison.value as string | number);
                  if (comparison.op === 'lte') return current <= (comparison.value as string | number);
                  return current >= (comparison.value as string | number);
                })
              )
              .filter((row) => orClauses.every((clause) => rowMatchesOr(row, clause)))
              .sort((a, b) => a.claimed_at.localeCompare(b.claimed_at));
            return { data: rowLimit == null ? rows : rows.slice(0, rowLimit), error: null };
          }
          return { data: null, error: null };
        };
        return run().then(resolve, reject);
      };
      return api;
    },
  };

  return { supabase, claims, submission };
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  return Buffer.concat(chunks).toString('utf8');
}

async function withReceiver(
  handler: (req: IncomingMessage, res: ServerResponse, body: string) => void | Promise<void>
) {
  const received: Array<{ headers: IncomingMessage['headers']; body: string }> = [];
  const server = createServer(async (req, res) => {
    const body = await readBody(req);
    received.push({ headers: req.headers, body });
    await handler(req, res, body);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}/hook`,
    received,
    close: () => new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

const servers: Array<{ close: () => Promise<void> }> = [];

afterEach(async () => {
  while (servers.length) {
    const server = servers.pop();
    if (server) await server.close();
  }
});

describe('submission webhook config', () => {
  it('enables Galway only when URL and secret are both set', () => {
    expect(configuredSubmissionWebhook(GALWAY_BRAND_ID, {})).toBeNull();
    expect(
      configuredSubmissionWebhook(GALWAY_BRAND_ID, {
        [`SUBMISSION_WEBHOOK_URL_${submissionWebhookEnvSuffix(GALWAY_BRAND_ID)}`]: 'https://example.test/hook',
      })
    ).toBeNull();
    expect(
      configuredSubmissionWebhook(OTHER_BRAND_ID, {
        [`SUBMISSION_WEBHOOK_URL_${submissionWebhookEnvSuffix(OTHER_BRAND_ID)}`]: 'https://example.test/hook',
        [`SUBMISSION_WEBHOOK_SECRET_${submissionWebhookEnvSuffix(OTHER_BRAND_ID)}`]: TEST_SECRET,
      })
    ).toBeNull();
  });

  it('lets another brand on after it is added to the allowlist', () => {
    const suffix = submissionWebhookEnvSuffix(OTHER_BRAND_ID);
    expect(
      configuredSubmissionWebhook(OTHER_BRAND_ID, {
        SUBMISSION_WEBHOOK_BRAND_IDS: `${GALWAY_BRAND_ID},${OTHER_BRAND_ID}`,
        [`SUBMISSION_WEBHOOK_URL_${suffix}`]: 'https://example.test/hook',
        [`SUBMISSION_WEBHOOK_SECRET_${suffix}`]: TEST_SECRET,
      })
    ).toEqual({ url: 'https://example.test/hook', secret: TEST_SECRET });
  });
});

describe('submission webhook payload and signature', () => {
  it('signs the exact raw body with GitHub-style HMAC-SHA256', () => {
    const raw = '{"event":"creative_submission.synced"}';
    const expected = `sha256=${createHmac('sha256', TEST_SECRET).update(raw, 'utf8').digest('hex')}`;
    expect(signSubmissionWebhookBody(TEST_SECRET, raw)).toBe(expected);
  });

  it('builds the spec payload from real stored fields', () => {
    const payload = buildSubmissionWebhookPayload({
      brand: { id: GALWAY_BRAND_ID, slug: 'galway-bay-apparel', name: 'Galway Bay Apparel' },
      submission: sampleSubmission(),
      files: [sampleFile()],
      sentAt: new Date('2026-12-29T15:00:00Z'),
    });
    expect(payload.event).toBe('creative_submission.synced');
    expect(payload.event_id).toBe(SUBMISSION_ID);
    expect(payload.brand.slug).toBe('galway-bay-apparel');
    expect(payload.submission.batch_name).toBe('GAL_261223_0002');
    expect(payload.files[0].file_url).toBe(
      `${GALWAY_BRAND_ID}/GAL_261223_0002/2f332d9b-5978-4d44-a360-d9fb91d359b4.png`
    );
    expect(payload.files[0].dropbox_path).toContain('GAL_261223_0002');
  });

  it('treats only ad-code partnerships as code-only', () => {
    expect(isCodeOnlyPartnership({ partnership_delivery: 'ad_code' })).toBe(true);
    expect(isCodeOnlyPartnership({ ad_code: 'ABC123' })).toBe(true);
    expect(isCodeOnlyPartnership({ partnership_delivery: 'files', ad_code: null })).toBe(false);
    expect(isCodeOnlyPartnership({ ad_code: '  ' })).toBe(false);
  });
});

describe('maybeDeliverSubmissionSyncedWebhook', () => {
  it('POSTs once to a local receiver with the signed payload', async () => {
    const receiver = await withReceiver((_req, res) => {
      res.writeHead(200);
      res.end('ok');
    });
    servers.push(receiver);
    const { supabase, claims } = fakeSupabase();

    await maybeDeliverSubmissionSyncedWebhook(supabase, SUBMISSION_ID, {
      env: galwayEnv(receiver.url),
      now: () => new Date('2026-12-29T15:00:00Z'),
    });

    expect(receiver.received).toHaveLength(1);
    const [{ headers, body }] = receiver.received;
    expect(headers['content-type']).toBe('application/json');
    expect(headers['x-hub-signature-256']).toBe(signSubmissionWebhookBody(TEST_SECRET, body));
    const payload = JSON.parse(body);
    expect(payload.event_id).toBe(SUBMISSION_ID);
    expect(payload.submission.drive_sync_status).toBe('synced');
    expect(payload.files).toHaveLength(1);
    expect(claims.get(SUBMISSION_ID)?.delivered_at).toBe('2026-12-29T15:00:00.000Z');
  });

  it('does not deliver a second event for the same submission', async () => {
    const receiver = await withReceiver((_req, res) => {
      res.writeHead(204);
      res.end();
    });
    servers.push(receiver);
    const { supabase } = fakeSupabase();
    const deps = { env: galwayEnv(receiver.url) };

    await maybeDeliverSubmissionSyncedWebhook(supabase, SUBMISSION_ID, deps);
    await maybeDeliverSubmissionSyncedWebhook(supabase, SUBMISSION_ID, deps);

    expect(receiver.received).toHaveLength(1);
  });

  it('lets only one of two concurrent calls deliver', async () => {
    const receiver = await withReceiver((_req, res) => {
      res.writeHead(200);
      res.end('ok');
    });
    servers.push(receiver);
    const { supabase } = fakeSupabase({ claimDelayMs: 20 });
    const deps = { env: galwayEnv(receiver.url) };

    await Promise.all([
      maybeDeliverSubmissionSyncedWebhook(supabase, SUBMISSION_ID, deps),
      maybeDeliverSubmissionSyncedWebhook(supabase, SUBMISSION_ID, deps),
    ]);

    expect(receiver.received).toHaveLength(1);
  });

  it('does nothing for an unconfigured brand', async () => {
    const receiver = await withReceiver((_req, res) => {
      res.writeHead(200);
      res.end('ok');
    });
    servers.push(receiver);
    const { supabase, claims } = fakeSupabase({
      submission: sampleSubmission({
        brand_id: OTHER_BRAND_ID,
        brands: { id: OTHER_BRAND_ID, slug: 'other-brand', name: 'Other Brand' },
      }),
    });

    await maybeDeliverSubmissionSyncedWebhook(supabase, SUBMISSION_ID, {
      env: galwayEnv(receiver.url),
    });

    expect(receiver.received).toHaveLength(0);
    expect(claims.size).toBe(0);
  });

  it('skips silently when Galway has no URL or secret', async () => {
    const { supabase, claims } = fakeSupabase();
    await maybeDeliverSubmissionSyncedWebhook(supabase, SUBMISSION_ID, { env: {} });
    expect(claims.size).toBe(0);
  });

  it('does not fire when Dropbox sync is still unfinished', async () => {
    const receiver = await withReceiver((_req, res) => {
      res.writeHead(200);
      res.end('ok');
    });
    servers.push(receiver);
    const { supabase } = fakeSupabase({
      submission: sampleSubmission({ drive_sync_status: 'syncing' }),
    });

    await maybeDeliverSubmissionSyncedWebhook(supabase, SUBMISSION_ID, {
      env: galwayEnv(receiver.url),
    });
    expect(receiver.received).toHaveLength(0);
  });

  it('still delivers a skipped code-only partnership', async () => {
    const receiver = await withReceiver((_req, res) => {
      res.writeHead(200);
      res.end('ok');
    });
    servers.push(receiver);
    const { supabase } = fakeSupabase({
      submission: sampleSubmission({
        drive_sync_status: 'skipped',
        is_whitelist: true,
        partnership_delivery: 'ad_code',
        file_count: 0,
        ad_code: 'ABC123',
      }),
      files: [],
    });

    await maybeDeliverSubmissionSyncedWebhook(supabase, SUBMISSION_ID, {
      env: galwayEnv(receiver.url),
    });
    expect(receiver.received).toHaveLength(1);
    expect(JSON.parse(receiver.received[0].body).submission.drive_sync_status).toBe('skipped');
  });

  it('does not claim a skipped file batch that has no files yet', async () => {
    const receiver = await withReceiver((_req, res) => {
      res.writeHead(200);
      res.end('ok');
    });
    servers.push(receiver);
    const harness = fakeSupabase({
      submission: sampleSubmission({
        drive_sync_status: 'skipped',
        file_count: 1,
        partnership_delivery: null,
        ad_code: null,
      }),
      files: [],
    });

    await maybeDeliverSubmissionSyncedWebhook(harness.supabase, SUBMISSION_ID, {
      env: galwayEnv(receiver.url),
    });
    expect(receiver.received).toHaveLength(0);
    expect(harness.claims.size).toBe(0);

    harness.submission!.drive_sync_status = 'synced';
    await maybeDeliverSubmissionSyncedWebhook(harness.supabase, SUBMISSION_ID, {
      env: galwayEnv(receiver.url),
    });
    expect(receiver.received).toHaveLength(1);
  });

  it('swallows a failing receiver and keeps the claim', async () => {
    const receiver = await withReceiver((_req, res) => {
      res.writeHead(500);
      res.end('nope');
    });
    servers.push(receiver);
    const { supabase, claims } = fakeSupabase();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await expect(
      maybeDeliverSubmissionSyncedWebhook(supabase, SUBMISSION_ID, {
        env: galwayEnv(receiver.url),
      })
    ).resolves.toBeUndefined();

    expect(claims.get(SUBMISSION_ID)?.last_error).toBe('HTTP 500');
    expect(claims.get(SUBMISSION_ID)?.delivered_at).toBeFalsy();
    expect(warn.mock.calls.flat().join(' ')).not.toContain(TEST_SECRET);
    warn.mockRestore();
  });

  it('times out a slow receiver without throwing', async () => {
    const receiver = await withReceiver(async (_req, res) => {
      await new Promise((wait) => setTimeout(wait, 200));
      res.writeHead(200);
      res.end('late');
    });
    servers.push(receiver);
    const { supabase, claims } = fakeSupabase();

    await expect(
      maybeDeliverSubmissionSyncedWebhook(supabase, SUBMISSION_ID, {
        env: galwayEnv(receiver.url),
        timeoutMs: 30,
      })
    ).resolves.toBeUndefined();

    expect(claims.get(SUBMISSION_ID)?.last_error).toBe('timeout');
  });

  it('skips quietly when the delivery table is not applied yet', async () => {
    const fetchImpl = vi.fn();
    const { supabase } = fakeSupabase({ missingTable: true });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await maybeDeliverSubmissionSyncedWebhook(supabase, SUBMISSION_ID, {
      env: galwayEnv('http://127.0.0.1:9/hook'),
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(fetchImpl).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe('retryUndeliveredSubmissionWebhooks', () => {
  it('retries a timeout with the same event_id', async () => {
    const receiver = await withReceiver((_req, res) => {
      res.writeHead(200);
      res.end('ok');
    });
    servers.push(receiver);
    const { supabase, claims } = fakeSupabase({
      existingClaims: [
        {
          submission_id: SUBMISSION_ID,
          brand_id: GALWAY_BRAND_ID,
          event_id: SUBMISSION_ID,
          claimed_at: '2026-12-29T15:00:00.000Z',
          delivered_at: null,
          last_status: null,
          last_error: 'timeout',
          attempt_count: 1,
          last_attempt_at: '2026-12-29T15:00:00.000Z',
        },
      ],
    });

    await retryUndeliveredSubmissionWebhooks(supabase, {
      env: galwayEnv(receiver.url),
      now: () => new Date('2026-12-29T15:05:00Z'),
    });

    expect(receiver.received).toHaveLength(1);
    expect(JSON.parse(receiver.received[0].body).event_id).toBe(SUBMISSION_ID);
    expect(claims.get(SUBMISSION_ID)?.delivered_at).toBe('2026-12-29T15:05:00.000Z');
    expect(claims.get(SUBMISSION_ID)?.attempt_count).toBe(2);
  });

  it('retries a failed file read and a 429, and leaves a 400 alone', async () => {
    expect(isRetryableWebhookFailure({ last_error: 'file read failed' })).toBe(true);
    expect(isRetryableWebhookFailure({ last_status: 429, last_error: 'HTTP 429' })).toBe(true);
    expect(isRetryableWebhookFailure({ last_status: 503, last_error: 'HTTP 503' })).toBe(true);
    expect(isRetryableWebhookFailure({ last_status: 400, last_error: 'HTTP 400' })).toBe(false);
    expect(isRetryableWebhookFailure({ last_status: 404, last_error: 'HTTP 404' })).toBe(false);
    expect(isRetryableWebhookFailure({ last_status: null, last_error: null })).toBe(false);
  });

  it('does not retry a 400 response', async () => {
    const receiver = await withReceiver((_req, res) => {
      res.writeHead(200);
      res.end('ok');
    });
    servers.push(receiver);
    const { supabase } = fakeSupabase({
      existingClaims: [
        {
          submission_id: SUBMISSION_ID,
          brand_id: GALWAY_BRAND_ID,
          event_id: SUBMISSION_ID,
          claimed_at: '2026-12-29T15:00:00.000Z',
          delivered_at: null,
          last_status: 400,
          last_error: 'HTTP 400',
          attempt_count: 1,
          last_attempt_at: '2026-12-29T15:00:00.000Z',
        },
      ],
    });

    await retryUndeliveredSubmissionWebhooks(supabase, {
      env: galwayEnv(receiver.url),
      now: () => new Date('2026-12-29T15:05:00Z'),
    });
    expect(receiver.received).toHaveLength(0);
  });

  it('stops after the attempt cap', async () => {
    const receiver = await withReceiver((_req, res) => {
      res.writeHead(200);
      res.end('ok');
    });
    servers.push(receiver);
    const { supabase } = fakeSupabase({
      existingClaims: [
        {
          submission_id: SUBMISSION_ID,
          brand_id: GALWAY_BRAND_ID,
          event_id: SUBMISSION_ID,
          claimed_at: '2026-12-29T15:00:00.000Z',
          delivered_at: null,
          last_error: 'timeout',
          attempt_count: SUBMISSION_WEBHOOK_MAX_ATTEMPTS,
          last_attempt_at: '2026-12-29T15:00:00.000Z',
        },
      ],
    });

    await retryUndeliveredSubmissionWebhooks(supabase, {
      env: galwayEnv(receiver.url),
      now: () => new Date('2026-12-29T15:05:00Z'),
    });
    expect(receiver.received).toHaveLength(0);
  });

  it('lets only one of two concurrent cron retries send', async () => {
    const receiver = await withReceiver((_req, res) => {
      res.writeHead(200);
      res.end('ok');
    });
    servers.push(receiver);
    const { supabase } = fakeSupabase({
      existingClaims: [
        {
          submission_id: SUBMISSION_ID,
          brand_id: GALWAY_BRAND_ID,
          event_id: SUBMISSION_ID,
          claimed_at: '2026-12-29T15:00:00.000Z',
          delivered_at: null,
          last_error: 'timeout',
          attempt_count: 1,
          last_attempt_at: '2026-12-29T15:00:00.000Z',
        },
      ],
    });
    const deps = {
      env: galwayEnv(receiver.url),
      now: () => new Date('2026-12-29T15:05:00Z'),
    };

    await Promise.all([
      retryUndeliveredSubmissionWebhooks(supabase, deps),
      retryUndeliveredSubmissionWebhooks(supabase, deps),
    ]);

    expect(receiver.received).toHaveLength(1);
  });

  it('does not send again while another retry still holds the lock', async () => {
    const receiver = await withReceiver((_req, res) => {
      res.writeHead(200);
      res.end('ok');
    });
    servers.push(receiver);
    const { supabase } = fakeSupabase({
      existingClaims: [
        {
          submission_id: SUBMISSION_ID,
          brand_id: GALWAY_BRAND_ID,
          event_id: SUBMISSION_ID,
          claimed_at: '2026-12-29T15:00:00.000Z',
          delivered_at: null,
          last_error: 'timeout',
          attempt_count: 2,
          last_attempt_at: '2026-12-29T15:00:00.000Z',
          retry_lock_until: '2026-12-29T15:05:10.000Z',
        },
      ],
    });

    await retryUndeliveredSubmissionWebhooks(supabase, {
      env: galwayEnv(receiver.url),
      now: () => new Date('2026-12-29T15:05:00Z'),
    });
    expect(receiver.received).toHaveLength(0);
  });

  it('does not retry an in-flight first delivery', async () => {
    const receiver = await withReceiver(async (_req, res) => {
      await new Promise((wait) => setTimeout(wait, 80));
      res.writeHead(200);
      res.end('ok');
    });
    servers.push(receiver);
    const { supabase, claims } = fakeSupabase();
    const deps = {
      env: galwayEnv(receiver.url),
      now: () => new Date('2026-12-29T15:00:00Z'),
    };

    const first = maybeDeliverSubmissionSyncedWebhook(supabase, SUBMISSION_ID, deps);
    await new Promise((wait) => setTimeout(wait, 20));
    expect(claims.get(SUBMISSION_ID)?.retry_lock_until).toBeTruthy();
    await retryUndeliveredSubmissionWebhooks(supabase, deps);
    await first;

    expect(receiver.received).toHaveLength(1);
  });

  it('does not retry a just-failed delivery in the same cron window', async () => {
    const receiver = await withReceiver((_req, res) => {
      res.writeHead(500);
      res.end('nope');
    });
    servers.push(receiver);
    const { supabase } = fakeSupabase();
    const deps = {
      env: galwayEnv(receiver.url),
      now: () => new Date('2026-12-29T15:00:00Z'),
    };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await maybeDeliverSubmissionSyncedWebhook(supabase, SUBMISSION_ID, deps);
    await retryUndeliveredSubmissionWebhooks(supabase, deps);

    expect(receiver.received).toHaveLength(1);
    warn.mockRestore();
  });

  it('still retries a newer failure after 20 exhausted or permanent rows', async () => {
    const receiver = await withReceiver((_req, res) => {
      res.writeHead(200);
      res.end('ok');
    });
    servers.push(receiver);
    const deadRows: DeliveryRow[] = Array.from({ length: SUBMISSION_WEBHOOK_RETRY_LIMIT }, (_, index) => ({
      submission_id: `dead-${index}`,
      brand_id: GALWAY_BRAND_ID,
      event_id: `dead-${index}`,
      claimed_at: `2026-12-28T15:${String(index).padStart(2, '0')}:00.000Z`,
      delivered_at: null,
      last_status: index % 2 === 0 ? 400 : null,
      last_error: index % 2 === 0 ? 'HTTP 400' : 'timeout',
      attempt_count: index % 2 === 0 ? 1 : SUBMISSION_WEBHOOK_MAX_ATTEMPTS,
      last_attempt_at: '2026-12-28T15:00:00.000Z',
    }));
    const { supabase } = fakeSupabase({
      existingClaims: [
        ...deadRows,
        {
          submission_id: SUBMISSION_ID,
          brand_id: GALWAY_BRAND_ID,
          event_id: SUBMISSION_ID,
          claimed_at: '2026-12-29T14:50:00.000Z',
          delivered_at: null,
          last_error: 'timeout',
          attempt_count: 1,
          last_attempt_at: '2026-12-29T14:50:00.000Z',
        },
      ],
    });

    await retryUndeliveredSubmissionWebhooks(supabase, {
      env: galwayEnv(receiver.url),
      now: () => new Date('2026-12-29T15:05:00Z'),
    });

    expect(receiver.received).toHaveLength(1);
    expect(JSON.parse(receiver.received[0].body).event_id).toBe(SUBMISSION_ID);
  });
});
