import { makeFmt } from '@/lib/format';
import type { BrandReport, GroupStats } from '@/lib/brand-report/types';

function money(report: BrandReport, value: number | null | undefined, compact = false): string {
  if (value == null || !Number.isFinite(value)) return 'n/a';
  const fmt = makeFmt(report.currency);
  return compact ? fmt.currency(value) : fmt.currencyFull(value);
}

function pct(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return 'n/a';
  return `${(value * 100).toFixed(2)}%`;
}

function purchasesPhrase(report: BrandReport, spend: number, purchases: number, cpa: number | null): string {
  if (!purchases) return `${money(report, spend, true)} and no purchases`;
  const noun = purchases === 1 ? 'purchase' : 'purchases';
  const fmt = makeFmt(report.currency);
  return `${money(report, spend, true)} at ${money(report, cpa)} per purchase (${fmt.numFull(purchases)} ${noun})`;
}

function roas(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return 'n/a';
  return `${value.toFixed(2)}×`;
}

function wholeMoney(report: BrandReport, value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: report.currency || 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

function count(report: BrandReport, value: number): string {
  return makeFmt(report.currency).numFull(value);
}

function rangeLabel(report: BrandReport): string {
  const from = formatDay(report.range.from);
  const to = formatDay(report.range.to);
  return `${from} to ${to}`;
}

function formatDay(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1)).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function groupLine(report: BrandReport, stats: GroupStats): string {
  if (stats.ads === 0) return `${stats.label} had no ads with spend`;
  if (!stats.purchases) return `${stats.label} spent ${money(report, stats.spend, true)} and recorded no purchases`;
  return `${stats.label} spent ${money(report, stats.spend, true)} at ${money(report, stats.cpa)} per purchase and ${roas(stats.roas)} ROAS`;
}

export function buildSummaries(report: BrandReport): BrandReport['summaries'] {
  if (report.emptyReason) {
    return {
      hero: report.emptyReason,
      split: report.emptyReason,
      months: report.emptyReason,
      leaderboard: report.emptyReason,
      cheapest: report.emptyReason,
    };
  }

  const creatorSpend = report.groups.trybe.spend + report.groups.ugc.spend;
  const creatorShare = report.accountSpend > 0 ? creatorSpend / report.accountSpend : 0;
  const yearNote = report.range.partialYear
    ? ' The year is not finished, so these are year-to-date figures.'
    : '';

  const hero =
    `From ${rangeLabel(report)}, ${report.range.year}, Trybe and in-house or partner UGC together took ` +
    `${money(report, creatorSpend, true)} of ${report.brandName}'s ${money(report, report.accountSpend, true)} Meta spend, ${pct(creatorShare)}. ` +
    `UGC spent ${purchasesPhrase(report, report.groups.ugc.spend, report.groups.ugc.purchases, report.groups.ugc.cpa)} against the account's ${report.accountPurchases ? money(report, report.accountCpa) : 'no account purchases'}, ` +
    `while Trybe creators spent ${purchasesPhrase(report, report.groups.trybe.spend, report.groups.trybe.purchases, report.groups.trybe.cpa)}, ` +
    `${report.groups.trybe.cpa != null && report.accountCpa != null && report.groups.trybe.cpa <= report.accountCpa ? 'at or below' : 'against'} the account. ` +
    `${count(report, report.groups.trybe.winners)} of ${count(report, report.groups.trybe.ads)} Trybe creatives spent ${wholeMoney(report, 500)} or more, against ${count(report, report.groups.ugc.winners)} of ${count(report, report.groups.ugc.ads)} UGC creatives.` +
    yearNote;

  const split =
    `${groupLine(report, report.groups.trybe)}, with a ${pct(report.groups.trybe.outboundCtr)} outbound CTR on ${money(report, report.groups.trybe.spend)}. ` +
    `${groupLine(report, report.groups.ugc)}, with a ${pct(report.groups.ugc.outboundCtr)} outbound CTR on ${money(report, report.groups.ugc.spend)}. ` +
    `${groupLine(report, report.groups.other)}, on ${money(report, report.groups.other.spend)}. ` +
    `${pct(report.groups.trybe.pastFloorShare)} of Trybe creatives spent past ${wholeMoney(report, 500)} against ${pct(report.groups.ugc.pastFloorShare)} for UGC, over ${rangeLabel(report)}.`;

  const months = monthSummary(report);
  const leaderboard = leaderboardSummary(report);
  const cheapest = cheapestSummary(report);
  return { hero, split, months, leaderboard, cheapest };
}

function monthSummary(report: BrandReport): string {
  const withTrybe = report.months.filter((month) => month.trybeSpend > 0);
  if (withTrybe.length === 0) {
    return 'Trybe ads did not spend in this range, so there is no month-by-month Trybe mix to describe.';
  }
  const first = withTrybe[0];
  const peak = [...withTrybe].sort((a, b) => b.trybeSpend - a.trybeSpend)[0];
  const cpas = withTrybe.map((month) => month.trybeCpa).filter((value): value is number => value != null);
  const ugcPeak = [...report.months].sort((a, b) => b.ugcSpend - a.ugcSpend)[0];
  const ugcCheap = [...report.months]
    .filter((month) => month.ugcCpa != null)
    .sort((a, b) => (a.ugcCpa || 0) - (b.ugcCpa || 0))[0];
  const mostAds = [...report.months].sort((a, b) => b.trybeSubmissions - a.trybeSubmissions)[0];
  const parts = [
    `Trybe ads first spent in ${first.label} (${money(report, first.trybeSpend, true)}), and the biggest Trybe month is ${peak.label} at ${money(report, peak.trybeSpend)}.`,
  ];
  if (cpas.length >= 2) {
    parts.push(`Trybe cost per purchase stayed between ${money(report, Math.min(...cpas))} and ${money(report, Math.max(...cpas))} from ${withTrybe[0].label} on.`);
  } else if (cpas.length === 1) {
    parts.push(`Trybe cost per purchase is only available for one month in this range, at ${money(report, cpas[0])}.`);
  } else {
    parts.push('No month had enough Trybe spend to compute a cost per purchase.');
  }
  if (ugcPeak && ugcPeak.ugcSpend > 0) {
    parts.push(`UGC spend peaked in ${ugcPeak.label} at ${money(report, ugcPeak.ugcSpend)}.`);
  }
  if (ugcCheap) {
    parts.push(`UGC's cheapest month with enough spend was ${ugcCheap.label} at ${money(report, ugcCheap.ugcCpa)} per purchase.`);
  }
  if (mostAds && mostAds.trybeSubmissions > 0) {
    parts.push(`${mostAds.label} had the most Trybe ads with spend, ${count(report, mostAds.trybeSubmissions)} of them.`);
  }
  return parts.join(' ');
}

function leaderboardSummary(report: BrandReport): string {
  if (report.leaderboard.length === 0) {
    return 'No Trybe creator spent in this range, so the leaderboard is empty.';
  }
  const top = report.leaderboard[0];
  const topFiveShare = report.leaderboard.slice(0, 5).reduce((sum, row) => sum + row.share, 0);
  const cheaper = report.leaderboard.filter((row) => row.cpa != null && report.accountCpa != null && row.cpa < report.accountCpa);
  const parts = [
    `${top.creatorName} took ${money(report, top.spend)} of Trybe spend, ${pct(top.share)}, ${top.purchases ? `at ${money(report, top.cpa)} per purchase` : 'with no purchases'} against the account's ${report.accountPurchases ? money(report, report.accountCpa) : 'no purchases'}.`,
    otherCpa(report) == null
      ? 'The other Trybe creators recorded no purchases.'
      : `Every other Trybe creator together ran at ${money(report, otherCpa(report))}.`,
    `The top five creators held ${pct(topFiveShare)} of Trybe spend.`,
  ];
  if (cheaper[1]) {
    parts.push(`${cheaper[1].creatorName} (${money(report, cheaper[1].cpa)} per purchase on ${money(report, cheaper[1].spend)}) is among the creators under the account average.`);
  }
  const topProduct = report.products[0];
  const cheapProduct = [...report.products]
    .filter((row) => row.realProduct && row.spend >= 1000 && row.cpa != null)
    .sort((a, b) => (a.cpa || 0) - (b.cpa || 0))[0];
  if (topProduct) {
    const spendLine = topProduct.cpa == null
      ? `${topProduct.productLabel} took ${money(report, topProduct.spend)} of Trybe spend`
      : `${topProduct.productLabel} took ${money(report, topProduct.spend)} of Trybe spend at ${money(report, topProduct.cpa)} per purchase`;
    parts.push(`By destination, ${spendLine}.`);
  }
  if (cheapProduct) {
    parts.push(`${cheapProduct.productLabel} was the cheapest product with ${wholeMoney(report, 1000)} or more of spend at ${money(report, cheapProduct.cpa)} on ${roas(cheapProduct.roas)}.`);
  }
  return parts.join(' ');
}

function otherCpa(report: BrandReport): number | null {
  const rest = report.leaderboard.slice(1);
  const spend = rest.reduce((sum, row) => sum + row.spend, 0);
  const purchases = rest.reduce((sum, row) => sum + row.purchases, 0);
  if (!purchases) return null;
  return spend / purchases;
}

function cheapestSummary(report: BrandReport): string {
  const product = report.cheapest.byProduct[0];
  const format = report.cheapest.byFormat[0];
  const group = report.cheapest.byGroup[0];
  const partnership = report.cheapest.byPartnership[0];
  if (!product && !format && !group && !partnership) {
    return `No ad spent the ${wholeMoney(report, report.cheapest.floor)} floor in this range, so there is no cheapest-purchase ranking.`;
  }
  const parts = [`Among ads that spent at least ${wholeMoney(report, report.cheapest.floor)}:`];
  if (product) parts.push(`${product.label} bought purchases cheapest among real products at ${money(report, product.cpa)}.`);
  if (format) parts.push(`${format.label} was the cheapest known format at ${money(report, format.cpa)}.`);
  if (group) parts.push(`${group.label} was the cheapest creator group at ${money(report, group.cpa)}.`);
  if (partnership) parts.push(`${partnership.label} was cheaper on this split at ${money(report, partnership.cpa)}.`);
  return parts.join(' ');
}
