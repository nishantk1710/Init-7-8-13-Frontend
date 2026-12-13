/**
 * The purchase orders behind an I13 session's "N on open PO" (11 Dec 2026).
 *
 * The backend keeps, beside the advice, every PO line that figure was summed
 * from: ordered, received, still to come, and when and by whom the PO was
 * created. Read from the stored assessment, never recomputed -- a session
 * opened months later shows the orders the requester was told about.
 *
 * `null` means the record has no list at all: a session from before the list
 * was kept. That is not "no open POs", and the page says so instead of showing
 * an empty table.
 */

import { formatQuantity } from "@/lib/assistant/session-view"
import { formatDay } from "@/lib/assistant/trace-format"

export interface OpenPoLineView {
  key: string
  /** "4500000012 / 10": the PO and its item, as SAP shows them. */
  reference: string
  pr: string
  ordered: string
  received: string
  open: string
  created: string
  createdBy: string
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null
}

/** "00010" -> "10": SAP pads item numbers; people read them without zeros. */
function item(value: string | null): string | null {
  if (value === null) return null
  const trimmed = value.replace(/^0+(?=\d)/, "")
  return trimmed
}

export function openPoLinesOf(facts: unknown): OpenPoLineView[] | null {
  if (facts === null || typeof facts !== "object") return null
  const lines = (facts as Record<string, unknown>).openPoLines
  if (!Array.isArray(lines)) return null
  return lines
    .filter((line): line is Record<string, unknown> => line !== null && typeof line === "object")
    .map((line, index) => {
      const po = text(line.poNumber) ?? "—"
      const poItem = item(text(line.poItem))
      return {
        key: `${po}-${poItem ?? ""}-${index}`,
        reference: poItem ? `${po} / ${poItem}` : po,
        pr: text(line.prNumber) ?? "—",
        ordered: formatQuantity(text(line.orderedQuantity)),
        received: formatQuantity(text(line.receivedQuantity)),
        open: formatQuantity(text(line.openQuantity)),
        created: formatDay(text(line.poCreatedOn)),
        createdBy: text(line.poCreatedBy) ?? "—",
      }
    })
}

export const OPEN_PO_NOT_KEPT =
  "Which purchase orders made up the open-PO figure was not kept for sessions before 11 Dec 2026."
