// The Reports page's quarters: which saved reports it lists, and the report quarter a day falls in.
//
// Reports are quarterly only ("Q4 2026"). An older saved report under any other label (a month such as "Oct 2026",
// from before monthly reports were removed) is not listed.

import { landingQuarters } from "@/features/initiative-7/utils/quarterly-snapshot"
import type { QuarterPeriods } from "@/features/initiative-7/services/i7-api"

/** "Q4 2026" is a report quarter; anything else ("Oct 2026") is not. */
export function isQuarterLabel(label: string): boolean {
  return /^Q[1-4]\s+\d{4}$/.test(label.trim())
}

/** The labels the landing grid shows, newest first: every generated quarter plus the Q2 snapshot, which is always
 * offered. A report appears as soon as it is generated. */
export function landingReports(generated: string[]): string[] {
  return landingQuarters(generated.filter(isQuarterLabel))
}

// Which months a quarter covers is the backend's to say (GET /reports/quarterly/periods, built from its quarterly run
// settings). Nothing here computes a quarter from a date.

/** "Generate Q4 2026 report (1 Sep 2026 – 30 Nov 2026)" when the backend has said which quarter closed last; the
 * generic wording otherwise. The quarter always comes from GET /reports/quarterly/periods -- never computed here. */
export function generateLatestLabel(periods: QuarterPeriods | null): string {
  const latest = periods?.items.find((item) => item.quarter === periods.latestClosed)
  if (!latest) return "Generate latest closed quarter"
  return `Generate ${latest.quarter} report (${formatPeriodDay(latest.periodStart)} – ${formatPeriodDay(latest.periodEnd)})`
}

const MONTH_ABBREVIATIONS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** "2026-09-01" -> "1 Sep 2026", read as a calendar date (no time zone shift). */
function formatPeriodDay(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number)
  return `${day} ${MONTH_ABBREVIATIONS[month - 1]} ${year}`
}
