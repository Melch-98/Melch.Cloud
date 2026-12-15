import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

type Submission = {
  id: string;
  is_whitelist: boolean;
  partnership_delivery: 'files' | 'ad_code' | null;
  batch_status: string;
  launched_at: string | null;
  landing_page_url: string;
  copy_title: string;
  copy_body: string;
  ad_code: string | null;
  file_count: number;
};

const { authenticateRequest, state } = vi.hoisted(() => ({
  authenticateRequest: vi.fn(),
  state: {
    rows: [] as Submission[],
    updates: [] as { id: string; patch: Record<string, unknown> }[],
  },
}));

vi.mock('@/lib/auth', () => ({ authenticateRequest }));

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from: (table: string) => {
      const filters: Array<[string, unknown]> = [];
      let patch: Record<string, unknown> | null = null;
      const api: Record<string, unknown> = {};
      api.update = (value: Record<string, unknown>) => {
        patch = value;
        return api;
      };
      api.eq = (column: string, value: unknown) => {
        filters.push([column, value]);
        return api;
      };
      api.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => {
        if (table !== 'submissions' || !patch) {
          return Promise.resolve({ error: { message: 'unexpected write' } }).then(resolve, reject);
        }
        const id = filters.find((filter) => filter[0] === 'id')?.[1];
        const row = state.rows.find((item) => item.id === id);
        if (!row) return Promise.resolve({ error: { message: 'missing' } }).then(resolve, reject);
        state.updates.push({ id: String(id), patch: { ...patch } });
        Object.assign(row, patch);
        return Promise.resolve({ error: null }).then(resolve, reject);
      };
      return api;
    },
  }),
}));

import { POST } from '@/app/api/batch-status/route';

const FILES_ID = 'eb36edaa-609a-4b7a-beb5-82dc754a5728';

function partnership(
  delivery: Submission['partnership_delivery'],
  id: string,
  batchStatus = 'new',
): Submission {
  return {
    id,
    is_whitelist: true,
    partnership_delivery: delivery,
    batch_status: batchStatus,
    launched_at: null,
    landing_page_url: '',
    copy_title: '',
    copy_body: '',
    ad_code: delivery === 'ad_code' ? 'ADCODE' : null,
    file_count: delivery === 'files' ? 1 : 0,
  };
}

function request(body: unknown) {
  return new NextRequest('http://localhost/api/batch-status', {
    method: 'POST',
    headers: {
      authorization: 'Bearer test',
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

async function advance(id: string, status: string) {
  const response = await POST(request({ submissionId: id, status }));
  return { status: response.status, body: await response.json() };
}

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role';
  state.rows = [
    partnership('files', FILES_ID),
    partnership('ad_code', 'code-1'),
    partnership(null, 'legacy-1', 'ready'),
  ];
  state.updates = [];
  authenticateRequest.mockReset();
  authenticateRequest.mockResolvedValue({
    auth: {
      user_id: 'admin-1',
      email: 'admin@melch.cloud',
      role: 'admin',
      brand_id: null,
      permissions: {
        can_upload: true,
        can_view_pipeline: true,
        can_download: true,
        can_delete: true,
        is_active: true,
      },
    },
  });
});

describe('POST /api/batch-status partnership stages', () => {
  it('advances a file partnership through the queue without writing copy or landing fields', async () => {
    expect((await advance(FILES_ID, 'building')).body).toEqual({ success: true, status: 'building' });
    expect((await advance(FILES_ID, 'ready')).body).toEqual({ success: true, status: 'ready' });
    const launched = await advance(FILES_ID, 'launched');
    expect(launched.status).toBe(200);
    expect(launched.body).toEqual({ success: true, status: 'launched' });

    const row = state.rows.find((item) => item.id === FILES_ID);
    expect(row).toMatchObject({
      batch_status: 'launched',
      is_whitelist: true,
      partnership_delivery: 'files',
      landing_page_url: '',
      copy_title: '',
      copy_body: '',
      ad_code: null,
      file_count: 1,
    });
    expect(row?.launched_at).toEqual(expect.any(String));
    expect(state.updates.map((update) => update.patch)).toEqual([
      { batch_status: 'building' },
      { batch_status: 'ready' },
      { batch_status: 'launched', launched_at: row?.launched_at },
    ]);
  });

  it('advances an ad-code partnership and an older whitelist row the same way', async () => {
    expect((await advance('code-1', 'building')).body).toEqual({ success: true, status: 'building' });
    expect((await advance('legacy-1', 'launched')).body).toEqual({ success: true, status: 'launched' });

    expect(state.rows.find((row) => row.id === 'code-1')).toMatchObject({
      batch_status: 'building',
      partnership_delivery: 'ad_code',
      ad_code: 'ADCODE',
      file_count: 0,
      landing_page_url: '',
      launched_at: null,
    });
    expect(state.rows.find((row) => row.id === 'legacy-1')).toMatchObject({
      batch_status: 'launched',
      partnership_delivery: null,
      is_whitelist: true,
      copy_title: '',
    });
    expect(state.rows.find((row) => row.id === 'legacy-1')?.launched_at).toEqual(expect.any(String));
    for (const update of state.updates) {
      expect(Object.keys(update.patch).sort()).toEqual(
        update.patch.batch_status === 'launched'
          ? ['batch_status', 'launched_at']
          : ['batch_status'],
      );
    }
  });

  it('leaves a whitelist row unchanged when the caller is not an admin', async () => {
    authenticateRequest.mockResolvedValue({
      auth: {
        user_id: 'founder-1',
        email: 'founder@mintier.com',
        role: 'founder',
        brand_id: 'mintier',
        permissions: {
          can_upload: true,
          can_view_pipeline: true,
          can_download: false,
          can_delete: false,
          is_active: true,
        },
      },
    });

    const response = await advance(FILES_ID, 'building');
    expect(response.status).toBe(403);
    expect(state.rows.find((row) => row.id === FILES_ID)?.batch_status).toBe('new');
    expect(state.updates).toEqual([]);
  });
});
