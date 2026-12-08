import { describe, expect, it, vi } from 'vitest';
import { renderCreativeUpload } from '@/lib/email/templates/creative-upload';
import {
  mapPartnershipSubmission,
  partnershipSubmitError,
  submitPartnership,
  type PartnershipDraft,
  type PartnershipSubmitClient,
} from '@/lib/partnership-submit';

const today = '2026-12-04';

function draft(overrides: Partial<PartnershipDraft> = {}): PartnershipDraft {
  return {
    brandId: 'brand-1',
    creatorName: 'Jane',
    creatorHandle: '@jane',
    productLabel: 'Serum',
    usageStartDate: '2026-12-01',
    usageEndDate: '2026-12-31',
    agreementLengthDays: '',
    perpetual: false,
    rightsTerms: '',
    platform: '',
    adCode: '',
    fileNames: ['clip.mp4'],
    today,
    ...overrides,
  };
}

function file(name: string, type = 'video/mp4'): File {
  return new File(['x'], name, { type }) as File & { size: number };
}

describe('partnership submit validation', () => {
  it('accepts files or an ad code and rejects both and neither', () => {
    expect(partnershipSubmitError(draft())).toBeNull();
    expect(partnershipSubmitError(draft({ fileNames: [], adCode: '  CODE-1  ' }))).toBeNull();
    expect(partnershipSubmitError(draft({ adCode: 'CODE-1' }))).toBe('Send files or an ad code, not both');
    expect(partnershipSubmitError(draft({ fileNames: [], adCode: '   ' }))).toBe('Add files or an ad code');
  });

  it('requires a creator and an end date unless the usage is perpetual', () => {
    expect(partnershipSubmitError(draft({ creatorName: '  ' }))).toBe('Add a creator name');
    expect(partnershipSubmitError(draft({ usageEndDate: '' }))).toBe(
      'Add a usage end date, an agreement length, or mark it perpetual',
    );
    expect(partnershipSubmitError(draft({ usageEndDate: '', agreementLengthDays: '14' }))).toBeNull();
    expect(partnershipSubmitError(draft({ usageEndDate: '', agreementLengthDays: '0' }))).toBe(
      'Agreement length must be between 1 and 3650 days',
    );
    expect(partnershipSubmitError(draft({
      fileNames: [],
      adCode: 'CODE-1',
      usageEndDate: '',
      agreementLengthDays: '14',
    }))).toBe('Add a usage end date or mark it perpetual');
    expect(partnershipSubmitError(draft({ usageEndDate: '2020-01-01' }))).toBe('Usage end date must be today or later');
    expect(partnershipSubmitError(draft({ perpetual: true, usageEndDate: '' }))).toBeNull();
    expect(partnershipSubmitError(draft({ usageStartDate: '2027-01-01' }))).toBe(
      'Usage start date must be on or before the end date',
    );
  });

  it('maps a code-only batch with no files and does not treat a null end date as perpetual', () => {
    const mapped = mapPartnershipSubmission({
      ...draft({ fileNames: [], adCode: ' CODE-9 ', platform: '', perpetual: false }),
      userId: 'user-1',
      batchName: 'MNT_261204_0001',
      files: [],
    });
    expect(mapped.files).toEqual([]);
    expect(mapped.submission).toMatchObject({
      is_whitelist: true,
      is_carousel: false,
      is_flexible: false,
      partnership_delivery: 'ad_code',
      ad_code: 'CODE-9',
      file_count: 0,
      drive_sync_status: 'skipped',
      creative_type: 'other',
      creator_name: 'Jane',
      creator_social_handle: 'jane',
      product_name: 'Serum',
      usage_start_date: '2026-12-01',
      usage_end_date: '2026-12-31',
      agreement_length_days: null,
      usage_perpetual: false,
      platform: 'meta',
      copy_body: '',
    });
  });

  it('stores a normalized handle and pulls the username out of an Instagram URL', () => {
    const mapped = mapPartnershipSubmission({
      ...draft({ creatorHandle: '  @Jane  ' }),
      userId: 'user-1',
      batchName: 'MNT_261204_0003',
      files: [file('clip.mp4')],
    });
    expect(mapped.submission.creator_social_handle).toBe('jane');
    expect(mapped.submission.creator_name).toBe('Jane');

    const fromUrl = mapPartnershipSubmission({
      ...draft({ creatorHandle: 'https://www.instagram.com/amandapandapaige/?hl=en' }),
      userId: 'user-1',
      batchName: 'MNT_261204_0004',
      files: [file('clip.mp4')],
    });
    expect(fromUrl.submission.creator_social_handle).toBe('amandapandapaige');
  });

  it('stores perpetual without an end date and keeps file names', () => {
    const clip = file('clip.mp4');
    const mapped = mapPartnershipSubmission({
      ...draft({ perpetual: true, usageEndDate: '2020-01-01', adCode: '' }),
      userId: 'user-1',
      batchName: 'MNT_261204_0002',
      files: [clip, file('clip.mp4')],
    });
    expect(mapped.submission.partnership_delivery).toBe('files');
    expect(mapped.submission.ad_code).toBeNull();
    expect(mapped.submission.usage_end_date).toBeNull();
    expect(mapped.submission.usage_perpetual).toBe(true);
    expect(mapped.submission.file_count).toBe(2);
    expect(mapped.submission.drive_sync_status).toBe('pending');
    expect(mapped.files.map((item) => item.row.file_name)).toEqual(['clip.mp4', 'clip-2.mp4']);
    expect(mapped.files.every((item) => item.row.product_name === 'Serum')).toBe(true);
  });
});

describe('code-only submit', () => {
  it('does not upload to storage and still asks for the notice and the Notion task', async () => {
    const calls: string[] = [];
    const supabase = {
      auth: {
        getSession: async () => {
          calls.push('session');
          return { data: { session: { access_token: 'token-1' } } };
        },
        getUser: async () => ({ data: { user: { id: 'user-1' } } }),
      },
      storage: {
        from: () => ({
          upload: async () => {
            calls.push('storage');
            return { data: { path: 'nope' }, error: null };
          },
        }),
      },
      from: (table: string) => ({
        insert: (row: Record<string, unknown>) => {
          calls.push(`insert:${table}`);
          const result = {
            data: { id: 'sub-1', usage_end_date: row.usage_end_date as string | null },
            error: null,
          };
          return {
            select: () => ({ single: async () => result }),
            then: (resolve: (value: { error: null }) => void) => resolve({ error: null }),
          };
        },
      }),
    } as unknown as PartnershipSubmitClient;

    const fetchMock = vi.fn(async (url: string) => {
      calls.push(String(url));
      if (url === '/api/batch-name') {
        return new Response(JSON.stringify({ batch_name: 'MNT_261204_0003' }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    const result = await submitPartnership({
      supabase,
      fetch: fetchMock as unknown as typeof fetch,
    }, {
      ...draft({ fileNames: [], adCode: 'CODE-9' }),
      files: [],
    });

    expect(result).toMatchObject({
      ok: true,
      submissionId: 'sub-1',
      fileCount: 0,
      delivery: 'ad_code',
    });
    expect(calls).not.toContain('storage');
    expect(calls).toContain('insert:submissions');
    expect(calls).not.toContain('insert:submission_files');
    expect(fetchMock).toHaveBeenCalledWith('/api/submissions/sync-drive', expect.objectContaining({
      body: JSON.stringify({ submission_id: 'sub-1', notify: true }),
    }));
    expect(fetchMock).toHaveBeenCalledWith('/api/submissions/usage-task', expect.anything());
  });
});

describe('upload notice ad code', () => {
  it('prints the ad code in the upload email', () => {
    const rendered = renderCreativeUpload({
      brandName: 'Mintier',
      batchCount: 1,
      totalFiles: 0,
      batches: [{
        batchName: 'MNT_261204_0003',
        creativeType: 'other',
        creatorName: 'Jane',
        creatorSocialHandle: '@jane',
        landingPageUrl: null,
        fileCount: 0,
        fileNames: [],
        adCode: 'CODE-9',
      }],
    });
    expect(rendered.html).toContain('CODE-9');
    expect(rendered.html).toContain('Ad code');
  });
});
