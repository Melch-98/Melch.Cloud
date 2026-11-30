import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '../..');
const sql = readFileSync(
  path.join(root, 'supabase/migrations/20261130_optimization_batch1.sql'),
  'utf8'
);

const dropPolicy = 'DROP POLICY IF EXISTS "Anon read daily_pnl" ON public.daily_pnl;';
const revokeSelect = 'REVOKE SELECT ON public.daily_pnl FROM anon;';
const grantSelect = 'GRANT SELECT ON public.daily_pnl TO anon';
const jobName = 'kick-pending-dropbox-syncs';

function executable(source: string) {
  return source
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n');
}

describe('optimization batch 1 SQL', () => {
  it('drops the anon daily_pnl policy and revokes the anon select grant', () => {
    const code = executable(sql);
    expect(code).toContain(dropPolicy);
    expect(code).toContain(revokeSelect);
  });

  it('unschedules kick-pending-dropbox-syncs only inside a DO block that checks cron.job', () => {
    const code = executable(sql);
    const blocks: string[] = [];
    const blockPattern = /DO\s+\$\$[\s\S]*?END\s+\$\$;/g;
    for (let match = blockPattern.exec(code); match; match = blockPattern.exec(code)) {
      blocks.push(match[0]);
    }
    const guarding = blocks.filter(
      (block) =>
        block.includes("to_regclass('cron.job')") &&
        block.includes(`jobname = '${jobName}'`) &&
        block.includes(`cron.unschedule('${jobName}')`)
    );
    expect(guarding).toHaveLength(1);
    let outside = code;
    for (const block of guarding) outside = outside.replace(block, '');
    expect(outside).not.toContain('cron.unschedule');
    expect(outside).not.toContain(jobName);
  });

  it('keeps the anon grant and cron.schedule on comment lines', () => {
    const hits = sql.split('\n').filter((line) => line.includes(grantSelect) || line.includes('cron.schedule'));
    expect(hits.length).toBeGreaterThan(0);
    for (const line of hits) {
      expect(line.trim().startsWith('--')).toBe(true);
    }
  });
});
