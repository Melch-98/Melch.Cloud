import { describe, expect, it, vi } from 'vitest';
import { approvalReadCopy, emptyResolution, type ApprovalDiagnostics } from '@/lib/partnership-approval';
import { syncPartnershipApprovals, readGrantedMetaScopes, resolveBrandInstagramUser } from '@/lib/partnership-approval-sync';

const TOKEN = 'meta-token-should-not-leak';
const createdUnix = Date.parse('2026-12-01T00:00:00Z') / 1000;

describe('partnership approval sync', () => {
  it('sets the stop date from the first APPROVED day and leaves an ad code alone', async () => {
    const updates: Array<{ id: string; patch: Record<string, unknown> }> = [];
    const syncRows: Array<Record<string, unknown>> = [];
    const deleted: string[] = [];
    const urls: string[] = [];
    const rows = [
      {
        id: 'files-1',
        brand_id: 'brand-1',
        is_whitelist: true,
        partnership_delivery: 'files',
        creator_social_handle: '@jane',
        usage_end_date: '2026-12-15',
        usage_perpetual: false,
        agreement_length_days: 14,
        permission_accepted_on: null,
        permission_status: null,
        permission_accepted_source: null,
        meta_permission_created_time: null,
      },
      {
        id: 'code-1',
        brand_id: 'brand-1',
        is_whitelist: true,
        partnership_delivery: 'ad_code',
        creator_social_handle: '@jane',
        usage_end_date: '2026-12-31',
        usage_perpetual: false,
        agreement_length_days: 14,
        permission_accepted_on: null,
        permission_status: null,
      },
      {
        id: 'old-1',
        brand_id: 'brand-1',
        is_whitelist: true,
        partnership_delivery: null,
        creator_social_handle: '@old',
        usage_end_date: null,
        usage_perpetual: false,
        agreement_length_days: null,
        permission_accepted_on: null,
      },
    ];

    const supabase = {
      from(table: string) {
        if (table === 'submissions') {
          return {
            select() {
              return { eq: async () => ({ data: rows, error: null }) };
            },
            update(patch: Record<string, unknown>) {
              return {
                eq: async (_column: string, id: string) => {
                  updates.push({ id, patch });
                  return { error: null };
                },
              };
            },
          };
        }
        if (table === 'brands') {
          return {
            select() {
              return {
                in: async () => ({
                  data: [{ id: 'brand-1', meta_ad_account_id: 'act_1', archived_at: null }],
                  error: null,
                }),
              };
            },
          };
        }
        if (table === 'usage_notices') {
          return {
            delete() {
              return {
                eq(_column: string, id: string) {
                  return {
                    neq: async () => {
                      deleted.push(id);
                      return { error: null };
                    },
                  };
                },
              };
            },
          };
        }
        return {
          upsert: async (row: Record<string, unknown>) => {
            syncRows.push(row);
            return { error: null };
          },
        };
      },
    };

    const graph = vi.fn(async (url: string) => {
      urls.push(url);
      if (url.includes('/promote_pages')) {
        return { data: [{ id: 'page-1', instagram_business_account: { id: 'ig-1' } }] };
      }
      if (url.includes('/branded_content_ad_permissions')) {
        return {
          data: [{
            creator_username: 'jane',
            permission_status: 'APPROVED',
            permission_created_time: createdUnix,
          }],
        };
      }
      throw new Error(`unexpected ${url}`);
    });

    const fetchImpl = vi.fn(async (url: string) => {
      urls.push(String(url));
      if (String(url).includes('/me/permissions')) {
        return new Response(JSON.stringify({
          data: [
            { permission: 'instagram_branded_content_ads_brand', status: 'granted' },
            { permission: 'instagram_basic', status: 'granted' },
            { permission: 'business_management', status: 'granted' },
          ],
        }), { status: 200 });
      }
      return new Response(JSON.stringify({ data: {} }), { status: 400 });
    });

    const result = await syncPartnershipApprovals(supabase, new Date('2026-12-10T15:00:00Z'), {
      graph,
      fetch: fetchImpl as unknown as typeof fetch,
      token: TOKEN,
    });

    expect(result.accepted).toBe(1);
    expect(result.unreadable).toBe(0);
    expect(result.scopes.missing).toEqual([]);
    expect(updates).toEqual([
      {
        id: 'files-1',
        patch: {
          permission_status: 'APPROVED',
          permission_accepted_on: '2026-12-10',
          permission_accepted_source: 'meta',
          meta_permission_created_time: '2026-12-01T00:00:00.000Z',
          usage_end_date: '2026-12-24',
        },
      },
    ]);
    expect(deleted).toEqual(['files-1']);
    expect(updates.map((item) => item.id)).not.toContain('code-1');
    expect(updates.map((item) => item.id)).not.toContain('old-1');
    expect(syncRows[0]).toMatchObject({ brand_id: 'brand-1', ig_user_id: 'ig-1', last_error: null });
    expect(urls.join('\n')).not.toContain(TOKEN);
    expect(JSON.stringify(result)).not.toContain(TOKEN);
  });

  it('records a per-brand can\'t-read state and does not throw when Meta refuses', async () => {
    const syncRows: Array<Record<string, unknown>> = [];
    const supabase = {
      from(table: string) {
        if (table === 'submissions') {
          return {
            select() {
              return {
                eq: async () => ({
                  data: [{
                    id: 'files-1',
                    brand_id: 'brand-1',
                    is_whitelist: true,
                    partnership_delivery: 'files',
                    creator_social_handle: '@jane',
                    usage_end_date: null,
                    usage_perpetual: false,
                    agreement_length_days: 14,
                    permission_accepted_on: null,
                    permission_status: null,
                  }],
                  error: null,
                }),
              };
            },
          };
        }
        if (table === 'brands') {
          return {
            select() {
              return { in: async () => ({ data: [{ id: 'brand-1', meta_ad_account_id: 'act_1', archived_at: null }], error: null }) };
            },
          };
        }
        return {
          upsert: async (row: Record<string, unknown>) => {
            syncRows.push(row);
            return { error: null };
          },
        };
      },
    };

    const result = await syncPartnershipApprovals(supabase, new Date('2026-12-10T15:00:00Z'), {
      token: TOKEN,
      fetch: async () => new Response(JSON.stringify({ data: [] }), { status: 400 }),
      graph: async (url: string) => {
        if (url.includes(TOKEN)) throw new Error(`leaked ${TOKEN}`);
        throw new Error(`(#200) Permissions error ${TOKEN}`);
      },
    });

    expect(result.unreadable).toBe(1);
    expect(result.accepted).toBe(0);
    expect(String(syncRows[0]?.last_error)).toContain("Can't read Meta approvals");
    expect(JSON.stringify(syncRows)).not.toContain(TOKEN);
    expect(JSON.stringify(result)).not.toContain(TOKEN);
  });

  it('stores page ids when the Facebook page has no Instagram, and uses a connected account when that is the only one', async () => {
    const blank = (): ApprovalDiagnostics => ({
      scope_source: 'me/permissions',
      scopes_granted: ['instagram_basic', 'instagram_branded_content_ads_brand', 'business_management'],
      scopes_missing: [],
      resolution: emptyResolution(),
      meta_error_code: null,
      meta_error_message: null,
    });

    const none = blank();
    const unresolved = await resolveBrandInstagramUser(async (url: string) => {
      if (url.includes('/promote_pages')) return { data: [{ id: '111' }] };
      if (url.includes('/instagram_accounts')) return { data: [] };
      if (url.includes('fields=business')) return { business: { id: 'biz-1' } };
      if (url.includes('/me/accounts')) return { data: [{ id: '111', business: { id: 'biz-1' } }] };
      throw new Error(`unexpected ${url}`);
    }, TOKEN, 'act_1', none);
    expect(unresolved.id).toBeNull();
    expect(none.resolution.steps.find((step) => step.step === 'promote_pages')).toMatchObject({
      count: 1,
      page_ids: ['111'],
      instagram_business_account: 0,
      connected_instagram_account: 0,
    });
    expect(approvalReadCopy(none).adminDetail).toBe('page 111 has no linked Instagram');
    expect(JSON.stringify(none)).not.toContain(TOKEN);

    const connected = blank();
    const resolved = await resolveBrandInstagramUser(async (url: string) => {
      if (url.includes('/promote_pages')) {
        return { data: [{ id: '111', connected_instagram_account: { id: 'ig-9' } }] };
      }
      throw new Error(`unexpected ${url}`);
    }, TOKEN, 'act_1', connected);
    expect(resolved.id).toBe('ig-9');
    expect(connected.resolution.chosen_step).toBe('promote_pages connected_instagram_account');

    const fromMe = blank();
    const viaAccounts = await resolveBrandInstagramUser(async (url: string) => {
      if (url.includes('/promote_pages')) throw new Error('(#100) nonexisting field (promote_pages)');
      if (url.includes('/instagram_accounts')) return { data: [] };
      if (url.includes('fields=business')) return { business: { id: 'biz-1' } };
      if (url.includes('/me/accounts')) {
        return { data: [{ id: '222', business: { id: 'biz-1' }, instagram_business_account: { id: 'ig-3' } }] };
      }
      throw new Error(`unexpected ${url}`);
    }, TOKEN, 'act_1', fromMe);
    expect(viaAccounts.id).toBe('ig-3');
    expect(fromMe.resolution.chosen_step).toBe('me_accounts instagram_business_account');
    expect(fromMe.resolution.steps.find((step) => step.step === 'promote_pages')?.error_code).toBe(100);
  });

  it('keeps the token out of a scope check', async () => {
    const seen: string[] = [];
    const scopes = await readGrantedMetaScopes(TOKEN, async (url: string) => {
      seen.push(String(url));
      expect(String(url)).not.toContain(TOKEN);
      return new Response(JSON.stringify({
        data: [
          { permission: 'instagram_basic', status: 'granted' },
          { permission: 'instagram_branded_content_ads_brand', status: 'granted' },
          { permission: 'business_management', status: 'granted' },
        ],
      }), { status: 200 });
    });
    expect(scopes.missing).toEqual([]);
    expect(scopes.source).toBe('me/permissions');
    expect(seen).toEqual(['https://graph.facebook.com/v21.0/me/permissions']);
    expect(JSON.stringify(scopes)).not.toContain(TOKEN);
  });
});
