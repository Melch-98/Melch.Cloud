import { humanizeProductLabel, reportProductLabel } from '@/lib/brand-report/classify';
import type { CreativeMeta, SubmissionMeta } from '@/lib/brand-report/types';

export interface CatalogProduct {
  title: string;
  handle: string;
}

export type ProductSource = 'manual' | 'submission' | 'ad_name' | 'live_creative' | 'landing' | 'unknown';

export interface ResolvedShare {
  key: string;
  label: string;
  weight: number;
}

export interface ResolvedAdProduct {
  key: string;
  label: string;
  realProduct: boolean;
  source: ProductSource;
  confidence: 'high' | 'medium' | 'low';
  shares: ResolvedShare[];
  evidence: string;
}

/**
 * Product attribution order, strongest first:
 * 1. Manual override on live_creatives (manual_product_*).
 * 2. Matched Melch submission product_name, via submissions.meta_ad_ids.
 * 3. Product tokens in the ad name, matched to this brand's shopify_products catalog.
 * 4. live_creatives product, when the stored kind is a real product.
 * 5. Landing page, labeled as a landing page.
 * 6. Unknown.
 *
 * Multi-product ads split spend, purchases, and purchase value evenly across
 * the products named in the ad. The spend floor for cheapest-by-product is
 * applied to the ad's full spend before that split.
 */
export const PRODUCT_RESOLVER_ORDER = [
  'manual override',
  'submission product_name',
  'ad-name tokens matched to the Shopify catalog',
  'live creative product',
  'landing page',
] as const;

const TOKEN_ALIASES: Record<string, string> = {
  eyedreamcollagentape: 'eye-dream-collagen-tape',
  foreheadhalofacetape: 'collagen-forehead-tape',
  tallowtan: 'tallow-tan',
  thehairoil: 'the-hair-oil',
  fortheface: 'for-the-face',
  cowlickhairstylingbalm: 'cowlick-hair-styling-balm',
  thescalpmask: 'the-scalp-mask',
};

export function compactProductToken(value: string): string {
  return value
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

export function adProductTokens(adName: string, catalog: CatalogProduct[] = []): string[] {
  const parts = (adName || '').split('_').map((part) => part.trim()).filter(Boolean);
  const indexed = catalogIndex(catalog);
  const firstIsProduct = parts[0] ? Boolean(findCatalogMatch(parts[0], indexed)) : false;
  const rest = parts.length > 1 && !firstIsProduct ? parts.slice(1) : parts;
  return rest.filter((part) => !/^\d{6,8}$/.test(part) && !/^trybe=/i.test(part) && !/^(copy|ugc|video|static|mixing)$/i.test(part));
}

function isSubsequence(needle: string, haystack: string): boolean {
  let index = 0;
  for (const char of haystack) {
    if (char === needle[index]) index += 1;
    if (index === needle.length) return true;
  }
  return false;
}

function tokenWords(value: string): string[] {
  return value
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 2 && !['the', 'and', 'for', 'with'].includes(word));
}

function catalogIndex(catalog: CatalogProduct[]): Array<CatalogProduct & { compactTitle: string; compactHandle: string }> {
  return catalog.map((product) => ({
    ...product,
    compactTitle: compactProductToken(product.title),
    compactHandle: compactProductToken(product.handle),
  }));
}

function findCatalogMatch(
  token: string,
  catalog: ReturnType<typeof catalogIndex>,
): CatalogProduct | null {
  const compact = compactProductToken(token);
  if (!compact) return null;
  const alias = TOKEN_ALIASES[compact];
  if (alias) {
    const aliased = catalog.find((product) => product.handle === alias || product.compactHandle === compactProductToken(alias));
    if (aliased) return aliased;
  }
  const exact = catalog.filter((product) => product.compactTitle === compact || product.compactHandle === compact);
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) {
    return [...exact].sort((a, b) => a.title.length - b.title.length)[0];
  }
  if (compact.length < 6) return null;
  const contained = catalog.filter((product) => {
    if (compact.includes(product.compactTitle) && product.compactTitle.length >= 6) return true;
    return product.compactTitle.includes(compact) && compact.length >= product.compactTitle.length * 0.85;
  });
  if (contained.length > 0) {
    return [...contained].sort((a, b) => b.compactTitle.length - a.compactTitle.length)[0];
  }
  if (compact.length >= 10) {
    const subsequence = catalog.filter((product) => isSubsequence(compact, product.compactTitle) && compact.length >= product.compactTitle.length * 0.75);
    if (subsequence.length > 0) {
      return [...subsequence].sort((a, b) => a.compactTitle.length - b.compactTitle.length)[0];
    }
  }
  const words = tokenWords(token);
  if (words.length < 2) return null;
  const subset = catalog.filter((product) => {
    const titleWords = tokenWords(product.title);
    const titleSet = new Set(titleWords);
    return words.length >= titleWords.length && words.every((word) => titleSet.has(word) || product.compactTitle.includes(word));
  });
  if (subset.length === 0) return null;
  return [...subset].sort((a, b) => tokenWords(a.title).length - tokenWords(b.title).length)[0];
}

function productsNamedInAd(adName: string, catalog: CatalogProduct[]): CatalogProduct[] {
  const hay = compactProductToken(adName);
  const adWords = new Set(tokenWords(adName));
  const hits = catalog.filter((product) => {
    const compact = compactProductToken(product.title);
    if (compact.length >= 8 && hay.includes(compact)) return true;
    const words = tokenWords(product.title);
    return words.length >= 2 && words.every((word) => adWords.has(word));
  });
  return hits.filter((product) => !hits.some((other) => other.handle !== product.handle && compactProductToken(other.title).includes(compactProductToken(product.title)) && compactProductToken(other.title).length > compactProductToken(product.title).length));
}

function sharesFromProducts(products: CatalogProduct[]): ResolvedShare[] {
  const unique: CatalogProduct[] = [];
  for (const product of products) {
    if (!unique.some((item) => item.handle === product.handle)) unique.push(product);
  }
  const specific = unique.filter((product) => !unique.some((other) => {
    if (other.handle === product.handle) return false;
    const longer = compactProductToken(other.title);
    const shorter = compactProductToken(product.title);
    return longer.length > shorter.length && longer.includes(shorter);
  }));
  unique.length = 0;
  unique.push(...specific);
  const weight = unique.length > 0 ? 1 / unique.length : 1;
  return unique.map((product) => ({
    key: `product:${product.handle}`,
    label: humanizeProductLabel(product.title),
    weight,
  }));
}

function landingResolution(creative: CreativeMeta | null): ResolvedAdProduct | null {
  if (!creative) return null;
  const labeled = reportProductLabel({
    productKind: creative.productKind,
    productKey: creative.productKey,
    productLabel: creative.productLabel,
  });
  if (labeled.label === 'Unknown') return null;
  if (labeled.realProduct) {
    return {
      key: labeled.key.startsWith('product:') ? labeled.key : `product:${labeled.key}`,
      label: labeled.label,
      realProduct: true,
      source: 'live_creative',
      confidence: 'medium',
      shares: [{ key: labeled.key.startsWith('product:') ? labeled.key : `product:${labeled.key}`, label: labeled.label, weight: 1 }],
      evidence: `live creative product ${labeled.label}`,
    };
  }
  const label = labeled.label.toLowerCase().includes('landing page') ? labeled.label : `${labeled.label} landing page`;
  return {
    key: `landing:${labeled.key}`,
    label,
    realProduct: false,
    source: 'landing',
    confidence: 'low',
    shares: [{ key: `landing:${labeled.key}`, label, weight: 1 }],
    evidence: `landing page ${labeled.label}`,
  };
}

export function resolveAdProduct(input: {
  adId: string;
  adName: string;
  creative?: CreativeMeta | null;
  submission?: SubmissionMeta | null;
  catalog: CatalogProduct[];
}): ResolvedAdProduct {
  const creative = input.creative || null;
  const manualLabel = (creative?.manualProductLabel || '').trim();
  if (manualLabel || (creative?.manualProductKey || '').trim()) {
    const label = humanizeProductLabel(manualLabel || creative?.manualProductKey || 'Product');
    const key = (creative?.manualProductKey || '').trim() || `product:${compactProductToken(label)}`;
    return {
      key,
      label,
      realProduct: true,
      source: 'manual',
      confidence: 'high',
      shares: [{ key, label, weight: 1 }],
      evidence: 'manual product override',
    };
  }

  const submissionName = (input.submission?.productName || '').trim();
  const submissionMatched = Boolean(input.submission?.metaAdIds?.includes(input.adId));
  if (submissionName && submissionMatched) {
    const catalog = catalogIndex(input.catalog);
    const matched = findCatalogMatch(submissionName, catalog);
    const landingLike = /^(other:|collection:|landing page:|homepage$|shop all$)/i.test(submissionName);
    const labeled = landingLike
      ? reportProductLabel({ productKind: null, productKey: null, productLabel: submissionName })
      : null;
    const label = matched
      ? humanizeProductLabel(matched.title)
      : labeled
        ? (labeled.realProduct || labeled.label.toLowerCase().includes('landing page') ? labeled.label : `${labeled.label} landing page`)
        : humanizeProductLabel(submissionName);
    const key = matched ? `product:${matched.handle}` : labeled && !labeled.realProduct ? `landing:${labeled.key}` : `product:${compactProductToken(label)}`;
    return {
      key,
      label,
      realProduct: Boolean(matched) || !landingLike,
      source: 'submission',
      confidence: 'high',
      shares: [{ key, label, weight: 1 }],
      evidence: `submission product ${submissionName}`,
    };
  }

  const catalog = catalogIndex(input.catalog);
  const named = [
    ...adProductTokens(input.adName, input.catalog)
      .map((token) => findCatalogMatch(token, catalog))
      .filter((product): product is CatalogProduct => Boolean(product)),
    ...productsNamedInAd(input.adName, input.catalog),
  ];
  if (named.length > 0) {
    const shares = sharesFromProducts(named);
    const primary = shares[0];
    return {
      key: primary.key,
      label: shares.length === 1 ? primary.label : shares.map((share) => share.label).join(' + '),
      realProduct: true,
      source: 'ad_name',
      confidence: shares.length === 1 ? 'high' : 'medium',
      shares,
      evidence: shares.length === 1
        ? `ad name matched ${primary.label}`
        : `ad name matched ${shares.map((share) => share.label).join(', ')}; spend split evenly`,
    };
  }

  if (creative?.productKind === 'product' && (creative.productLabel || creative.productKey)) {
    const matched = findCatalogMatch(creative.productLabel || creative.productKey || '', catalog);
    if (matched) {
      const label = humanizeProductLabel(matched.title);
      const key = `product:${matched.handle}`;
      return {
        key,
        label,
        realProduct: true,
        source: 'live_creative',
        confidence: 'medium',
        shares: [{ key, label, weight: 1 }],
        evidence: `live creative product ${label}`,
      };
    }
    const live = landingResolution(creative);
    if (live?.realProduct) return live;
  }

  const landing = landingResolution(creative);
  if (landing) return landing;

  return {
    key: 'unspecified',
    label: 'Unknown',
    realProduct: false,
    source: 'unknown',
    confidence: 'low',
    shares: [{ key: 'unspecified', label: 'Unknown', weight: 1 }],
    evidence: 'no manual override, submission product, ad-name catalog match, or landing page',
  };
}
