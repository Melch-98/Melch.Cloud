import localFont from 'next/font/local';

/** App UI fonts. Loaded from files in the repo so `next build` does not call Google Fonts. */
export const inter = localFont({
  src: '../app/fonts/inter-latin.woff2',
  weight: '400 700',
  style: 'normal',
  display: 'swap',
  variable: '--font-sans',
});

export const poppins = localFont({
  src: [
    { path: '../app/fonts/poppins-latin-600.woff2', weight: '600', style: 'normal' },
    { path: '../app/fonts/poppins-latin-700.woff2', weight: '700', style: 'normal' },
  ],
  display: 'swap',
  variable: '--font-display',
});

export const jetbrainsMono = localFont({
  src: '../app/fonts/jetbrains-mono-latin.woff2',
  weight: '400 600',
  style: 'normal',
  display: 'swap',
  variable: '--font-mono',
});

/** Creator-report display fonts. The /team choices stay poppins, inter, playfair, dm-sans, and source-serif. */
export const reportPoppins = localFont({
  src: [
    { path: '../app/fonts/poppins-latin-400.woff2', weight: '400', style: 'normal' },
    { path: '../app/fonts/poppins-latin-500.woff2', weight: '500', style: 'normal' },
    { path: '../app/fonts/poppins-latin-600.woff2', weight: '600', style: 'normal' },
    { path: '../app/fonts/poppins-latin-700.woff2', weight: '700', style: 'normal' },
  ],
  display: 'swap',
  variable: '--font-report-poppins',
});

export const reportInter = localFont({
  src: '../app/fonts/inter-latin.woff2',
  weight: '400 700',
  style: 'normal',
  display: 'swap',
  variable: '--font-report-inter',
});

export const reportPlayfair = localFont({
  src: '../app/fonts/playfair-display-latin.woff2',
  weight: '400 700',
  style: 'normal',
  display: 'swap',
  variable: '--font-report-playfair',
});

export const reportDmSans = localFont({
  src: '../app/fonts/dm-sans-latin.woff2',
  weight: '400 700',
  style: 'normal',
  display: 'swap',
  variable: '--font-report-dm-sans',
});

export const reportSourceSerif = localFont({
  src: '../app/fonts/source-serif-4-latin.woff2',
  weight: '400 700',
  style: 'normal',
  display: 'swap',
  variable: '--font-report-source-serif',
});

export const REPORT_FONT_VARIABLES = [
  reportPoppins.variable,
  reportInter.variable,
  reportPlayfair.variable,
  reportDmSans.variable,
  reportSourceSerif.variable,
].join(' ');
