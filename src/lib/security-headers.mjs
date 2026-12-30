const SHARED_SECURITY_HEADERS = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
];

const FRAME_DENY_HEADERS = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
];

export function securityHeaders() {
  return [
    {
      source: '/:path*',
      headers: [...SHARED_SECURITY_HEADERS, ...FRAME_DENY_HEADERS],
    },
    {
      source: '/',
      headers: [...SHARED_SECURITY_HEADERS, ...FRAME_DENY_HEADERS],
    },
    {
      source: '/r/:path*',
      headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' }],
    },
  ];
}
