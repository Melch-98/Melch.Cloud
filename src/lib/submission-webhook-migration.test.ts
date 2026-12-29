import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const sql = readFileSync(
  join(process.cwd(), 'supabase/migrations/add_submission_webhook_deliveries.sql'),
  'utf8'
);
const retrySql = readFileSync(
  join(process.cwd(), 'supabase/migrations/add_submission_webhook_retry.sql'),
  'utf8'
);

describe('submission webhook deliveries migration', () => {
  it('claims one row per submission and keeps the table off browser roles', () => {
    expect(sql).toContain('submission_id uuid PRIMARY KEY');
    expect(sql).toContain('attempt_count integer NOT NULL DEFAULT 1');
    expect(sql).toContain('retry_lock_until timestamptz');
    expect(sql).toContain('ENABLE ROW LEVEL SECURITY');
    expect(sql).toContain(
      'REVOKE ALL ON TABLE public.submission_webhook_deliveries FROM PUBLIC, anon, authenticated'
    );
    expect(sql).toContain('GRANT ALL ON TABLE public.submission_webhook_deliveries TO service_role');
    expect(sql).not.toContain('GRANT SELECT ON TABLE public.submission_webhook_deliveries TO authenticated');
    expect(sql).not.toMatch(/https?:\/\//);
  });

  it('adds retry columns without rewriting existing claims', () => {
    expect(retrySql).toContain('ADD COLUMN IF NOT EXISTS attempt_count integer NOT NULL DEFAULT 1');
    expect(retrySql).toContain('ADD COLUMN IF NOT EXISTS retry_lock_until timestamptz');
    expect(retrySql).not.toMatch(/https?:\/\//);
  });
});
