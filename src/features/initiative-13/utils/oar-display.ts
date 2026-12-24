// Display-only bands and phrasing for the OAR screens: which colour a number
// is drawn in, and how a date reads. Nothing here reclassifies a value the
// backend computed -- months of cover, days idle and due dates arrive as they
// are and only their presentation is decided.

import type { Tone } from "@/features/initiative-13/utils/status-labels"
import { formatApiDate } from "@/lib/api/format"
import type { UtilisationLedgerEntry } from "@/lib/api/i13"

/** The semantic tones a pill, bar or card is drawn in. */
export type DisplayTone = "healthy" | "caution" | "urgent" | "primary" | "neutral"

/** The status-labels tones, in the display vocabulary. */
export function displayTone(tone: Tone): DisplayTone {
  switch (tone) {
    case "success":
      return "healthy"
    case "warning":
      return "caution"
    case "danger":
      return "urgent"
    case "info":
      return "primary"
    default:
      return "neutral"
  }
}

// ---------------------------------------------------------------- cover

/** Under 1 month is urgent, 1 to 6 months in between, over 6 months healthy (agreed 22 Oct). */
export const COVER_URGENT_BELOW_MONTHS = 1
export const COVER_HEALTHY_ABOVE_MONTHS = 6
/** Where the cover bar is full. Longer cover draws a full bar. */
export const COVER_BAR_MAX_MONTHS = 12

export const COVER_BANDS: { tone: DisplayTone; label: string }[] = [
  { tone: "urgent", label: "Under 1 month" },
  { tone: "caution", label: "1–6 months" },
  { tone: "healthy", label: "Over 6 months" },
]

export function coverTone(months: number): DisplayTone {
  if (months < COVER_URGENT_BELOW_MONTHS) return "urgent"
  if (months > COVER_HEALTHY_ABOVE_MONTHS) return "healthy"
  return "caution"
}

// ---------------------------------------------------------------- idle

/** Idle this long or longer is drawn red on the non-mover and consumption tables. */
export const LONG_IDLE_DAYS = 150
/** Where the idle bar is full: three years. Longer idles draw a full bar. */
export const IDLE_BAR_MAX_DAYS = 1095

export function isLongIdle(days: number): boolean {
  return days >= LONG_IDLE_DAYS
}

export function idleTone(days: number): DisplayTone {
  return isLongIdle(days) ? "urgent" : "caution"
}

// ---------------------------------------------------------------- shares

/** `count` as a share of `total`, 0..1; 0 for an empty total. */
export function shareOf(count: number, total: number): number {
  return total > 0 ? count / total : 0
}

/** "0.4" rather than "0" for a real but small share; never "100" for 99.6. */
export function formatShare(percent: number): string {
  if (percent === 0 || percent === 100) return String(percent)
  if (percent < 1) return percent.toFixed(1)
  if (percent > 99) return Math.min(percent, 99.9).toFixed(1)
  return String(Math.round(percent))
}

/** `formatShare` of count/total, with the % sign. */
export function percentLabel(count: number, total: number): string {
  return `${formatShare(shareOf(count, total) * 100)}%`
}

// ---------------------------------------------------------------- due dates

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * "in 5 days", "due today", "2 days overdue" -- whole calendar days between
 * the two dates in UTC, so the hint does not flip at a time-of-day boundary.
 */
export function relativeDue(dueAt: string, now: Date = new Date()): { label: string; overdue: boolean } | null {
  const due = new Date(dueAt)
  if (Number.isNaN(due.getTime())) return null
  const dayOf = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
  const days = Math.round((dayOf(due) - dayOf(now)) / DAY_MS)
  const plural = (n: number) => `${n} day${n === 1 ? "" : "s"}`
  if (days === 0) return { label: "due today", overdue: false }
  if (days > 0) return { label: `in ${plural(days)}`, overdue: false }
  return { label: `${plural(-days)} overdue`, overdue: true }
}

// ---------------------------------------------------------------- journey

export type JourneyStep = {
  key: "reservation" | "pr" | "po" | "gr" | "closed"
  label: string
  reached: boolean
  /** The document or date behind the step, or why it is not reached. */
  detail: string
  /** When the step's document was created, formatted; null where SAP has no
   *  date or the step is not a document (8 Dec 2026). */
  date: string | null
  /** Who created the step's document (ERNAM): "Name (ID)" from SAP's user
   *  master, else the ID. The PR and the PO only (8 Dec 2026). Null where
   *  SAP sent no user. */
  by: string | null
}

function docRef(prefix: string, number: string | null, item: string | null): string | null {
  return number ? `${prefix} ${number}${item ? `/${item}` : ""}` : null
}

function dateRange(first: string | null, latest: string | null): string | null {
  if (!first) return null
  return `First ${first}${latest && latest !== first ? `, latest ${latest}` : ""}`
}

/**
 * A PO raised straight, with neither a reservation nor a PR behind it
 * (8 Dec 2026). Common on a new purchase (927 of 2,000 lines sampled on
 * non-prod); never on a line a reservation raised, which always goes
 * through a PR. Its tracker starts at the PO: no PR was ever raised, so
 * "Not linked" would read as a gap.
 */
export function isDirectPo(entry: Pick<UtilisationLedgerEntry, "poNumber" | "prNumber" | "reservationNumber">): boolean {
  return Boolean(entry.poNumber) && !entry.prNumber && !entry.reservationNumber
}

/** A SAP user on one line: "Name (ID)" where SAP names them, else the ID. */
function userText(id?: string | null, name?: string | null): string | null {
  const userId = id?.trim() || null
  const userName = name?.trim() || null
  if (userName) return userId && userId !== userName ? `${userName} (${userId})` : userName
  return userId
}

/**
 * A procurement line's steps, each reached when SAP recorded its document. It
 * ends at goods receipt: SAP records a goods issue against a reservation, never
 * against a PO line. The reservation step leads only when a reservation raised
 * the PR (RESB-BANFN); a stock refill starts at its PR.
 */
export function journeySteps(entry: UtilisationLedgerEntry): JourneyStep[] {
  // The last two entries: the document's creation date -- RESB-CRDAT for
  // the reservation, EBAN-BADAT for the PR, EKKO-AEDAT for the PO -- and who
  // created it, EBAN-ERNAM / EKKO-ERNAM (8 Dec 2026).
  type Row = [JourneyStep["key"], string, string | null, string, string | null | undefined, string | null | undefined]
  const raisedBy: Row[] = entry.reservationNumber
    ? [
        [
          "reservation",
          "Reservation",
          docRef("Rsnum", entry.reservationNumber, entry.reservationItem),
          "Not linked",
          entry.reservationCreatedOn,
          null,
        ],
      ]
    : []
  const directPo = isDirectPo(entry)
  const rows: Row[] = [
    ...raisedBy,
    [
      "pr",
      "PR",
      docRef("PR", entry.prNumber, entry.prItem),
      "Not linked",
      entry.prNumber ? entry.prCreatedOn : null,
      entry.prNumber ? userText(entry.prCreatedBy, entry.prCreatedByName) : null,
    ],
    [
      "po",
      "PO",
      docRef("PO", entry.poNumber, entry.poItem),
      "Not linked",
      entry.poNumber ? entry.poCreatedOn : null,
      entry.poNumber ? userText(entry.poCreatedBy, entry.poCreatedByName) : null,
    ],
    ["gr", "Goods receipt", dateRange(entry.firstGrDate, entry.latestGrDate), "No goods receipt yet", null, null],
  ]
  const steps: JourneyStep[] = rows
    .filter(([key]) => !(directPo && key === "pr"))
    .map(([key, label, detail, missing, created, by]) => ({
      key,
      label,
      reached: detail !== null,
      detail: detail ?? missing,
      date: created ? formatApiDate(created) : null,
      by: by?.trim() || null,
    }))
  // A line SAP closed (EKPO-ELIKZ delivery completed, or LOEKZ) ends there,
  // received or not (user review, 24 Dec 2026): nothing more will come, so
  // the timeline says so instead of waiting on a goods receipt.
  if (entry.procurementStatus === "CLOSED") {
    steps.push({ key: "closed", label: "Closed in SAP", reached: true, detail: closedDetail(entry), date: null, by: null })
  }
  return steps
}

/** "No more will be delivered · 2 of 6 received", or without the count where SAP gave no ordered quantity. */
export function closedDetail(entry: Pick<UtilisationLedgerEntry, "receivedQuantity" | "orderedQuantity" | "unit">): string {
  const unit = entry.unit ? ` ${entry.unit}` : ""
  const received = entry.receivedQuantity ?? 0
  const count =
    entry.orderedQuantity != null
      ? `${received.toLocaleString("en-ZA")} of ${entry.orderedQuantity.toLocaleString("en-ZA")}${unit} received`
      : `${received.toLocaleString("en-ZA")}${unit} received`
  return `No more will be delivered · ${count}`
}

/**
 * Where the line stops: the furthest step reached, and the step after it.
 * `null` once the last step is reached. A gap before the furthest step (a PO
 * with no PR on record) is a linkage gap the stepper shows, not a stop.
 */
export function journeyStop(steps: JourneyStep[]): { after: JourneyStep | null; next: JourneyStep } | null {
  const furthest = steps.findLastIndex((s) => s.reached)
  if (furthest === steps.length - 1) return null
  return { after: furthest >= 0 ? steps[furthest] : null, next: steps[furthest + 1] }
}
