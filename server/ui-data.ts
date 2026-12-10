import type { Report } from '$lib/types';
import { getAllReportSummaries } from './report-meta';

export const getSlugs = () => getAllReportSummaries().map(report => report.slug);
export const getReportCount = () => getAllReportSummaries().length;

export async function getReport(slug: string): Promise<Report | undefined> {
  const initial = (globalThis as typeof globalThis & { __hema?: { initialReport?: Report } }).__hema?.initialReport;
  if (initial?.slug === slug) return initial;
  const response = await fetch('/api/reports/' + encodeURIComponent(slug));
  if (!response.ok) return undefined;
  return response.json();
}
