import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const sql = readFileSync(join(process.cwd(), 'supabase/migrations/add_meta_reach_daily.sql'), 'utf8');

describe('meta reach migration', () => {
  it('enables RLS, lets signed-in users read, and does not let anon write', () => {
    expect(sql).toContain('ENABLE ROW LEVEL SECURITY');
    expect(sql).toContain('REVOKE ALL ON TABLE public.meta_reach_daily FROM anon, authenticated');
    expect(sql).toContain('GRANT SELECT ON TABLE public.meta_reach_daily TO authenticated');
    expect(sql).not.toContain('GRANT INSERT');
    expect(sql).not.toContain('GRANT ALL ON TABLE public.meta_reach_daily TO anon');
    expect(sql).toContain("role IN ('founder', 'strategist')");
    expect(sql).toContain("role = 'admin'");
  });
});
