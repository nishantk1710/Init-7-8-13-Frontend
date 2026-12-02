/**
 * Words and tones for "AI on the day" on the Reservations tab: the cell, its
 * "How this was worked out" panel and the card. Pure, for the tests.
 */
import type { DisplayTone } from "@/features/initiative-13/utils/oar-display"

/** The outcome pill's tone: a lower suggestion is the saving, the rest are information. */
export function outcomeTone(outcome: string): DisplayTone {
  switch (outcome) {
    case "AI lower":
      return "healthy"
    case "AI higher":
      return "primary"
    default:
      return "neutral"
  }
}

/** What each outcome means, for the pill's hover. */
export function outcomeExplanation(outcome: string): string {
  switch (outcome) {
    case "AI lower":
      return "The assistant would have suggested less than was reserved. The difference, at the I07 MBEW price, is the possible saving."
    case "Same":
      return "The assistant would have suggested exactly what was reserved."
    case "AI higher":
      return "The assistant would have suggested more than was reserved. No saving."
    case "Guide only":
      return "Lumpy use: the assistant gives a rough guide for engineering review, not a quantity to follow. No saving is counted against it."
    case "Not enough history":
      return "Used in fewer than 5 of the 24 months before the day, so the assistant would not have suggested a quantity."
    case "No suggestion":
      return "The assistant would not have suggested a quantity."
    default:
      return outcome
  }
}

const PATTERN_LABELS: Record<string, string> = {
  SMOOTH: "Smooth",
  ERRATIC: "Erratic",
  INTERMITTENT: "Intermittent",
  LUMPY: "Lumpy",
  UNCLASSIFIED: "Not enough history",
}

export function patternLabel(pattern: string): string {
  return PATTERN_LABELS[pattern] ?? pattern
}

/** How each pattern is sized, one line for the panel. */
export function patternMethod(pattern: string): string {
  switch (pattern) {
    case "SMOOTH":
    case "ERRATIC":
      return "Average use × window months, plus a buffer of z × the monthly spread × √(window months), rounded up, never above one year's use."
    case "INTERMITTENT":
      return "The fewest issue months that cover the window at the service level, × the average size of an issue month, never above one year's use."
    case "LUMPY":
      return "The same number of issue months × the median size of an issue month: a guide, with no cap."
    default:
      return "At least 5 months with use are needed to see a pattern."
  }
}

const MOVEMENT_LABELS: Record<string, string> = {
  EKBE: "PO goods receipts (EKBE)",
  "101": "Goods receipt (101)",
  "102": "Goods receipt reversed (102)",
  "122": "Return to vendor (122)",
  "201": "Issue to cost centre (201)",
  "202": "Issue reversed (202)",
  "261": "Issue to order (261)",
  "262": "Issue reversed (262)",
  "301": "Plant-to-plant transfer (301)",
  "311": "Storage location transfer (311)",
  "321": "Quality inspection → unrestricted (321)",
  "343": "Blocked → unrestricted (343)",
  "344": "Unrestricted → blocked (344)",
  "501": "Receipt without PO (501)",
  "551": "Scrapping (551)",
  "561": "Initial stock entry (561)",
  "701": "Inventory difference + (701)",
  "702": "Inventory difference − (702)",
}

export function movementLabel(type: string): string {
  return MOVEMENT_LABELS[type] ?? `Movement type ${type}`
}

const PO_STATE_LABELS: Record<string, string> = {
  OPEN: "Open",
  CLOSED: "Closed since",
  NOT_AN_ORDER: "Contract / RFQ",
}

export function poStateLabel(state: string): string {
  return PO_STATE_LABELS[state] ?? state
}

const QTY = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 })
const FIGURE = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 })

/** A quantity as read: whole units plain, fractions to 3 places, "—" when unknown. */
export function formatQty(value: number | null | undefined): string {
  return value === null || value === undefined ? "—" : QTY.format(value)
}

/** A worked figure (average, spread, buffer) to 2 places. */
export function formatFigure(value: number | null | undefined): string {
  return value === null || value === undefined ? "—" : FIGURE.format(value)
}

/** A change with its sign: "+5", "−3" (U+2212), "0". */
export function formatSignedQty(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—"
  if (value === 0) return "0"
  return `${value > 0 ? "+" : "−"}${QTY.format(Math.abs(value))}`
}

/** "2026-05" -> "May 2026". */
export function monthLabel(month: string): string {
  const [year, m] = month.split("-").map(Number)
  if (!year || !m) return month
  return `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1]} ${year}`
}

/** Sum of the movements since the day -- what was taken back off today's stock. */
export function movesTotal(moves: { quantity: number | null }[]): number {
  return moves.reduce((total, m) => total + (m.quantity ?? 0), 0)
}

/** The cell's first line: "AI 12 vs 40 reserved", or null when nothing was suggested. */
export function cellLine(ai: { suggested: number | null; reservedQuantity: number; advisory: boolean }): string | null {
  if (ai.suggested === null) return null
  return `${ai.advisory ? "Guide" : "AI"} ${formatQty(ai.suggested)} vs ${formatQty(ai.reservedQuantity)} reserved`
}
