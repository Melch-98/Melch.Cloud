import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { DM_Sans, Inter, Playfair_Display, Poppins, Source_Serif_4 } from 'next/font/google';
import ReportView from '@/components/brand-report/ReportView';
import { loadPublicReport } from '@/lib/brand-report/load';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const revalidate = 0;

const poppins = Poppins({ subsets: ['latin'], weight: ['400', '500', '600', '700'], display: 'swap' });
const inter = Inter({ subsets: ['latin'], weight: ['400', '500', '600', '700'], display: 'swap' });
const playfair = Playfair_Display({ subsets: ['latin'], weight: ['400', '600', '700'], display: 'swap' });
const dmSans = DM_Sans({ subsets: ['latin'], weight: ['400', '500', '600', '700'], display: 'swap' });
const sourceSerif = Source_Serif_4({ subsets: ['latin'], weight: ['400', '600', '700'], display: 'swap' });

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
  const font = loaded.report.theme.displayFont;
  const className =
    font === 'playfair' ? playfair.className
      : font === 'dm-sans' ? dmSans.className
        : font === 'source-serif' ? sourceSerif.className
          : font === 'inter' ? inter.className
            : poppins.className;
  return (
    <div className={className}>
      <ReportView report={loaded.report} />
    </div>
  );
}
