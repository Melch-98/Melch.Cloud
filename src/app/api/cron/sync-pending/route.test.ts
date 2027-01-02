import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const {
  createServiceClient,
  syncSubmissionToDropbox,
  maybeDeliverSubmissionSyncedWebhook,
  retryUndeliveredSubmissionWebhooks,
} = vi.hoisted(() => ({
  createServiceClient: vi.fn(),
  syncSubmissionToDropbox: vi.fn(),
  maybeDeliverSubmissionSyncedWebhook: vi.fn(),
  retryUndeliveredSubmissionWebhooks: vi.fn(),
}));

vi.mock('@/lib/supabase-server', () => ({ createServiceClient }));
vi.mock('@/lib/dropbox-sync', () => ({ syncSubmissionToDropbox }));
vi.mock('@/lib/submission-webhook', () => ({
  maybeDeliverSubmissionSyncedWebhook,
  retryUndeliveredSubmissionWebhooks,
}));

import { GET } from '@/app/api/cron/sync-pending/route';

function cronRequest() {
  return new NextRequest('http://localhost/api/cron/sync-pending', {
    headers: { authorization: 'Bearer cron-secret' },
  });
}

function fakeClient(submission: Record<string, unknown> | null) {
  return {
    from(table: string) {
      const api: Record<string, unknown> = {};
      api.select = () => api;
      api.or = () => api;
      api.order = () => api;
      api.limit = async () => ({
        data: table === 'submissions' && submission ? [{ id: submission.id, batch_name: submission.batch_name }] : [],
        error: null,
      });
      api.eq = () => api;
      api.single = async () => ({ data: submission, error: null });
      return api;
    },
  };
}

beforeEach(() => {
  process.env.CRON_SECRET = 'cron-secret';
  createServiceClient.mockReset();
  syncSubmissionToDropbox.mockReset();
  maybeDeliverSubmissionSyncedWebhook.mockReset();
  retryUndeliveredSubmissionWebhooks.mockReset();
  maybeDeliverSubmissionSyncedWebhook.mockResolvedValue(undefined);
  retryUndeliveredSubmissionWebhooks.mockResolvedValue(undefined);
});

describe('GET /api/cron/sync-pending webhook hook', () => {
  it('delivers after the retry path marks a submission synced', async () => {
    const submission = {
      id: 'sub-1',
      batch_name: 'GAL_261223_0002',
      brand_id: '3c5cf8e2-a34e-4415-ad1f-ed4ab0827c41',
      drive_sync_status: 'failed',
      is_whitelist: false,
      submission_files: [{ id: 'file-1' }],
    };
    createServiceClient.mockReturnValue(fakeClient(submission));
    syncSubmissionToDropbox.mockResolvedValue({
      status: 'synced',
      uploaded: 1,
      skipped: 0,
      total: 1,
    });

    const response = await GET(cronRequest());
    expect(response.status).toBe(200);
    expect(maybeDeliverSubmissionSyncedWebhook).toHaveBeenCalledTimes(1);
    expect(maybeDeliverSubmissionSyncedWebhook).toHaveBeenCalledWith(expect.anything(), 'sub-1');
    expect(retryUndeliveredSubmissionWebhooks).toHaveBeenCalledTimes(1);
  });

  it('does not deliver when the retry leaves the batch still transferring', async () => {
    const submission = {
      id: 'sub-1',
      batch_name: 'GAL_261223_0002',
      brand_id: '3c5cf8e2-a34e-4415-ad1f-ed4ab0827c41',
      drive_sync_status: 'syncing',
      is_whitelist: false,
      submission_files: [{ id: 'file-1' }],
    };
    createServiceClient.mockReturnValue(fakeClient(submission));
    syncSubmissionToDropbox.mockResolvedValue({
      status: 'syncing',
      uploaded: 0,
      skipped: 0,
      total: 1,
      still_transferring: 1,
    });

    await GET(cronRequest());
    expect(maybeDeliverSubmissionSyncedWebhook).not.toHaveBeenCalled();
    expect(retryUndeliveredSubmissionWebhooks).toHaveBeenCalledTimes(1);
  });

  it('does not deliver for a submission that was already synced', async () => {
    const submission = {
      id: 'sub-1',
      batch_name: 'GAL_261223_0002',
      brand_id: '3c5cf8e2-a34e-4415-ad1f-ed4ab0827c41',
      drive_sync_status: 'synced',
      is_whitelist: false,
      submission_files: [{ id: 'file-1' }],
    };
    createServiceClient.mockReturnValue(fakeClient(submission));

    await GET(cronRequest());
    expect(syncSubmissionToDropbox).not.toHaveBeenCalled();
    expect(maybeDeliverSubmissionSyncedWebhook).not.toHaveBeenCalled();
  });

  it('retries undelivered webhooks when no Dropbox batches are pending', async () => {
    createServiceClient.mockReturnValue(fakeClient(null));

    const response = await GET(cronRequest());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, processed: 0 });
    expect(retryUndeliveredSubmissionWebhooks).toHaveBeenCalledTimes(1);
  });

  it('still returns success when webhook retry throws', async () => {
    createServiceClient.mockReturnValue(fakeClient(null));
    retryUndeliveredSubmissionWebhooks.mockRejectedValue(new Error('retry exploded'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const response = await GET(cronRequest());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, processed: 0 });
    warn.mockRestore();
  });
});
