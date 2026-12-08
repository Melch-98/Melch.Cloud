// One-time read of ads already stored in live_creatives, including paused ones.
// The hourly sync only asks Meta for ACTIVE ads. This walk is safe to repeat.

import { dropCreativeField, rejectedCreativeField } from '@/lib/live-creatives/sync';
import { graphBase, scrubSecret } from '@/lib/live-creatives/graph';
import {
  lookupInstagramUsernames,
  partnershipColumns,
  partnershipFromCreative,
  type PartnershipColumns,
} from '@/lib/live-creatives/partnership';

type Graph = (url: string, token: string) => Promise<unknown>;

interface LiveCreativeTable {
  select(columns: string): {
    eq(column: string, value: string): {
      order(column: string, options: { ascending: boolean }): {
        order(column: string, options: { ascending: boolean }): {
          range(from: number, to: number): Promise<{ data: StoredAd[] | null; error: { message: string } | null }>;
        };
      };
    };
  };
  update(patch: PartnershipColumns): {
    in(column: string, values: string[]): Promise<{ error: { message: string } | null }>;
  };
}

export interface PartnershipSupabase {
  from(table: string): LiveCreativeTable;
}

const PAGE = 1000;
const CHUNK = 25;
const AD_FIELDS = [
  'name',
  'creative{instagram_branded_content,facebook_branded_content,object_story_spec}',
];

export interface PartnershipBackfillResult {
  ads: number;
  updated: number;
  partnerships: number;
  handlesFromName: number;
  error?: string;
}

interface StoredAd {
  ad_id: string;
  ad_name: string | null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

async function storedAds(supabase: PartnershipSupabase): Promise<StoredAd[]> {
  const ads = new Map<string, StoredAd>();
  let from = 0;
  for (let page = 0; page < 100; page += 1) {
    const { data, error } = await supabase
      .from('live_creatives')
      .select('ad_id, ad_name')
      .eq('platform', 'meta')
      .order('ad_id', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    const batch = (data || []) as StoredAd[];
    for (const row of batch) {
      const adId = String(row.ad_id || '').trim();
      if (!adId || ads.has(adId)) continue;
      ads.set(adId, { ad_id: adId, ad_name: row.ad_name || null });
    }
    if (batch.length < PAGE) break;
    from += PAGE;
  }
  return Array.from(ads.values());
}

async function readAds(
  ids: string[],
  fields: string[],
  token: string,
  graph: Graph,
): Promise<{ body: Record<string, unknown>; fields: string[] }> {
  let current = fields.slice();
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const url = `${graphBase()}/?ids=${ids.map((id) => encodeURIComponent(id)).join(',')}&fields=${current.map((field) => encodeURIComponent(field)).join(',')}`;
    try {
      const body = asRecord(await graph(url, token)) || {};
      return { body, fields: current };
    } catch (error) {
      const message = scrubSecret(error instanceof Error ? error.message : 'Meta request failed', token);
      const rejected = rejectedCreativeField(message);
      const next = rejected ? dropCreativeField(current, rejected) : current;
      if (!rejected || next.length === current.length) throw new Error(message);
      current = next;
    }
  }
  throw new Error('Meta creative fields were rejected');
}

export async function backfillPartnershipAds(input: {
  supabase: PartnershipSupabase;
  token: string;
  graph: Graph;
}): Promise<PartnershipBackfillResult> {
  const ads = await storedAds(input.supabase);
  const columns = new Map<string, PartnershipColumns>();
  let fields = AD_FIELDS.slice();
  for (let index = 0; index < ads.length; index += CHUNK) {
    const chunk = ads.slice(index, index + CHUNK);
    const read = await readAds(chunk.map((ad) => ad.ad_id), fields, input.token, input.graph);
    fields = read.fields;
    const igIds: string[] = [];
    const signals = chunk.map((ad) => {
      const node = asRecord(read.body[ad.ad_id]);
      const creative = asRecord(node?.creative);
      const name = typeof node?.name === 'string' ? node.name : ad.ad_name;
      const signal = partnershipFromCreative(creative, name);
      if (signal.creatorIgUserId) igIds.push(signal.creatorIgUserId);
      return { ad, signal };
    });
    const usernames = await lookupInstagramUsernames(igIds, input.graph, input.token);
    for (const item of signals) {
      const username = item.signal.creatorIgUserId ? usernames.get(item.signal.creatorIgUserId) ?? null : null;
      columns.set(item.ad.ad_id, partnershipColumns(item.signal, username));
    }
  }

  const groups = new Map<string, { patch: PartnershipColumns; adIds: string[] }>();
  for (const [adId, patch] of Array.from(columns.entries())) {
    const key = JSON.stringify(patch);
    const group = groups.get(key) || { patch, adIds: [] as string[] };
    group.adIds.push(adId);
    groups.set(key, group);
  }

  let updated = 0;
  let partnerships = 0;
  let handlesFromName = 0;
  for (const group of Array.from(groups.values())) {
    if (group.patch.is_partnership_ad) partnerships += group.adIds.length;
    if (group.patch.creator_handle_source === 'ad_name') handlesFromName += group.adIds.length;
    for (let index = 0; index < group.adIds.length; index += 100) {
      const adIds = group.adIds.slice(index, index + 100);
      const { error } = await input.supabase
        .from('live_creatives')
        .update(group.patch)
        .in('ad_id', adIds);
      if (error) throw new Error(error.message);
      updated += adIds.length;
    }
  }

  return { ads: ads.length, updated, partnerships, handlesFromName };
}
