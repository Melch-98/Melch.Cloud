import { notFound } from 'next/navigation';
import BrandReportSettings from '@/components/team/BrandReportSettings';
import { fixtureEnabled } from '@/lib/brand-report/load';
import { FIXTURE_TEAM } from '@/lib/brand-report/fixture';
import { DEFAULT_REPORT_THEME } from '@/lib/brand-report/theme';

export const dynamic = 'force-dynamic';

export default function FixtureTeamPage() {
  if (!fixtureEnabled()) notFound();
  return (
    <div className="min-h-screen bg-[#0D0D0D] px-6 py-8 text-white">
      <p className="mb-4 text-xs uppercase tracking-[0.16em] text-[#C8B89A]">Fixture of the /team report controls. Not a live admin session.</p>
      <div className="space-y-6">
        <section className="rounded-xl border border-white/10 p-4">
          <h2 className="mb-3 text-lg">{FIXTURE_TEAM.mintier.name}</h2>
          <BrandReportSettings
            brandId="fixture-mintier"
            brandName={FIXTURE_TEAM.mintier.name}
            fixture={{
              path: FIXTURE_TEAM.mintier.path,
              enabled: true,
              theme: FIXTURE_TEAM.mintier.theme,
            }}
          />
        </section>
        <section className="rounded-xl border border-white/10 p-4">
          <h2 className="mb-3 text-lg">{FIXTURE_TEAM.harbor.name}</h2>
          <BrandReportSettings
            brandId="fixture-harbor"
            brandName={FIXTURE_TEAM.harbor.name}
            fixture={{
              path: FIXTURE_TEAM.harbor.path,
              enabled: true,
              theme: FIXTURE_TEAM.harbor.theme || DEFAULT_REPORT_THEME,
            }}
          />
        </section>
      </div>
    </div>
  );
}
