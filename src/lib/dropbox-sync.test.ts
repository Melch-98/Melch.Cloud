import { describe, expect, it, vi } from 'vitest';
import { syncSubmissionToDropbox, type DropboxSyncDeps } from '@/lib/dropbox-sync';

type FileRow = {
  id: string;
  file_name: string;
  file_url: string;
  dropbox_path: string | null;
  dropbox_job_id: string | null;
};

function fakeSupabase(files: FileRow[]) {
  const submissionUpdates: Record<string, unknown>[] = [];
  const fileUpdates: Array<{ id: string; patch: Record<string, unknown> }> = [];

  const supabase = {
    from(table: string) {
      const filters: Record<string, unknown> = {};
      let patch: Record<string, unknown> | null = null;
      let countHead = false;
      const api: Record<string, unknown> = {};
      const self = () => api;
      api.update = (value: Record<string, unknown>) => {
        patch = value;
        return api;
      };
      api.select = (_cols?: string, opts?: { count?: string; head?: boolean }) => {
        countHead = Boolean(opts?.head);
        return api;
      };
      api.eq = (column: string, value: unknown) => {
        filters[column] = value;
        return api;
      };
      api.not = () => api;
      api.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => {
        if (table === 'submission_files' && patch && typeof filters.id === 'string') {
          const row = files.find((file) => file.id === filters.id);
          if (row) Object.assign(row, patch);
          fileUpdates.push({ id: filters.id, patch });
          return Promise.resolve({ data: null, error: null }).then(resolve, reject);
        }
        if (table === 'submissions' && patch) {
          submissionUpdates.push(patch);
          return Promise.resolve({ data: null, error: null }).then(resolve, reject);
        }
        if (table === 'submission_files' && countHead) {
          const synced = files.filter((file) => file.dropbox_path).length;
          return Promise.resolve({ count: synced, error: null }).then(resolve, reject);
        }
        return Promise.resolve({ data: null, error: null }).then(resolve, reject);
      };
      return api;
    },
  };

  return { supabase, files, submissionUpdates, fileUpdates };
}

function baseDeps(overrides: Partial<DropboxSyncDeps> = {}): DropboxSyncDeps {
  return {
    ensureDropboxFolder: vi.fn(async (path: string) => ({ path })),
    listDropboxFolderFiles: vi.fn(async () => []),
    getDropboxFileMetadata: vi.fn(async () => null),
    saveUrlToDropbox: vi.fn(async () => ({ kind: 'async' as const, async_job_id: 'job-1' })),
    checkSaveUrlJob: vi.fn(async () => ({
      kind: 'complete' as const,
      file: {
        name: '4.png',
        id: 'id:4',
        path_display: '/Mintier/MIN_261223_0001/4.png',
        path_lower: '/mintier/min_261223_0001/4.png',
        size: 1462398,
      },
    })),
    getDropboxFolderLink: vi.fn(async () => 'https://dropbox.example/folder'),
    getSignedStorageUrl: vi.fn(async () => 'https://storage.example/4.png'),
    sleep: vi.fn(async () => undefined),
    now: () => 0,
    ...overrides,
  };
}

const submission = {
  id: 'sub-1',
  batch_name: 'MIN_261223_0001',
  brand_id: 'brand-1',
  drive_sync_status: 'failed',
  brands: { id: 'brand-1', name: 'Mintier', dropbox_folder_path: null },
  submission_files: [
    {
      id: 'file-1',
      file_name: '4.png',
      file_url: 'brand-1/MIN_261223_0001/4.png',
      dropbox_path: null,
      dropbox_job_id: null,
    },
  ],
};

describe('syncSubmissionToDropbox', () => {
  it('records dropbox_path on a normal save_url completion', async () => {
    const files: FileRow[] = [{ ...submission.submission_files[0] }];
    const { supabase, submissionUpdates } = fakeSupabase(files);
    const deps = baseDeps();

    const result = await syncSubmissionToDropbox(
      supabase,
      { ...submission, submission_files: files },
      { deps, pollTimeoutMs: 10, pollIntervalMs: 1 }
    );

    expect(result.status).toBe('synced');
    expect(files[0].dropbox_path).toBe('/Mintier/MIN_261223_0001/4.png');
    expect(deps.saveUrlToDropbox).toHaveBeenCalledTimes(1);
    expect(submissionUpdates.at(-1)).toMatchObject({ drive_sync_status: 'synced' });
  });

  it('records dropbox_path when save_url completes immediately', async () => {
    const files: FileRow[] = [{ ...submission.submission_files[0] }];
    const { supabase } = fakeSupabase(files);
    const deps = baseDeps({
      saveUrlToDropbox: vi.fn(async () => ({
        kind: 'complete' as const,
        file: {
          name: '4.png',
          id: 'id:4',
          path_display: '/Mintier/MIN_261223_0001/4.png',
          path_lower: '/mintier/min_261223_0001/4.png',
          size: 1462398,
        },
      })),
    });

    const result = await syncSubmissionToDropbox(
      supabase,
      { ...submission, submission_files: files },
      { deps }
    );

    expect(result.status).toBe('synced');
    expect(files[0].dropbox_path).toBe('/Mintier/MIN_261223_0001/4.png');
    expect(deps.checkSaveUrlJob).not.toHaveBeenCalled();
  });

  it('skips save_url when the target filename is already in the batch folder', async () => {
    const files: FileRow[] = [{ ...submission.submission_files[0] }];
    const { supabase } = fakeSupabase(files);
    const deps = baseDeps({
      listDropboxFolderFiles: vi.fn(async () => [
        {
          name: '4.png',
          id: 'id:4',
          path_display: '/Mintier/MIN_261223_0001/4.png',
          path_lower: '/mintier/min_261223_0001/4.png',
          size: 1462398,
        },
      ]),
    });

    const result = await syncSubmissionToDropbox(
      supabase,
      { ...submission, submission_files: files },
      { deps }
    );

    expect(result.status).toBe('synced');
    expect(files[0].dropbox_path).toBe('/Mintier/MIN_261223_0001/4.png');
    expect(deps.saveUrlToDropbox).not.toHaveBeenCalled();
    expect(deps.checkSaveUrlJob).not.toHaveBeenCalled();
  });

  it('recovers when check_job_status fails even though the file landed in Dropbox', async () => {
    const files: FileRow[] = [{ ...submission.submission_files[0] }];
    const { supabase } = fakeSupabase(files);
    const deps = baseDeps({
      checkSaveUrlJob: vi.fn(async () => ({
        kind: 'failed' as const,
        message: 'download_failed',
        raw: { '.tag': 'failed', failed: { '.tag': 'download_failed' } },
      })),
      getDropboxFileMetadata: vi.fn(async () => ({
        name: '4.png',
        id: 'id:4',
        path_display: '/Mintier/MIN_261223_0001/4.png',
        path_lower: '/mintier/min_261223_0001/4.png',
        size: 1462398,
      })),
    });

    const result = await syncSubmissionToDropbox(
      supabase,
      { ...submission, submission_files: files },
      { deps, pollTimeoutMs: 10, pollIntervalMs: 1 }
    );

    expect(result.status).toBe('synced');
    expect(files[0].dropbox_path).toBe('/Mintier/MIN_261223_0001/4.png');
    expect(deps.saveUrlToDropbox).toHaveBeenCalledTimes(1);
  });

  it('recovers when polling times out after the file landed in Dropbox', async () => {
    const files: FileRow[] = [{ ...submission.submission_files[0] }];
    const { supabase } = fakeSupabase(files);
    let now = 0;
    const deps = baseDeps({
      checkSaveUrlJob: vi.fn(async () => ({ kind: 'in_progress' as const })),
      getDropboxFileMetadata: vi.fn(async () => ({
        name: '4.png',
        id: 'id:4',
        path_display: '/Mintier/MIN_261223_0001/4.png',
        path_lower: '/mintier/min_261223_0001/4.png',
        size: 1462398,
      })),
      now: () => now,
      sleep: vi.fn(async () => {
        now += 20;
      }),
    });

    const result = await syncSubmissionToDropbox(
      supabase,
      { ...submission, submission_files: files },
      { deps, pollTimeoutMs: 10, pollIntervalMs: 1 }
    );

    expect(result.status).toBe('synced');
    expect(files[0].dropbox_path).toBe('/Mintier/MIN_261223_0001/4.png');
  });

  it('records a real failure reason and does not invent undefined', async () => {
    const files: FileRow[] = [{ ...submission.submission_files[0] }];
    const { supabase, submissionUpdates } = fakeSupabase(files);
    const deps = baseDeps({
      checkSaveUrlJob: vi.fn(async () => ({
        kind: 'failed' as const,
        message: 'invalid_url',
        raw: { '.tag': 'failed', failed: { '.tag': 'invalid_url' } },
      })),
    });

    const result = await syncSubmissionToDropbox(
      supabase,
      { ...submission, submission_files: files },
      { deps, pollTimeoutMs: 10, pollIntervalMs: 1 }
    );

    expect(result.status).toBe('failed');
    expect(result.error).toBe('Dropbox save_url failed for 4.png: invalid_url');
    expect(result.error).not.toContain('undefined');
    expect(files[0].dropbox_path).toBeNull();
    expect(submissionUpdates.at(-1)).toMatchObject({
      drive_sync_status: 'failed',
      drive_sync_error: 'Dropbox save_url failed for 4.png: invalid_url',
    });
  });
});
