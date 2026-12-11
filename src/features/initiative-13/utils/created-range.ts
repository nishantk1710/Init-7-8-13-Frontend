/**
 * The Ledger tabs' created-date range (10 Dec 2026): `?createdFrom=` /
 * `?createdTo=`, both `YYYY-MM-DD` and both days included.
 *
 * What "created" means is the backend's, per tab: RESB-CRDAT on Reservations;
 * on Procurement lines the PR's date (EBAN-BADAT), or the PO's (EKKO-AEDAT)
 * for a PO raised without a PR.
 */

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

/** Today in South Africa, as `YYYY-MM-DD` -- the day the users' "today" is. */
export function saToday(now: Date = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone: "Africa/Johannesburg" })
}

function shift(day: string, days: number): string {
  const at = new Date(`${day}T00:00:00Z`)
  at.setUTCDate(at.getUTCDate() + days)
  return at.toISOString().slice(0, 10)
}

export const QUICK_RANGES = ["last7", "last30", "thisMonth"] as const
export type QuickRange = (typeof QUICK_RANGES)[number]

export const QUICK_RANGE_LABEL: Record<QuickRange, string> = {
  last7: "Last 7 days",
  last30: "Last 30 days",
  thisMonth: "This month",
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
