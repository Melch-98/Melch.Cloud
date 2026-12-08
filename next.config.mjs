import { withSentryConfig } from '@sentry/nextjs';
import { securityHeaders } from './src/lib/security-headers.mjs';

/** @type {import('next').NextConfig} */
const nextConfig = {
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  async redirects() {
    // Retired pages. Old bookmarks land on the dashboard.
    return [
      { source: '/analytics/efficiency', destination: '/dashboard', permanent: true },
      { source: '/analytics/ltv-cohorts', destination: '/dashboard', permanent: true },
      { source: '/analytics/forecast', destination: '/dashboard', permanent: true },
      { source: '/analytics/creative-matrix', destination: '/dashboard', permanent: true },
      { source: '/analytics/ad-perspective', destination: '/dashboard', permanent: true },
      { source: '/calendar', destination: '/dashboard', permanent: true },
      { source: '/analytics/bfcm-pacing', destination: '/dashboard', permanent: true },
      { source: '/analytics/daily-pnl', destination: '/dashboard', permanent: true },
      { source: '/analytics/geo-performance', destination: '/dashboard', permanent: true },
      { source: '/analytics/landing-pages', destination: '/dashboard', permanent: true },
      { source: '/app', destination: '/dashboard', permanent: true },
      { source: '/ad-lab', destination: '/dashboard', permanent: true },
      { source: '/copy-templates', destination: '/dashboard', permanent: true },
      { source: '/app/:path*', destination: '/dashboard', permanent: true },
      { source: '/api/bfcm-pacing', destination: '/dashboard', permanent: true },
      { source: '/api/bfcm-goals', destination: '/dashboard', permanent: true },
      { source: '/api/bfcm-hour-notes', destination: '/dashboard', permanent: true },
      { source: '/api/geo-performance', destination: '/dashboard', permanent: true },
      { source: '/api/landing-pages', destination: '/dashboard', permanent: true },
      { source: '/api/shopify-sync', destination: '/dashboard', permanent: true },
      { source: '/api/triplewhale-sync', destination: '/dashboard', permanent: true },
      { source: '/api/sync-products', destination: '/dashboard', permanent: true },
      { source: '/api/pnl-settings', destination: '/dashboard', permanent: true },
      { source: '/api/cron/shopify-orders', destination: '/dashboard', permanent: true },
      { source: '/api/admin/shopify-order-backfill', destination: '/dashboard', permanent: true },
      { source: '/api/admin/shopify-scopes', destination: '/dashboard', permanent: true },
      { source: '/api/admin/shopify-webhooks', destination: '/dashboard', permanent: true },
      { source: '/api/admin/rebuild-daily-pnl', destination: '/dashboard', permanent: true },
      { source: '/api/shopify/:path*', destination: '/dashboard', permanent: true },
    ];
  },
  async headers() {
    return securityHeaders();
  },
};

export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  silent: !process.env.CI,
  widenClientFileUpload: true,
  reactComponentAnnotation: { enabled: true },
  hideSourceMaps: true,
  disableLogger: true,
  automaticVercelMonitors: true,
});
