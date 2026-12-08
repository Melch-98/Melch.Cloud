export type ReachAccess =
  | { ok: true }
  | { ok: false; status: 401 | 403 | 404 | 422; error: string; code?: string };

export function gateReachRequest(input: {
  hasUser: boolean;
  role: string | null;
  profileBrandId: string | null;
  brandId: string | null;
  brandFound: boolean;
  archived: boolean;
  metaAccountId: string | null;
}): ReachAccess {
  if (!input.hasUser) return { ok: false, status: 401, error: 'Unauthorized' };
  if (!input.role || !['admin', 'strategist', 'founder'].includes(input.role)) {
    return { ok: false, status: 403, error: 'Forbidden' };
  }
  if (!input.brandId) return { ok: false, status: 422, error: 'brandId required', code: 'brand_required' };
  if (input.role !== 'admin' && input.profileBrandId !== input.brandId) {
    return { ok: false, status: 403, error: 'Forbidden' };
  }
  if (!input.brandFound || input.archived) return { ok: false, status: 404, error: 'Brand not found' };
  const account = (input.metaAccountId || '').trim();
  if (!account) {
    return { ok: false, status: 422, error: 'No Meta ad account linked to this brand.', code: 'no_meta_account' };
  }
  return { ok: true };
}
