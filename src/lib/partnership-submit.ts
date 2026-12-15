import { dedupeStoredFileNames } from '@/components/upload-v2/map-submission';
import { weekFolderInsert } from '@/components/upload-v2/submit-flags';
import { deriveBatchCreativeType } from '@/lib/batch-creative-type';
import { detectFormat } from '@/lib/media-info';
import { agreementLengthError, normalizeCreatorHandle, parseAgreementLength } from '@/lib/partnership-approval';
import { usageEndDateError } from '@/lib/usage-end-date';
import { bindWindowFetch } from '@/lib/window-fetch';

export const PARTNERSHIP_MAX_FILES = 20;

export interface PartnershipDraft {
  brandId: string;
  creatorName: string;
  creatorHandle: string;
  productLabel: string;
  usageStartDate: string;
  usageEndDate: string;
  agreementLengthDays: string;
  perpetual: boolean;
  rightsTerms: string;
  platform: string;
  adCode: string;
  fileNames: readonly string[];
  today: string;
}

export interface PartnershipSubmissionRow {
  brand_id: string;
  user_id: string;
  drive_sync_status: 'pending' | 'skipped';
  batch_name: string;
  creative_type: string;
  creator_name: string;
  creator_social_handle: string | null;
  landing_page_url: string;
  copy_title: string;
  copy_headline: null;
  copy_body: string;
  copy_cta: null;
  notes: string;
  is_carousel: false;
  is_flexible: false;
  is_whitelist: true;
  partnership_delivery: 'files' | 'ad_code';
  ad_code: string | null;
  usage_start_date: string | null;
  usage_end_date: string | null;
  agreement_length_days: number | null;
  usage_perpetual: boolean;
  rights_terms: string | null;
  platform: string;
  product_name: string | null;
  file_count: number;
}

export interface PartnershipFileRow {
  file_name: string;
  file_type: string;
  file_size: number;
  media_format: string | null;
  product_name: string | null;
  original_file_name: string;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function cleanDate(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed;
}

/** Why the partnership form cannot submit. Null means it can. */
export function partnershipSubmitError(draft: PartnershipDraft): string | null {
  if (!draft.brandId.trim()) return 'Choose a brand';
  if (!draft.creatorName.trim()) return 'Add a creator name';

  const code = draft.adCode.trim();
  const fileCount = draft.fileNames.length;
  if (code && fileCount > 0) return 'Send files or an ad code, not both';
  if (!code && fileCount === 0) return 'Add files or an ad code';
  if (fileCount > PARTNERSHIP_MAX_FILES) return `Up to ${PARTNERSHIP_MAX_FILES} files`;

  const lengthError = agreementLengthError(draft.agreementLengthDays);
  if (lengthError) return lengthError;
  const length = parseAgreementLength(draft.agreementLengthDays);

  const start = cleanDate(draft.usageStartDate);
  if (start && !DATE.test(start)) return 'Usage start date must be a date';
  if (draft.perpetual) return null;

  const end = cleanDate(draft.usageEndDate);
  const codeOnly = Boolean(draft.adCode.trim()) && draft.fileNames.length === 0;
  if (!end && codeOnly) return 'Add a usage end date or mark it perpetual';
  if (!end && !length) return 'Add a usage end date, an agreement length, or mark it perpetual';
  if (end) {
    const endError = usageEndDateError(end, draft.today);
    if (endError) return endError;
    if (start && end < start) return 'Usage start date must be on or before the end date';
  }
  return null;
}

export function mapPartnershipSubmission(input: PartnershipDraft & {
  userId: string;
  batchName: string;
  files: readonly File[];
}): { submission: PartnershipSubmissionRow; files: Array<{ file: File; row: PartnershipFileRow }> } {
  const code = input.adCode.trim();
  const delivery = code ? 'ad_code' : 'files';
  const product = input.productLabel.trim() || null;
  const start = cleanDate(input.usageStartDate);
  const end = input.perpetual ? null : cleanDate(input.usageEndDate);
  const length = parseAgreementLength(input.agreementLengthDays);
  const names = dedupeStoredFileNames(input.files.map((file) => file.name));

  const submission: PartnershipSubmissionRow = {
    brand_id: input.brandId,
    user_id: input.userId,
    drive_sync_status: delivery === 'ad_code' ? 'skipped' : 'pending',
    batch_name: input.batchName,
    creative_type: delivery === 'ad_code'
      ? 'other'
      : deriveBatchCreativeType(input.files.map((file) => ({ type: file.type, name: file.name }))),
    creator_name: input.creatorName.trim(),
    creator_social_handle: normalizeCreatorHandle(input.creatorHandle) || null,
    landing_page_url: '',
    copy_title: '',
    copy_headline: null,
    copy_body: '',
    copy_cta: null,
    notes: '',
    is_carousel: false,
    is_flexible: false,
    is_whitelist: true,
    partnership_delivery: delivery,
    ad_code: delivery === 'ad_code' ? code : null,
    usage_start_date: start && DATE.test(start) ? start : null,
    usage_end_date: end && DATE.test(end) ? end : null,
    agreement_length_days: length,
    usage_perpetual: input.perpetual,
    rights_terms: input.rightsTerms.trim() || null,
    platform: input.platform.trim() || 'meta',
    product_name: product,
    file_count: delivery === 'ad_code' ? 0 : input.files.length,
  };

  const files = delivery === 'ad_code'
    ? []
    : input.files.map((file, index) => ({
      file,
      row: {
        file_name: names[index],
        file_type: file.type || 'application/octet-stream',
        file_size: file.size || 0,
        media_format: detectFormat(file.type),
        product_name: product,
        original_file_name: file.name,
      },
    }));

  return { submission, files };
}

type InsertResult = {
  data: { id?: string; usage_end_date?: string | null } | null;
  error: { message: string } | null;
};

export type PartnershipSubmitClient = {
  auth: {
    getSession: () => Promise<{ data: { session: { access_token: string } | null } }>;
    getUser: () => Promise<{ data: { user: { id: string } | null } }>;
  };
  storage: {
    from: (bucket: string) => {
      upload: (
        path: string,
        file: File,
        options: { upsert: boolean },
      ) => Promise<{ data: { path: string } | null; error: { message: string } | null }>;
    };
  };
  from: (table: string) => {
    insert: (row: Record<string, unknown>) => {
      select: () => { single: () => Promise<InsertResult> };
    } & PromiseLike<{ error: { message: string } | null }>;
  };
};

export type SubmitPartnershipResult =
  | { ok: true; submissionId: string; fileCount: number; batchName: string; delivery: 'files' | 'ad_code' }
  | { ok: false; error: string };

/**
 * Files go to storage, then the row, then Dropbox.
 * An ad code skips storage, the file rows, and Dropbox. The notice still goes out.
 * A usage end date asks for the Notion task after the row is saved.
 */
export async function submitPartnership(
  deps: {
    supabase: PartnershipSubmitClient;
    fetch: typeof fetch;
    now?: Date;
  },
  input: Omit<PartnershipDraft, 'fileNames'> & { files: readonly File[] },
): Promise<SubmitPartnershipResult> {
  const blocker = partnershipSubmitError({ ...input, fileNames: input.files.map((file) => file.name) });
  if (blocker) return { ok: false, error: blocker };

  const request = bindWindowFetch(deps.fetch);
  const { data: { session } } = await deps.supabase.auth.getSession();
  if (!session?.access_token) return { ok: false, error: 'You need to be signed in' };

  let batchName: string;
  try {
    const res = await request('/api/batch-name', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({ brand_id: input.brandId, reserved: [] }),
    });
    if (!res.ok) return { ok: false, error: 'Could not assign a batch name' };
    const json = await res.json() as { batch_name?: unknown };
    if (typeof json.batch_name !== 'string' || !json.batch_name) {
      return { ok: false, error: 'Could not assign a batch name' };
    }
    batchName = json.batch_name;
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Could not assign a batch name' };
  }

  const { data: { user } } = await deps.supabase.auth.getUser();
  if (!user?.id) return { ok: false, error: 'You need to be signed in' };

  const mapped = mapPartnershipSubmission({
    ...input,
    fileNames: input.files.map((file) => file.name),
    userId: user.id,
    batchName,
  });

  const uploaded: { path: string }[] = [];
  if (mapped.submission.partnership_delivery === 'files') {
    for (let index = 0; index < mapped.files.length; index += 1) {
      const item = mapped.files[index];
      const storagePath = `${input.brandId}/${batchName}/${item.row.file_name}`;
      const { data, error } = await deps.supabase.storage
        .from('creatives')
        .upload(storagePath, item.file, { upsert: true });
      if (error || !data?.path) {
        return { ok: false, error: `File upload failed for "${item.row.file_name}": ${error?.message || 'unknown error'}` };
      }
      uploaded.push({ path: data.path });
    }
  }

  const { data: submission, error: submissionError } = await deps.supabase
    .from('submissions')
    .insert({ ...mapped.submission, ...weekFolderInsert(deps.now ?? new Date()) })
    .select()
    .single();
  if (submissionError || !submission?.id) {
    return { ok: false, error: `Submission insert failed: ${submissionError?.message || 'unknown error'}` };
  }

  for (let index = 0; index < mapped.files.length; index += 1) {
    const item = mapped.files[index];
    const { error: fileError } = await deps.supabase.from('submission_files').insert({
      submission_id: submission.id,
      ...item.row,
      file_url: uploaded[index].path,
    });
    if (fileError) {
      return { ok: false, error: `File record insert failed for "${item.row.file_name}": ${fileError.message}` };
    }
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${session.access_token}`,
  };
  // Code-only batches hit the sync route so the email and Slack notice still
  // send. That route leaves Dropbox alone when the batch has no files.
  void request('/api/submissions/sync-drive', {
    method: 'POST',
    headers,
    body: JSON.stringify({ submission_id: submission.id, notify: true }),
  }).catch(() => undefined);
  if (submission.usage_end_date) {
    void request('/api/submissions/usage-task', {
      method: 'POST',
      headers,
      body: JSON.stringify({ submission_id: submission.id }),
    }).catch(() => undefined);
  }

  return {
    ok: true,
    submissionId: submission.id,
    fileCount: mapped.submission.file_count,
    batchName,
    delivery: mapped.submission.partnership_delivery,
  };
}
