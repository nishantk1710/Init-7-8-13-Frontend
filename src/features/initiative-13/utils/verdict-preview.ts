/**
 * The OAR Verdict on Non-AI reservations (I13), worked out on prod and served
 * by `/api/i13/verdict-preview/*` (backend `app/initiatives/i13/verdict_preview`).
 * Only the Ledger's Reservations tab shows it, and only while the backend's
 * `I13_VERDICT_PREVIEW_ENABLED` is on -- otherwise the routes answer 404 and the
 * tab looks as it always has.
 *
 * Same words as I08's register. The backend judges both the verdict and the
 * saving on what the reservation had to **buy new** -- reserved less the stock
 * and open PO on the day: **We disagree** only where the assistant would have
 * bought less and that much was not used (a saving); **No concern** where the
 * shelf or an open PO covered it, the buying was used anyway, or the assistant
 * would have suggested the same or more. `savingReason` says why, with the numbers.
 *
 * Colour: a saving the assistant would have made is red (money that could
 * have been saved); everything else is green.
 */

export type VerdictOutcome = "AI lower" | "Same" | "AI higher" | "Guide only" | "Not enough history" | "No suggestion"

export type VerdictWord = "We disagree" | "No concern" | "Guide only" | "Not enough to tell"

export const VERDICT_OUTCOMES: VerdictOutcome[] = [
  "AI lower",
  "Same",
  "AI higher",
  "Guide only",
  "Not enough history",
  "No suggestion",
]

export interface VerdictEntry {
  reservation: string
  item: string
  material: string
  materialDescription: string | null
  plant: string
  raisedOn: string | null
  windowMonths: number | null
  outcome: VerdictOutcome
  verdict: VerdictWord
  reserved: number
  unit: string | null
  suggested: number | null
  issued: number
  /** Stock and dependable open PO on the day, after what earlier reservations raised that day took. */
  stockOnDay: number | null
  openPoOnDay: number | null
  claimedSameDay: number | null
  available: number | null
  /** What the reservation had to buy new: reserved less available. */
  boughtNew: number | null
  pattern: string
  unitPrice: number | null
  savingQty: number
  /** Null when there is a quantity but no price. */
  savingValue: number | null
  /** Why there is (or is not) a saving, with the numbers. */
  savingReason: string
  /** How the assistant worked out its number, word for word. */
  reason: string
}

export interface VerdictSummary {
  rows: number
  disagree: number
  withSaving: number
  savingValue: number
  unpricedWithSaving: number
  byOutcome: Record<VerdictOutcome, number>
  filterCounts: Record<VerdictFilter, number>
  from: string | null
  to: string | null
  loadedAt: string | null
  sources: string[]
}

export function verdictKey(reservation: string, item: string): string {
  return `${reservation.trim()}/${item.trim()}`
}

export function amount(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/\.?0+$/, "")
}

export function rand(value: number): string {
  return `R ${Math.round(value).toLocaleString("en-ZA").replace(/,/g, " ")}`
}

/** A saving the assistant would have made: shown red. */
export function hasSaving(entry: VerdictEntry): boolean {
  return entry.verdict === "We disagree" && entry.savingQty > 0
}

/** The short line under the verdict in the ledger's narrow column; the full sentence is `savingReason`. */
export function verdictNote(entry: VerdictEntry): string {
  if (hasSaving(entry)) {
    return entry.savingValue !== null
      ? `Could have saved ${rand(entry.savingValue)}`
      : `Could have saved ${amount(entry.savingQty)}, no price`
  }
  if (entry.verdict === "No concern") {
    if (entry.outcome === "AI lower") {
      return (entry.boughtNew ?? 0) <= 0 ? "Covered by stock: nothing to buy" : "Needed: it was used"
    }
    return entry.outcome === "Same" ? "AI agrees" : "AI would have suggested more"
  }
  if (entry.verdict === "Guide only") return "Used in bursts: guide only"
  return "Too little history for a suggestion"
}

/** The ledger's Verdict filter (`?verdict=`): the backend's classes. */
export const VERDICT_FILTERS = [
  "disagree",
  "covered",
  "justified",
  "same-higher",
  "no-concern",
  "guide",
  "not-enough",
] as const
export type VerdictFilter = (typeof VERDICT_FILTERS)[number]

export const VERDICT_FILTER_LABELS: Record<VerdictFilter, string> = {
  disagree: "We disagree · could have saved",
  covered: "No concern · covered by stock / open PO",
  justified: "No concern · buying was needed",
  "same-higher": "No concern · AI same or higher",
  "no-concern": "No concern (all)",
  guide: "Guide only",
  "not-enough": "Not enough to tell",
}

export function isVerdictFilter(value: string | undefined): value is VerdictFilter {
  return (VERDICT_FILTERS as readonly string[]).includes(value ?? "")
}
