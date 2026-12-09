import { formatApiDate } from "@/lib/api/format"
import type { ReservationLedgerRow } from "@/lib/api/i13"

type RequiredByInput = Pick<
  ReservationLedgerRow,
  "sessionId" | "planRecorded" | "plannedStart" | "plannedEnd" | "requirementDate"
>

export type RequiredBy =
  | { kind: "sap"; text: string }
  | { kind: "plan"; text: string }
  | { kind: "none"; text: string; hint: string }

/**
 * The Reservations tab's Required at, as the table draws it and the export
 * writes it (user, 9 Dec 2026 -- replaces the 26 Nov rule that hid a SAP date
 * equal to the created date):
 *
 *   - made through the assistant: its planned consumption window (or that it
 *     recorded no plan, or gave no window);
 *   - raised directly in SAP (Non-AI): the requirement date (RESB-BDTER)
 *     exactly as SAP holds it, or Not recorded when SAP sent none.
 */
export function requiredBy(row: RequiredByInput): RequiredBy {
  if (row.sessionId) {
    if (!row.planRecorded) {
      return {
        kind: "none",
        text: "No plan recorded",
        hint: "Made through the assistant, but its session recorded no consumption plan (for example, a line marked not needed).",
      }
    }
    if (!row.plannedStart && !row.plannedEnd) {
      return { kind: "none", text: "No window given", hint: "The assistant's plan was given no window." }
    }
    return { kind: "plan", text: `${formatApiDate(row.plannedStart)} → ${formatApiDate(row.plannedEnd)}` }
  }
  if (row.requirementDate) return { kind: "sap", text: formatApiDate(row.requirementDate) }
  return {
    kind: "none",
    text: "Not recorded",
    hint: "Raised directly in SAP (Non-AI); SAP sent no requirement date (RESB-BDTER) for this reservation.",
  }
}

/** `requiredBy` as plain text, for the export. */
export function requiredByText(row: RequiredByInput): string {
  return requiredBy(row).text
}
