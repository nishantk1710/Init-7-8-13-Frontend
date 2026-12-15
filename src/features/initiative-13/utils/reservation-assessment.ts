/**
 * The Reservations tab from an imported copy (15 Dec 2026): on non-prod the tab
 * shows **prod's** reservations, loaded by the backend
 * (`app/initiatives/i13/reservations_import`), every filter working on them and
 * every row carrying its verdict and saving (`ReservationAssessment`). Only
 * this tab asks for them (`?source=prod`); while the backend's
 * `I13_RESERVATIONS_IMPORT_ENABLED` is off or nothing is loaded, the summary
 * answers 404 and the tab is the live ledger it always was.
 *
 * Non-AI rows: **We disagree** where the assistant would have bought new less
 * than the reservation did and that much was not used (a saving, red);
 * **No concern** where stock or an open PO covered it, the buying was used
 * anyway, or the assistant would have suggested the same or more.
 * Assistant rows: **Saved** what the requester said they needed less what was
 * locked / reserved (green).
 */

import type { ReservationAssessment } from "@/lib/api/i13-types"

/** The Verdict filter (`?verdict=`): the backend's classes. */
export const VERDICT_FILTERS = [
  "disagree",
  "covered",
  "justified",
  "same-higher",
  "no-concern",
  "guide",
  "not-enough",
  "not-judged",
  "ai-saved",
  "ai-no-saving",
  "ai-no-record",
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
  "not-judged": "Not judged",
  "ai-saved": "Assistant · saved",
  "ai-no-saving": "Assistant · no saving",
  "ai-no-record": "Assistant · no record",
}

export function isVerdictFilter(value: string | undefined): value is VerdictFilter {
  return (VERDICT_FILTERS as readonly string[]).includes(value ?? "")
}

export function rand(value: number): string {
  return `R ${Math.round(value).toLocaleString("en-ZA").replace(/,/g, " ")}`
}

export function amount(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/\.?0+$/, "")
}

/**
 * How the Saving column colours a row: `missed` (Non-AI, money the assistant
 * would have saved -- red), `saved` (assistant, money it saved -- green), or
 * `none`.
 */
export function savingTone(a: ReservationAssessment): "missed" | "saved" | "none" {
  if (a.verdictClass === "disagree") return "missed"
  if (a.verdictClass === "ai-saved") return "saved"
  return "none"
}

/** `GET /i13/reservations-import/summary`: the cards, over every row the filters keep. */
export interface ImportSummary {
  source: string
  exportedAt: string | null
  sapAsOf: string | null
  loadedAt: string | null
  sizedFrom: string | null
  sizedTo: string | null
  rows: number
  nonAiItems: number
  nonAiWithSaving: number
  nonAiSavingValue: number
  nonAiUnpriced: number
  aiItems: number
  aiWithSaving: number
  aiSavingValue: number
  aiUnpriced: number
  filterCounts: Record<VerdictFilter, number>
}
