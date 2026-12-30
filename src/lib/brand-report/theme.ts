import type { ReportFont, ReportTheme } from '@/lib/brand-report/types';

export const DEFAULT_REPORT_THEME: ReportTheme = {
  bg: '#0D0D0D',
  surface: '#1A1A1A',
  text: '#F4F1EA',
  muted: '#A39E94',
  accent: '#C8B89A',
  chartTrybe: '#C8B89A',
  chartUgc: '#8FAF86',
  chartOther: '#8B7550',
  good: '#8FAF86',
  bad: '#E0A15A',
  displayFont: 'poppins',
};

export const REPORT_FONTS: ReportFont[] = ['poppins', 'inter', 'playfair', 'dm-sans', 'source-serif'];

const HEX = /^#[0-9A-Fa-f]{6}$/;

export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX.test(value);
}

export function isReportFont(value: unknown): value is ReportFont {
  return typeof value === 'string' && (REPORT_FONTS as string[]).includes(value);
}

export interface ThemeColumns {
  report_bg?: string | null;
  report_surface?: string | null;
  report_text?: string | null;
  report_muted?: string | null;
  report_accent?: string | null;
  report_chart_trybe?: string | null;
  report_chart_ugc?: string | null;
  report_chart_other?: string | null;
  report_good?: string | null;
  report_bad?: string | null;
  report_display_font?: string | null;
}

function pick(value: string | null | undefined, fallback: string): string {
  return isHexColor(value) ? value.toUpperCase() : fallback;
}

export function themeFromBrand(row: ThemeColumns | null | undefined): ReportTheme {
  const font = row?.report_display_font;
  return {
    bg: pick(row?.report_bg, DEFAULT_REPORT_THEME.bg),
    surface: pick(row?.report_surface, DEFAULT_REPORT_THEME.surface),
    text: pick(row?.report_text, DEFAULT_REPORT_THEME.text),
    muted: pick(row?.report_muted, DEFAULT_REPORT_THEME.muted),
    accent: pick(row?.report_accent, DEFAULT_REPORT_THEME.accent),
    chartTrybe: pick(row?.report_chart_trybe, DEFAULT_REPORT_THEME.chartTrybe),
    chartUgc: pick(row?.report_chart_ugc, DEFAULT_REPORT_THEME.chartUgc),
    chartOther: pick(row?.report_chart_other, DEFAULT_REPORT_THEME.chartOther),
    good: pick(row?.report_good, DEFAULT_REPORT_THEME.good),
    bad: pick(row?.report_bad, DEFAULT_REPORT_THEME.bad),
    displayFont: isReportFont(font) ? font : DEFAULT_REPORT_THEME.displayFont,
  };
}

export function themeColumnsFromInput(input: Record<string, unknown>): ThemeColumns | { error: string } {
  const out: ThemeColumns = {};
  const map: Array<[keyof ThemeColumns, string]> = [
    ['report_bg', 'bg'],
    ['report_surface', 'surface'],
    ['report_text', 'text'],
    ['report_muted', 'muted'],
    ['report_accent', 'accent'],
    ['report_chart_trybe', 'chartTrybe'],
    ['report_chart_ugc', 'chartUgc'],
    ['report_chart_other', 'chartOther'],
    ['report_good', 'good'],
    ['report_bad', 'bad'],
  ];
  for (const [column, key] of map) {
    if (!(key in input) && !(column in input)) continue;
    const raw = input[key] ?? input[column];
    if (raw == null || raw === '') {
      out[column] = null;
      continue;
    }
    if (!isHexColor(raw)) return { error: `${key} must be a #RRGGBB color` };
    out[column] = String(raw).toUpperCase();
  }
  if ('displayFont' in input || 'report_display_font' in input) {
    const raw = input.displayFont ?? input.report_display_font;
    if (raw == null || raw === '') out.report_display_font = null;
    else if (!isReportFont(raw)) return { error: 'displayFont is not one of the allowed fonts' };
    else out.report_display_font = raw;
  }
  return out;
}

const REPORT_INTER = 'var(--font-report-inter), ui-sans-serif, system-ui, sans-serif';
const REPORT_POPPINS = 'var(--font-report-poppins), ui-sans-serif, system-ui, sans-serif';
const REPORT_DM_SANS = 'var(--font-report-dm-sans), ui-sans-serif, system-ui, sans-serif';

export function fontStack(font: ReportFont): { display: string; body: string } {
  if (font === 'inter') return { display: REPORT_INTER, body: REPORT_INTER };
  if (font === 'playfair') return { display: 'var(--font-report-playfair), Georgia, serif', body: REPORT_INTER };
  if (font === 'dm-sans') return { display: REPORT_DM_SANS, body: REPORT_DM_SANS };
  if (font === 'source-serif') return { display: 'var(--font-report-source-serif), Georgia, serif', body: REPORT_INTER };
  return { display: REPORT_POPPINS, body: REPORT_INTER };
}
