import { describe, expect, it } from 'vitest';
import {
  formatDropboxSaveUrlFailure,
  parseSaveUrlJobStatus,
  parseSaveUrlLaunchResult,
} from '@/lib/dropbox';

describe('Dropbox save_url response parsing', () => {
  it('reads an immediate complete launch, including the .tag union', () => {
    const parsed = parseSaveUrlLaunchResult({
      '.tag': 'complete',
      name: '4.png',
      id: 'id:4',
      path_display: '/Mintier/MIN_261223_0001/4.png',
      path_lower: '/mintier/min_261223_0001/4.png',
      size: 1462398,
    });
    expect(parsed).toEqual({
      kind: 'complete',
      file: {
        name: '4.png',
        id: 'id:4',
        path_display: '/Mintier/MIN_261223_0001/4.png',
        path_lower: '/mintier/min_261223_0001/4.png',
        size: 1462398,
      },
    });
  });

  it('reads an async_job_id launch', () => {
    expect(
      parseSaveUrlLaunchResult({ '.tag': 'async_job_id', async_job_id: 'job-1' })
    ).toEqual({ kind: 'async', async_job_id: 'job-1' });
  });

  it('extracts a failed check_job_status reason from failed, never undefined', () => {
    const status = parseSaveUrlJobStatus({
      '.tag': 'failed',
      failed: { '.tag': 'download_failed' },
    });
    expect(status.kind).toBe('failed');
    if (status.kind !== 'failed') throw new Error('expected failed');
    expect(status.message).toBe('download_failed');
    expect(status.message).not.toBe('undefined');
    expect(status.message).not.toContain('undefined');
  });

  it('serializes a nested path failure and error_summary', () => {
    expect(
      formatDropboxSaveUrlFailure({
        '.tag': 'failed',
        failed: { '.tag': 'path', path: { '.tag': 'conflict' } },
      })
    ).toBe('path/conflict');

    expect(
      formatDropboxSaveUrlFailure({
        '.tag': 'failed',
        error_summary: 'path/conflict/file/...',
        failed: { '.tag': 'other' },
      })
    ).toBe('path/conflict/file/...');
  });

  it('does not stringify a missing error field as undefined', () => {
    const message = formatDropboxSaveUrlFailure({ '.tag': 'failed' });
    expect(message).not.toBe('undefined');
    expect(message.length).toBeGreaterThan(0);
  });

  it('reads a complete job status from the flattened FileMetadata union', () => {
    const status = parseSaveUrlJobStatus({
      '.tag': 'complete',
      name: '4.png',
      id: 'id:4',
      path_display: '/Mintier/batch/4.png',
      path_lower: '/mintier/batch/4.png',
      size: 10,
    });
    expect(status).toMatchObject({
      kind: 'complete',
      file: { path_display: '/Mintier/batch/4.png', size: 10 },
    });
  });
});
