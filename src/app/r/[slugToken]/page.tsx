import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import ReportView from '@/components/brand-report/ReportView';
import { loadPublicReport } from '@/lib/brand-report/load';
import { REPORT_FONT_VARIABLES } from '@/lib/fonts';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const revalidate = 0;

export async function generateMetadata({ params }: { params: { slugToken: string } }): Promise<Metadata> {
  const loaded = await loadPublicReport({ slugToken: params.slugToken, searchParams: {} });
  if (loaded.status !== 200) {
    return { title: 'Report', robots: { index: false, follow: false } };
  }
  return {
    title: `${loaded.report.brandName} creator report`,
    robots: { index: false, follow: false, nocache: true },
  };
}

export default async function BrandReportPage({
  params,
  searchParams,
}: {
  params: { slugToken: string };
  searchParams: { from?: string; to?: string; range?: string };
}) {
  const loaded = await loadPublicReport({ slugToken: params.slugToken, searchParams });
  if (loaded.status !== 200) notFound();
  return (
    <div className={REPORT_FONT_VARIABLES}>
      <ReportView report={loaded.report} />
    </div>
  );
}
