import path from 'path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  esbuild: {
    jsx: 'automatic',
  },
  test: {
    environment: 'node',
    include: [
      'src/components/funnel-viewer/**/*.test.ts',
      'src/components/upload-v2/**/*.test.ts',
      'src/lib/meta-funnel.test.ts',
      'src/lib/meta-graph.test.ts',
      'src/lib/meta-reach/**/*.test.ts',
      'src/lib/ad-activity/activity.test.ts',
      'src/lib/batch-creative-type.test.ts',
      'src/lib/media-info.test.ts',
      'src/lib/creative-type-mix.test.ts',
      'src/lib/usage-end-date.test.ts',
      'src/lib/usage-task.test.ts',
      'src/lib/usage-task-sync.test.ts',
      'src/lib/partnerships.test.ts',
      'src/lib/partnership-submit.test.ts',
      'src/lib/window-fetch.test.ts',
      'src/lib/partnership-approval.test.ts',
      'src/lib/partnership-approval-sync.test.ts',
      'src/lib/usage-notices.test.ts',
      'src/lib/usage-due-reconcile.test.ts',
      'src/lib/supabase-server.test.ts',
      'src/lib/invite-status.test.ts',
      'src/lib/set-password-token.test.ts',
      'src/lib/set-password-limit.test.ts',
      'src/app/api/admin/invite-security.test.ts',
      'src/lib/live-creatives/**/*.test.ts',
      'src/app/api/live-creatives/**/*.test.ts',
      'src/lib/supabase-session-cookie.test.ts',
      'src/lib/dropbox-oauth-state.test.ts',
      'src/app/api/auth/dropbox/**/*.test.ts',
      'src/app/api/submissions/sync-drive/**/*.test.ts',
      'src/app/api/batch-status/**/*.test.ts',
      'src/lib/security-headers.test.ts',
      'src/lib/security-lockdown-sql.test.ts',
      'src/lib/optimization-batch1-sql.test.ts',
      'src/lib/ticker-stats-cache.test.ts',
      'src/app/admin/dropbox/**/*.test.ts',
    ],
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
});
