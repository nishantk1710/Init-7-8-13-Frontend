/**
 * The Ledger tabs' created-date range (10 Dec 2026): `?createdFrom=` /
 * `?createdTo=`, both `YYYY-MM-DD` and both days included.
 *
 * What "created" means is the backend's, per tab: RESB-CRDAT on Reservations;
 * on Procurement lines the PR's date (EBAN-BADAT), or the PO's (EKKO-AEDAT)
 * for a PO raised without a PR.
 */

import { formatIsoDateDMY } from "@/lib/utils"

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/

/** A `YYYY-MM-DD` day that exists, else undefined -- a mistyped link filters nothing. */
export function isoDay(value: string | undefined): string | undefined {
  if (!value || !ISO_DAY.test(value)) return undefined
  const parsed = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value ? value : undefined
}

export type CreatedRange = { createdFrom?: string; createdTo?: string }

/**
 * The range to send: valid days only, and the wrong way round put right
 * (the backend answers 422 to a "from" after the "to"; ISO days compare as text).
 */
export function createdRangeQuery(from: string | undefined, to: string | undefined): CreatedRange {
  let createdFrom = isoDay(from)
  let createdTo = isoDay(to)
  if (createdFrom && createdTo && createdFrom > createdTo) [createdFrom, createdTo] = [createdTo, createdFrom]
  return { createdFrom, createdTo }
}

/** The Reservations tab's requirement-date range, sent the same way as the created one. */
export function requiredRangeQuery(
  from: string | undefined,
  to: string | undefined
): { requiredFrom?: string; requiredTo?: string } {
  const { createdFrom, createdTo } = createdRangeQuery(from, to)
  return { requiredFrom: createdFrom, requiredTo: createdTo }
}

/** Today in South Africa, as `YYYY-MM-DD` -- the day the users' "today" is. */
export function saToday(now: Date = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone: "Africa/Johannesburg" })
}

function shift(day: string, days: number): string {
  const at = new Date(`${day}T00:00:00Z`)
  at.setUTCDate(at.getUTCDate() + days)
  return at.toISOString().slice(0, 10)
}

// Last month / this year / last year: the month-and-year picks asked for in the
// user review (Dec 2026) -- older lines are of no use to them.
export const QUICK_RANGES = ["last7", "last30", "thisMonth", "lastMonth", "thisYear", "lastYear"] as const
export type QuickRange = (typeof QUICK_RANGES)[number]

export const QUICK_RANGE_LABEL: Record<QuickRange, string> = {
  last7: "Last 7 days",
  last30: "Last 30 days",
  thisMonth: "This month",
  lastMonth: "Last month",
  thisYear: "This year",
  lastYear: "Last year",
}

/** The last day of a `YYYY-MM` month, as `YYYY-MM-DD`. */
function lastDayOf(month: string): string {
  const [year, number] = month.split("-").map(Number)
  const day = new Date(Date.UTC(year, number, 0)).getUTCDate()
  return `${month}-${String(day).padStart(2, "0")}`
}

/** A `YYYY-MM` month as a whole-month range; undefined for anything else. */
export function monthRange(month: string): Required<CreatedRange> | undefined {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return undefined
  return { createdFrom: `${month}-01`, createdTo: lastDayOf(month) }
}

/** The `YYYY-MM` month a range covers exactly, if it is one whole month -- for the month picker. */
export function monthOf(range: CreatedRange): string | undefined {
  const month = range.createdFrom?.slice(0, 7)
  if (!month) return undefined
  const whole = monthRange(month)
  return whole && whole.createdFrom === range.createdFrom && whole.createdTo === range.createdTo ? month : undefined
}

/** A quick pick as a range ending today (SA): the last 7 or 30 days include today. */
export function quickRange(pick: QuickRange, today: string = saToday()): Required<CreatedRange> {
  switch (pick) {
    case "last7":
      return { createdFrom: shift(today, -6), createdTo: today }
    case "last30":
      return { createdFrom: shift(today, -29), createdTo: today }
    case "thisMonth":
      return { createdFrom: `${today.slice(0, 8)}01`, createdTo: today }
    case "lastMonth": {
      const [year, month] = today.slice(0, 7).split("-").map(Number)
      const previous = month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, "0")}`
      return { createdFrom: `${previous}-01`, createdTo: lastDayOf(previous) }
    }
    case "thisYear":
      return { createdFrom: `${today.slice(0, 4)}-01-01`, createdTo: today }
    case "lastYear": {
      const year = Number(today.slice(0, 4)) - 1
      return { createdFrom: `${year}-01-01`, createdTo: `${year}-12-31` }
    }
  }
}

/** Which quick pick a range is, if it is one -- so the picker shows it as chosen. */
export function quickRangeOf(range: CreatedRange, today: string = saToday()): QuickRange | undefined {
  return QUICK_RANGES.find((pick) => {
    const r = quickRange(pick, today)
    return r.createdFrom === range.createdFrom && r.createdTo === range.createdTo
  })
}

/** The response header saying whether the served data holds created dates at all. */
export const CREATED_DATES_HEADER = "X-I13-Created-Dates"

/** True when a range was asked for and the served data has no created dates yet. */
export function createdDatesMissing(headers: Headers | undefined): boolean {
  return headers?.get(CREATED_DATES_HEADER) === "missing"
}


/** One date range in words: "Created 01/11/2026 – 30/11/2026", or undefined when unset. */
function rangeWords(what: string, from: string | undefined, to: string | undefined): string | undefined {
  if (from && to) return `${what} ${formatIsoDateDMY(from)} – ${formatIsoDateDMY(to)}`
  if (from) return `${what} on or after ${formatIsoDateDMY(from)}`
  if (to) return `${what} up to ${formatIsoDateDMY(to)}`
  return undefined
}

/**
 * The period a Ledger card counts, from its time filters: the created range
 * and, on Reservations, the required-by range (21 Dec 2026: with only
 * Required by set the card said "All dates" while counting one month).
 * Pass `required` only where the tab filters on it.
 */
export function periodText(
  range: { createdFrom?: string; createdTo?: string; requiredFrom?: string; requiredTo?: string },
  created: string,
  required?: string
): string {
  const parts = [
    rangeWords(created, range.createdFrom, range.createdTo),
    required ? rangeWords(required, range.requiredFrom, range.requiredTo) : undefined,
  ].filter((part): part is string => part !== undefined)
  if (parts.length > 0) return `${parts.join(" · ")}.`
  return "All dates in the SAP data, not one period. Use the time-based filter (month and year, or dates) to count a period."
}
