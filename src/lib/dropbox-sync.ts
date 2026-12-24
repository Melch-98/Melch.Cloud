/**
 * Shared Dropbox batch sync for /api/submissions/sync-drive and
 * /api/cron/sync-pending. Lists the batch folder once, skips files that
 * already landed, and records dropbox_path even when save_url polling
 * reports a failure after the file is already in Dropbox.
 */
import {
  checkSaveUrlJob,
  ensureDropboxFolder,
  fileAwaitingDropboxCopy,
  getDropboxFileMetadata,
  getDropboxFolderLink,
  listDropboxFolderFiles,
  sanitizeDropboxPathSegment,
  saveUrlToDropbox,
  DropboxNotConnectedError,
  type DropboxFileMeta,
} from '@/lib/dropbox';
import { getSignedStorageUrl } from '@/lib/supabase-server';

export type DropboxSyncFile = {
  id: string;
  file_name: string;
  file_url: string;
  dropbox_path?: string | null;
  dropbox_job_id?: string | null;
};

export type DropboxSyncSubmission = {
  id: string;
  batch_name: string;
  brand_id: string;
  drive_sync_status?: string | null;
  is_whitelist?: boolean | null;
  brands?: { id?: string; name?: string | null; dropbox_folder_path?: string | null } | null;
  submission_files?: DropboxSyncFile[] | null;
};

export type DropboxSyncResult = {
  status: 'synced' | 'syncing' | 'failed' | 'partial' | 'skipped' | 'already_synced' | 'not_found';
  uploaded: number;
  skipped: number;
  total: number;
  error?: string;
  folder_path?: string;
  folder_url?: string | null;
  still_transferring?: number;
};

export type DropboxSyncDeps = {
  ensureDropboxFolder: typeof ensureDropboxFolder;
  listDropboxFolderFiles: typeof listDropboxFolderFiles;
  getDropboxFileMetadata: typeof getDropboxFileMetadata;
  saveUrlToDropbox: typeof saveUrlToDropbox;
  checkSaveUrlJob: typeof checkSaveUrlJob;
  getDropboxFolderLink: typeof getDropboxFolderLink;
  getSignedStorageUrl: typeof getSignedStorageUrl;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
};

export type DropboxSyncOptions = {
  deadlineMs?: number;
  pollTimeoutMs?: number;
  pollIntervalMs?: number;
  deps?: Partial<DropboxSyncDeps>;
};

const DEFAULT_POLL_TIMEOUT_MS = 60_000;
const DEFAULT_POLL_INTERVAL_MS = 2_000;

function defaultDeps(): DropboxSyncDeps {
  return {
    ensureDropboxFolder,
    listDropboxFolderFiles,
    getDropboxFileMetadata,
    saveUrlToDropbox,
    checkSaveUrlJob,
    getDropboxFolderLink,
    getSignedStorageUrl,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: () => Date.now(),
  };
}

export function dropboxBatchPath(submission: DropboxSyncSubmission): string {
  const brand = submission.brands;
  const brandName = brand?.name || 'Unknown Brand';
  const brandPath = brand?.dropbox_folder_path || `/${sanitizeDropboxPathSegment(brandName)}`;
  const batchSegment = sanitizeDropboxPathSegment(submission.batch_name);
  return `${brandPath}/${batchSegment}`;
}

export function dropboxBrandPath(submission: DropboxSyncSubmission): string {
  const brand = submission.brands;
  const brandName = brand?.name || 'Unknown Brand';
  return brand?.dropbox_folder_path || `/${sanitizeDropboxPathSegment(brandName)}`;
}

export function existingDropboxFileForName(
  files: DropboxFileMeta[],
  fileName: string
): DropboxFileMeta | null {
  const target = sanitizeDropboxPathSegment(fileName).toLowerCase();
  const match = files.find(
    (file) => file.size > 0 && (file.name.toLowerCase() === target || file.path_lower.endsWith(`/${target}`))
  );
  return match || null;
}

async function landedDropboxFile(
  path: string,
  listed: DropboxFileMeta[],
  deps: DropboxSyncDeps
): Promise<DropboxFileMeta | null> {
  const listedMatch = existingDropboxFileForName(listed, path.split('/').pop() || '');
  if (listedMatch) return listedMatch;
  const meta = await deps.getDropboxFileMetadata(path);
  if (meta && meta.size > 0) return meta;
  return null;
}

async function markFileSynced(
  supabase: { from: (table: string) => any },
  fileId: string,
  dropboxPath: string
) {
  await supabase
    .from('submission_files')
    .update({ dropbox_path: dropboxPath, dropbox_job_id: null })
    .eq('id', fileId);
}

async function finalizeSynced(
  supabase: { from: (table: string) => any },
  submissionId: string,
  batchPath: string,
  deps: DropboxSyncDeps
): Promise<string | null> {
  let folderUrl: string | null = null;
  try {
    folderUrl = await deps.getDropboxFolderLink(batchPath);
  } catch {
    /* non-fatal */
  }

  await supabase
    .from('submissions')
    .update({
      drive_sync_status: 'synced',
      drive_folder_url: folderUrl,
      drive_folder_id: batchPath,
      drive_synced_at: new Date().toISOString(),
      drive_sync_error: null,
    })
    .eq('id', submissionId);

  return folderUrl;
}

async function waitForSaveUrlJob(params: {
  jobId: string;
  destPath: string;
  listed: DropboxFileMeta[];
  deadlineMs?: number;
  pollTimeoutMs: number;
  pollIntervalMs: number;
  deps: DropboxSyncDeps;
}): Promise<{ file?: DropboxFileMeta; inProgress?: boolean; error?: string }> {
  const started = params.deps.now();
  while (params.deps.now() - started <= params.pollTimeoutMs) {
    if (params.deadlineMs && params.deps.now() >= params.deadlineMs) {
      const landed = await landedDropboxFile(params.destPath, params.listed, params.deps);
      if (landed) return { file: landed };
      return { inProgress: true };
    }
    try {
      const status = await params.deps.checkSaveUrlJob(params.jobId, params.destPath);
      if (status.kind === 'complete') return { file: status.file };
      if (status.kind === 'failed') {
        const landed = await landedDropboxFile(params.destPath, params.listed, params.deps);
        if (landed) return { file: landed };
        return { error: status.message };
      }
    } catch (err) {
      const landed = await landedDropboxFile(params.destPath, params.listed, params.deps);
      if (landed) return { file: landed };
      return { error: err instanceof Error ? err.message : String(err) };
    }
    if (params.deps.now() - started >= params.pollTimeoutMs) break;
    await params.deps.sleep(params.pollIntervalMs);
  }

  const landed = await landedDropboxFile(params.destPath, params.listed, params.deps);
  if (landed) return { file: landed };
  return { inProgress: true };
}

export async function syncSubmissionToDropbox(
  supabase: { from: (table: string) => any },
  submission: DropboxSyncSubmission,
  options: DropboxSyncOptions = {}
): Promise<DropboxSyncResult> {
  const deps = { ...defaultDeps(), ...options.deps };
  const pollTimeoutMs = options.pollTimeoutMs ?? DEFAULT_POLL_TIMEOUT_MS;
  const pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
  const allFiles = submission.submission_files || [];
  const batchPath = dropboxBatchPath(submission);
  const brandPath = dropboxBrandPath(submission);

  if (submission.drive_sync_status === 'synced') {
    return { status: 'already_synced', uploaded: 0, skipped: allFiles.length, total: allFiles.length };
  }

  if (allFiles.length === 0) {
    await supabase
      .from('submissions')
      .update({ drive_sync_status: 'skipped', drive_sync_error: null })
      .eq('id', submission.id);
    return { status: 'skipped', uploaded: 0, skipped: 0, total: 0, folder_path: batchPath };
  }

  const pendingFiles = allFiles.filter((file) => fileAwaitingDropboxCopy(file));
  if (pendingFiles.length === 0) {
    const folderUrl = await finalizeSynced(supabase, submission.id, batchPath, deps);
    return {
      status: 'synced',
      uploaded: 0,
      skipped: allFiles.length,
      total: allFiles.length,
      folder_path: batchPath,
      folder_url: folderUrl,
    };
  }

  await supabase
    .from('submissions')
    .update({ drive_sync_status: 'syncing', drive_sync_error: null })
    .eq('id', submission.id);

  let uploaded = 0;
  let skipped = allFiles.length - pendingFiles.length;

  try {
    await deps.ensureDropboxFolder(brandPath);
    await deps.ensureDropboxFolder(batchPath);

    const listed = await deps.listDropboxFolderFiles(batchPath);

    for (const file of pendingFiles) {
      if (options.deadlineMs && deps.now() >= options.deadlineMs) break;

      const destName = sanitizeDropboxPathSegment(file.file_name);
      const destPath = `${batchPath}/${destName}`;

      const alreadyThere = existingDropboxFileForName(listed, destName);
      if (alreadyThere) {
        await markFileSynced(supabase, file.id, alreadyThere.path_display);
        skipped++;
        continue;
      }

      if (file.dropbox_job_id) {
        const waited = await waitForSaveUrlJob({
          jobId: file.dropbox_job_id,
          destPath,
          listed,
          deadlineMs: options.deadlineMs,
          pollTimeoutMs,
          pollIntervalMs,
          deps,
        });
        if (waited.file) {
          await markFileSynced(supabase, file.id, waited.file.path_display);
          listed.push(waited.file);
          uploaded++;
          continue;
        }
        if (waited.inProgress) continue;
        await supabase.from('submission_files').update({ dropbox_job_id: null }).eq('id', file.id);
        if (waited.error) {
          throw new Error(`Dropbox save_url failed for ${file.file_name}: ${waited.error}`);
        }
      }

      const signedUrl = await deps.getSignedStorageUrl(file.file_url, 3600);
      if (!signedUrl) {
        throw new Error(`Failed to generate signed URL for ${file.file_name}`);
      }

      const launch = await deps.saveUrlToDropbox({ url: signedUrl, path: destPath });
      if (launch.kind === 'complete') {
        const recorded = launch.file.size > 0 ? launch.file : await landedDropboxFile(destPath, listed, deps);
        if (!recorded) {
          throw new Error(`Dropbox save_url completed without a stored file for ${file.file_name}`);
        }
        await markFileSynced(supabase, file.id, recorded.path_display);
        listed.push(recorded);
        uploaded++;
        continue;
      }

      await supabase
        .from('submission_files')
        .update({ dropbox_job_id: launch.async_job_id })
        .eq('id', file.id);

      const waited = await waitForSaveUrlJob({
        jobId: launch.async_job_id,
        destPath,
        listed,
        deadlineMs: options.deadlineMs,
        pollTimeoutMs,
        pollIntervalMs,
        deps,
      });
      if (waited.file) {
        await markFileSynced(supabase, file.id, waited.file.path_display);
        listed.push(waited.file);
        uploaded++;
        continue;
      }
      if (waited.inProgress) continue;

      await supabase.from('submission_files').update({ dropbox_job_id: null }).eq('id', file.id);
      const landed = await landedDropboxFile(destPath, listed, deps);
      if (landed) {
        await markFileSynced(supabase, file.id, landed.path_display);
        listed.push(landed);
        uploaded++;
        continue;
      }
      throw new Error(
        `Dropbox save_url failed for ${file.file_name}: ${waited.error || 'unknown Dropbox save_url failure'}`
      );
    }

    const { count: syncedNow } = await supabase
      .from('submission_files')
      .select('id', { count: 'exact', head: true })
      .eq('submission_id', submission.id)
      .not('dropbox_path', 'is', null);

    if ((syncedNow || 0) >= allFiles.length) {
      const folderUrl = await finalizeSynced(supabase, submission.id, batchPath, deps);
      return {
        status: 'synced',
        uploaded,
        skipped,
        total: allFiles.length,
        folder_path: batchPath,
        folder_url: folderUrl,
        still_transferring: 0,
      };
    }

    const remaining = allFiles.length - (syncedNow || 0);
    await supabase
      .from('submissions')
      .update({
        drive_sync_status: 'syncing',
        drive_folder_id: batchPath,
        drive_sync_error: `${remaining} file(s) still transferring via Dropbox — will complete on next cron run`,
      })
      .eq('id', submission.id);

    return {
      status: 'syncing',
      uploaded,
      skipped,
      total: allFiles.length,
      folder_path: batchPath,
      still_transferring: remaining,
    };
  } catch (err: any) {
    const message =
      err instanceof DropboxNotConnectedError
        ? 'Dropbox not connected'
        : err?.message || String(err);

    const { count } = await supabase
      .from('submission_files')
      .select('id', { count: 'exact', head: true })
      .eq('submission_id', submission.id)
      .not('dropbox_path', 'is', null);

    const syncedCount = count || 0;
    const totalCount = allFiles.length;
    const partial = syncedCount > 0 && syncedCount < totalCount;

    await supabase
      .from('submissions')
      .update({
        drive_sync_status: partial ? 'partial' : 'failed',
        drive_sync_error: partial
          ? `${message} (${syncedCount}/${totalCount} synced — will retry)`
          : message,
      })
      .eq('id', submission.id);

    return {
      status: partial ? 'partial' : 'failed',
      uploaded: syncedCount,
      skipped: 0,
      total: totalCount,
      error: message,
      folder_path: batchPath,
    };
  }
}
