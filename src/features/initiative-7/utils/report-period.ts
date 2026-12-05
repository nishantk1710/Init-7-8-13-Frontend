// The Reports page's quarters: which saved reports it lists, and the report quarter a day falls in.
//
// Reports are quarterly only ("Q4 2026"). An older saved report under any other label (a month such as "Oct 2026",
// from before monthly reports were removed) is not listed.

import { landingQuarters } from "@/features/initiative-7/utils/quarterly-snapshot"

/** "Q4 2026" is a report quarter; anything else ("Oct 2026") is not. */
export function isQuarterLabel(label: string): boolean {
  return /^Q[1-4]\s+\d{4}$/.test(label.trim())
}

/** The labels the landing grid shows, newest first: every generated quarter plus the Q2 snapshot, which is always
 * offered. A report appears as soon as it is generated. */
export function landingReports(generated: string[]): string[] {
  return landingQuarters(generated.filter(isQuarterLabel))
}

/**
 * The report quarter a day falls in, on the I07 PIPELINE CYCLE (the backend's `reporting/period.py`), not the calendar:
 * each quarter runs from one quarterly run date to the day before the next, starting in December.
 *
 *   Q1 <Y> = 1 Dec <Y-1> - end Feb <Y>, Q2 = 1 Mar - 31 May, Q3 = 1 Jun - 31 Aug, Q4 = 1 Sep - 30 Nov
 *
 * so 5 Dec 2026 is in Q1 2027 (the run of 1 December 2026).
 */
export function quarterOf(day: Date): { quarter: number; year: number } {
  const month = day.getMonth() + 1
  if (month === 12) return { quarter: 1, year: day.getFullYear() + 1 }
  return { quarter: Math.floor(month / 3) + 1, year: day.getFullYear() }
}

/** The quarter `day` falls in and the ones before it, newest first: ["Q1 2027", "Q4 2026", ...]. */
export function recentQuarters(day: Date, count: number): string[] {
  let { quarter, year } = quarterOf(day)
  const out: string[] = []
  for (let i = 0; i < count; i++) {
    out.push(`Q${quarter} ${year}`)
    quarter -= 1
    if (quarter < 1) {
      quarter = 4
      year -= 1
    }
  }
  return out
}
