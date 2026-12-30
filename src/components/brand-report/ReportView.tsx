import ReportCharts from '@/components/brand-report/ReportCharts';
import ReportThumb from '@/components/brand-report/ReportThumb';
import { makeFmt } from '@/lib/format';
import { fontStack } from '@/lib/brand-report/theme';
import type { BrandReport, CheapRow, GroupStats } from '@/lib/brand-report/types';

function dayLabel(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1)).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export default function ReportView({ report }: { report: BrandReport }) {
  const theme = report.theme;
  const fonts = fontStack(theme.displayFont);
  const fmt = makeFmt(report.currency);
  const money = (value: number | null | undefined, compact = false) => {
    if (value == null || !Number.isFinite(value)) return 'n/a';
    return compact ? fmt.currency(value) : fmt.currencyFull(value);
  };
  const pct = (value: number | null | undefined) => (value == null ? 'n/a' : `${(value * 100).toFixed(2)}%`);
  const count = (value: number, one: string, many: string) => `${fmt.numFull(value)} ${value === 1 ? one : many}`;
  const roas = (value: number | null | undefined) => (value == null ? 'n/a' : `${value.toFixed(2)}×`);
  const whole = (value: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: report.currency || 'USD', maximumFractionDigits: 0 }).format(value);

  return (
    <div
      className="min-h-screen"
      style={{ background: theme.bg, color: theme.text, fontFamily: fonts.body }}
    >
      <div className="mx-auto max-w-6xl px-5 py-8 sm:px-8">
        {report.fixture ? (
          <p className="mb-4 rounded-lg px-3 py-2 text-xs" style={{ background: `${theme.accent}22`, color: theme.accent }}>
            Fixture data for layout review. These figures are not live Meta results.
          </p>
        ) : null}

        <header className="mb-10 flex flex-col gap-2 text-[11px] uppercase tracking-[0.16em] sm:flex-row sm:items-center sm:justify-between" style={{ color: theme.muted }}>
          <span>{report.brandName} × Melch Media</span>
          <span>{report.range.year} round-up · {dayLabel(report.range.from)} to {dayLabel(report.range.to)}</span>
        </header>

        <p className="mb-3 text-[11px] uppercase tracking-[0.16em]" style={{ color: theme.muted }}>
          {report.brandName} · Meta · UGC, partner and Trybe creatives · {dayLabel(report.range.from)} to {dayLabel(report.range.to)}
        </p>
        <h1 className="max-w-3xl text-4xl font-semibold leading-tight sm:text-6xl" style={{ fontFamily: fonts.display }}>
          {report.range.year} creator content,
          <span className="mt-1 block italic font-normal" style={{ color: theme.accent }}>the full round-up.</span>
        </h1>
        <p className="mt-5 max-w-3xl text-sm leading-6" style={{ color: theme.muted }}>{report.summaries.hero}</p>

        <div className="mt-5 flex flex-wrap gap-2">
          {[
            'Meta attribution: 7-day click only (views off)',
            report.range.partialYear ? `Year to date, through ${dayLabel(report.range.to)}` : `${report.range.year} full year`,
            `${fmt.numFull(report.adsWithSpend)} ads with spend`,
            `Money in ${report.currency}`,
          ].map((pill) => (
            <span key={pill} className="rounded-full border px-3 py-1 text-[10px] uppercase tracking-[0.12em]" style={{ borderColor: `${theme.muted}55`, color: theme.muted }}>
              {pill}
            </span>
          ))}
        </div>

        {report.emptyReason ? (
          <p className="mt-8 rounded-[10px] p-4 text-sm" style={{ background: theme.surface }}>{report.emptyReason}</p>
        ) : null}

        <section className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Kpi theme={theme} value={money(report.groups.trybe.spend + report.groups.ugc.spend, true)} label="Creator-content spend" note={`Trybe + UGC · ${pct((report.groups.trybe.spend + report.groups.ugc.spend) / (report.accountSpend || 1))} of ${money(report.accountSpend, true)} account spend`} />
          <Kpi theme={theme} value={money(report.groups.trybe.spend)} label="Trybe spend" note={`${pct(report.groups.trybe.spendShare)} of account spend · ${count(report.groups.trybe.ads, 'ad', 'ads')}`} />
          <Kpi theme={theme} value={money(report.groups.trybe.cpa)} label="Trybe cost per purchase" note={`vs ${money(report.accountCpa)} for the whole account · ${roas(report.groups.trybe.roas)} ROAS`} />
          <Kpi theme={theme} value={money(report.groups.ugc.cpa)} label="UGC cost per purchase" note={`In-house & partner UGC · ${money(report.groups.ugc.spend, true)} spend · ${roas(report.groups.ugc.roas)} ROAS`} />
          <Kpi theme={theme} value={fmt.numFull(report.trybeCreators)} label="Trybe creators with spend" note={`${count(report.trybeAds, 'Trybe ad', 'Trybe ads')} ran`} />
          <Kpi theme={theme} value={pct(topFiveShare(report))} label="Trybe spend on the top 5 creators" note="Share of all Trybe spend" />
          <Kpi theme={theme} value={`${fmt.numFull(report.groups.trybe.winners)} / ${fmt.numFull(report.groups.trybe.ads)}`} label="Trybe winners" note={`${pct(report.groups.trybe.hitRate)} hit rate · past ${whole(500)}`} />
          <Kpi theme={theme} value={`${fmt.numFull(report.groups.ugc.winners)} / ${fmt.numFull(report.groups.ugc.ads)}`} label="UGC winners" note={`${pct(report.groups.ugc.hitRate)} hit rate · past ${whole(500)}`} />
        </section>

        <Section kicker="01 · The split · Meta, 7-day click only" title="Trybe, UGC and everything else," italic="side by side." theme={theme} fonts={fonts} body={report.summaries.split} />
        <div className="mt-6 grid grid-cols-1 gap-3 lg:grid-cols-3">
          <GroupCard stats={report.groups.trybe} report={report} money={money} pct={pct} roas={roas} note="Trybe: ad name carries trybe=<id>, the tag every launched Trybe submission gets." />
          <GroupCard stats={report.groups.ugc} report={report} money={money} pct={pct} roas={roas} note="In-house & partner UGC: partnership flag, creator handle, submission match, or whitelist / partnership / ugc in the ad name." />
          <GroupCard stats={report.groups.other} report={report} money={money} pct={pct} roas={roas} note="Everything else: statics, designed and brand content, plus ads without a stored creator marker." />
        </div>
        <p className="mt-3 text-xs leading-5" style={{ color: theme.muted }}>{report.footnotes.groups} {report.footnotes.metrics}</p>

        <Section kicker="02 · Month by month" title="How the mix moved" italic="through the year." theme={theme} fonts={fonts} body={report.summaries.months} />
        <div className="mt-6">
          <ReportCharts report={report} />
        </div>
        <p className="mt-3 text-xs leading-5" style={{ color: theme.muted }}>{report.footnotes.months}</p>

        <Section
          kicker={`Trybe · ${fmt.numFull(report.trybeCreators)} creators · ${fmt.numFull(report.trybeAds)} ads · ${dayLabel(report.range.from)} to ${dayLabel(report.range.to)}`}
          title="The Trybe creator leaderboard."
          italic="Who carried the spend."
          theme={theme}
          fonts={fonts}
          body={report.summaries.leaderboard}
        />
        <div className="mt-6 hidden overflow-x-auto rounded-[10px] md:block" style={{ background: theme.surface }}>
          <table className="w-full table-fixed text-left text-sm">
            <colgroup>
              <col className="w-[26%]" />
              <col className="w-[11%]" />
              <col className="w-[9%]" />
              <col className="w-[11%]" />
              <col className="w-[10%]" />
              <col className="w-[8%]" />
              <col className="w-[11%]" />
              <col className="w-[14%]" />
            </colgroup>
            <thead>
              <tr className="text-[10px] uppercase tracking-[0.12em]" style={{ color: theme.muted }}>
                {['Creator · top ad', 'Spend', 'Share of Trybe', 'Per purchase', 'Purchases', 'ROAS', 'Submissions', 'Main product'].map((head) => (
                  <th key={head} className="px-3 py-3 font-medium">{head}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.leaderboard.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-3 py-6 text-sm" style={{ color: theme.muted }}>No Trybe creator spent in this range.</td>
                </tr>
              ) : report.leaderboard.map((row) => (
                <tr key={row.creatorKey} className="border-t" style={{ borderColor: `${theme.muted}22` }}>
                  <td className="px-3 py-3">
                    <div className="flex items-start gap-3">
                      <ReportThumb name={row.creatorName} url={row.thumbnailUrl} accent={theme.accent} />
                      <div className="min-w-0">
                        <p className="truncate font-medium">{row.creatorName}</p>
                        <p className="line-clamp-2 break-all text-xs" style={{ color: theme.muted }}>{row.adName}</p>
                      </div>
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-2 py-3 tabular-nums">{money(row.spend)}</td>
                  <td className="whitespace-nowrap px-2 py-3 tabular-nums">{pct(row.share)}</td>
                  <td className="whitespace-nowrap px-2 py-3 tabular-nums" style={{ color: row.cpa != null && report.accountCpa != null ? (row.cpa <= report.accountCpa ? theme.good : theme.bad) : theme.text }}>
                    {row.purchases ? money(row.cpa) : '—'}
                  </td>
                  <td className="whitespace-nowrap px-2 py-3 tabular-nums">{fmt.numFull(row.purchases)}</td>
                  <td className="whitespace-nowrap px-2 py-3 tabular-nums">{row.purchases ? roas(row.roas) : '—'}</td>
                  <td className="whitespace-nowrap px-2 py-3 tabular-nums">{fmt.numFull(row.submissions)}</td>
                  <td className="px-2 py-3"><span className="line-clamp-2 break-words" title={row.productLabel}>{row.productLabel}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-6 space-y-3 md:hidden">
          {report.leaderboard.length === 0 ? (
            <p className="rounded-[10px] p-4 text-sm" style={{ background: theme.surface, color: theme.muted }}>No Trybe creator spent in this range.</p>
          ) : report.leaderboard.map((row) => (
            <article key={row.creatorKey} className="rounded-[10px] p-4" style={{ background: theme.surface }}>
              <div className="flex items-start gap-3">
                <ReportThumb name={row.creatorName} url={row.thumbnailUrl} accent={theme.accent} />
                <div className="min-w-0">
                  <p className="font-medium">{row.creatorName}</p>
                  <p className="line-clamp-2 break-all text-xs" style={{ color: theme.muted }}>{row.adName}</p>
                </div>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                <Stat label="Spend" value={money(row.spend)} muted={theme.muted} />
                <Stat label="Share of Trybe" value={pct(row.share)} muted={theme.muted} />
                <Stat label="Per purchase" value={row.purchases ? money(row.cpa) : '—'} muted={theme.muted} />
                <Stat label="Purchases" value={fmt.numFull(row.purchases)} muted={theme.muted} />
                <Stat label="ROAS" value={row.purchases ? roas(row.roas) : '—'} muted={theme.muted} />
                <Stat label="Submissions" value={fmt.numFull(row.submissions)} muted={theme.muted} />
              </dl>
              <p className="mt-2 line-clamp-2 text-xs" style={{ color: theme.muted }} title={row.productLabel}>{row.productLabel}</p>
            </article>
          ))}
        </div>
        <p className="mt-3 text-xs leading-5" style={{ color: theme.muted }}>{report.footnotes.leaderboard}</p>

        <p className="mt-10 text-[11px] uppercase tracking-[0.16em]" style={{ color: theme.muted }}>Trybe spend by product</p>
        <div className="mt-4 space-y-4">
          {report.products.length === 0 ? (
            <p className="text-sm" style={{ color: theme.muted }}>No Trybe product spend in this range.</p>
          ) : report.products.map((product) => (
            <div key={product.productKey}>
              <div className="mb-1 flex items-end justify-between gap-3">
                <p className="font-medium">{product.productLabel}</p>
                <p className="text-sm tabular-nums" style={{ color: theme.muted }}>{money(product.spend)} · {pct(product.share)} of Trybe spend</p>
              </div>
              <div className="h-3 overflow-hidden rounded-full" style={{ background: `${theme.muted}22` }}>
                <div className="h-full rounded-full" style={{ width: `${Math.max(4, product.share * 100)}%`, background: theme.accent }} />
              </div>
              <p className="mt-1 text-xs" style={{ color: theme.muted }}>
                {product.purchases
                  ? `${money(product.cpa)} per purchase · ${product.purchaseValue === 0 ? 'purchase value missing' : `${roas(product.roas)} ROAS`} · ${count(product.purchases, 'purchase', 'purchases')} · ${count(product.ads, 'ad', 'ads')}`
                  : `No purchases · ${count(product.ads, 'ad', 'ads')}`}
              </p>
            </div>
          ))}
        </div>

        <Section
          kicker="All ads above the spend floor · ranked by cost per purchase"
          title="Where the cheapest purchases sit,"
          italic="from data we actually store."
          theme={theme}
          fonts={fonts}
          body={report.summaries.cheapest}
        />
        <div className="mt-6 grid grid-cols-1 gap-3 md:grid-cols-2">
          <CheapCard title="By product" rows={report.cheapest.byProduct} theme={theme} money={money} />
          <CheapCard title="By format" rows={report.cheapest.byFormat} theme={theme} money={money} />
          <CheapCard title="By creator group" rows={report.cheapest.byGroup} theme={theme} money={money} />
          <CheapCard title="Partnership vs brand-page" rows={report.cheapest.byPartnership} theme={theme} money={money} />
        </div>
        <p className="mt-3 text-xs leading-5" style={{ color: theme.muted }}>{report.footnotes.cheapest}</p>
      </div>
    </div>
  );
}

function topFiveShare(report: BrandReport): number {
  return report.leaderboard.slice(0, 5).reduce((sum, row) => sum + row.share, 0);
}

function Kpi({ theme, value, label, note }: { theme: BrandReport['theme']; value: string; label: string; note: string }) {
  return (
    <div className="rounded-[10px] p-4" style={{ background: theme.surface }}>
      <p className="text-3xl font-semibold tabular-nums" style={{ fontFamily: 'inherit' }}>{value}</p>
      <p className="mt-2 text-[10px] uppercase tracking-[0.14em]" style={{ color: theme.muted }}>{label}</p>
      <p className="mt-1 text-xs" style={{ color: theme.muted }}>{note}</p>
    </div>
  );
}

function Section({
  kicker, title, italic, theme, fonts, body,
}: {
  kicker: string;
  title: string;
  italic: string;
  theme: BrandReport['theme'];
  fonts: { display: string };
  body: string;
}) {
  return (
    <div className="mt-14">
      <p className="text-[11px] uppercase tracking-[0.16em]" style={{ color: theme.muted }}>{kicker}</p>
      <h2 className="mt-2 text-3xl font-semibold sm:text-4xl" style={{ fontFamily: fonts.display }}>
        {title} <span className="italic font-normal" style={{ color: theme.accent }}>{italic}</span>
      </h2>
      <p className="mt-3 max-w-3xl text-sm leading-6" style={{ color: theme.muted }}>{body}</p>
    </div>
  );
}

function GroupCard({
  stats, report, money, pct, roas, note,
}: {
  stats: GroupStats;
  report: BrandReport;
  money: (value: number | null | undefined, compact?: boolean) => string;
  pct: (value: number | null | undefined) => string;
  roas: (value: number | null | undefined) => string;
  note: string;
}) {
  const theme = report.theme;
  return (
    <div className="rounded-[10px] p-4" style={{ background: theme.surface }}>
      <p className="text-[10px] uppercase tracking-[0.14em]" style={{ color: theme.muted }}>{pct(stats.spendShare)} of spend</p>
      <h3 className="mt-1 text-xl font-semibold">{stats.label}</h3>
      <p className="mt-3 text-3xl font-semibold tabular-nums">{stats.purchases ? money(stats.cpa) : '—'} <span className="text-sm font-normal" style={{ color: theme.muted }}>{stats.purchases ? 'per purchase' : 'no purchases'}</span></p>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full" style={{ background: `${theme.muted}22` }}>
        <div className="h-full" style={{ width: `${Math.max(4, stats.spendShare * 100)}%`, background: stats.group === 'trybe' ? theme.chartTrybe : stats.group === 'ugc' ? theme.chartUgc : theme.chartOther }} />
      </div>
      <dl className="mt-4 grid grid-cols-3 gap-3 text-sm">
        <Stat label="Spend" value={money(stats.spend, true)} muted={theme.muted} />
        <Stat label="ROAS" value={roas(stats.roas)} muted={theme.muted} />
        <Stat label="Purchases" value={new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(stats.purchases)} muted={theme.muted} />
        <Stat label="Outbound CTR" value={pct(stats.outboundCtr)} muted={theme.muted} />
        <Stat label="CPM" value={money(stats.cpm)} muted={theme.muted} />
        <Stat label="Creatives" value={new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(stats.ads)} muted={theme.muted} />
        <Stat label={`Past ${new Intl.NumberFormat('en-US', { style: 'currency', currency: report.currency || 'USD', maximumFractionDigits: 0 }).format(500)}`} value={pct(stats.pastFloorShare)} muted={theme.muted} />
        <Stat label="Winners" value={new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(stats.winners)} muted={theme.muted} />
      </dl>
      <p className="mt-4 text-xs leading-5" style={{ color: theme.muted }}>{note}</p>
    </div>
  );
}

function Stat({ label, value, muted }: { label: string; value: string; muted: string }) {
  return (
    <div>
      <dd className="tabular-nums">{value}</dd>
      <dt className="text-[10px] uppercase tracking-[0.12em]" style={{ color: muted }}>{label}</dt>
    </div>
  );
}

function CheapCard({
  title, rows, theme, money,
}: {
  title: string;
  rows: CheapRow[];
  theme: BrandReport['theme'];
  money: (value: number | null | undefined, compact?: boolean) => string;
}) {
  return (
    <div className="rounded-[10px] p-4" style={{ background: theme.surface }}>
      <p className="text-[10px] uppercase tracking-[0.14em]" style={{ color: theme.muted }}>{title}</p>
      {rows.length === 0 ? (
        <p className="mt-3 text-sm" style={{ color: theme.muted }}>No ads cleared the spend floor in this cut.</p>
      ) : (
        <ol className="mt-3 space-y-2">
          {rows.slice(0, 5).map((row, index) => (
            <li key={row.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 text-sm">
              <span className="min-w-0 break-words" title={row.label}>{index + 1}. {row.label}</span>
              <span className="whitespace-nowrap tabular-nums" style={{ color: theme.muted }}>{money(row.cpa)} · {row.ads === 1 ? '1 ad' : `${new Intl.NumberFormat('en-US').format(row.ads)} ads`}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
