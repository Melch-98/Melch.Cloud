import { describe, expect, it } from 'vitest';
import { gateReachRequest } from '@/lib/meta-reach/access';

const ok = {
  hasUser: true,
  role: 'admin',
  profileBrandId: null,
  brandId: 'brand-1',
  brandFound: true,
  archived: false,
  metaAccountId: 'act_1',
};

describe('gateReachRequest', () => {
  it('lets an admin, a founder, and a strategist read their own Meta brand', () => {
    expect(gateReachRequest(ok).ok).toBe(true);
    expect(gateReachRequest({ ...ok, role: 'founder', profileBrandId: 'brand-1' }).ok).toBe(true);
    expect(gateReachRequest({ ...ok, role: 'strategist', profileBrandId: 'brand-1' }).ok).toBe(true);
  });

  it('blocks a signed-out user, another brand, an archived brand, and a brand with no Meta account', () => {
    const signedOut = gateReachRequest({ ...ok, hasUser: false });
    const otherBrand = gateReachRequest({ ...ok, role: 'founder', profileBrandId: 'other' });
    const outsider = gateReachRequest({ ...ok, role: 'user' });
    const archived = gateReachRequest({ ...ok, archived: true });
    const missing = gateReachRequest({ ...ok, metaAccountId: '  ' });
    if (signedOut.ok || otherBrand.ok || outsider.ok || archived.ok || missing.ok) {
      throw new Error('expected these requests to be refused');
    }
    expect(signedOut.status).toBe(401);
    expect(otherBrand.status).toBe(403);
    expect(outsider.status).toBe(403);
    expect(archived.status).toBe(404);
    expect(missing.code).toBe('no_meta_account');
  });
});
