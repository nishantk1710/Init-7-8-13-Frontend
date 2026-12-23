// The Consumption (12 Month) column and the monthly consumption charts: mapping from the wire and the small pure helpers
// they share. Nothing here is recalculated from raw movements -- the figures are the backend's
// (app/initiatives/i7/recommendations/consumption_summary.py); this only shapes and words them.

import type { ApiConsumptionWindow } from "@/features/initiative-7/types/api"
import type { ConsumptionWindow } from "@/features/initiative-7/types/inventory"

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const

function toNumber(value: string | number | null | undefined): number {
  if (value === null || value === undefined || value === "") return 0
  const parsed = typeof value === "number" ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

/** The wire shape as the app's. `null` stays `null`: the backend had no usable window, which is not zero use. */
export function mapConsumptionWindow(api: ApiConsumptionWindow | null): ConsumptionWindow | null {
  if (api === null) return null
  return {
    windowStart: api.window_start,
    windowEnd: api.window_end,
    months: api.months,
    quantity: Math.max(toNumber(api.quantity), 0),
    issueCount: api.issue_count,
    monthsWithUse: api.months_with_use,
    lastUsed: api.last_used,
    unit: api.unit_of_measure,
  }
}

/** "2026-02" -> "Feb 2026"; anything else as it is. */
export function monthYearLabel(month: string): string {
  const match = /^(\d{4})-(\d{2})/.exec(month)
  if (!match) return month
  const index = Number(match[2]) - 1
  return index >= 0 && index < 12 ? `${MONTH_SHORT[index]} ${match[1]}` : month
}

/** "2026-02" -> "Feb"; anything else as it is. */
export function monthShortLabel(month: string): string {
  const match = /^\d{4}-(\d{2})/.exec(month)
  if (!match) return month
  const index = Number(match[1]) - 1
  return index >= 0 && index < 12 ? MONTH_SHORT[index] : month
}

/** A quantity in full, up to three decimals (base units can be fractional, e.g. KG). */
export function formatQuantity(value: number): string {
  return value.toLocaleString("en-US", { maximumFractionDigits: 3 })
}

/** A quantity short enough for a chart label: 950, 12.4K, 1.2M. */
export function formatCompact(value: number): string {
  if (Math.abs(value) < 1000) return value.toLocaleString("en-US", { maximumFractionDigits: value < 10 ? 2 : 0 })
  return value.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 1 })
}

/** "unit" for exactly one, otherwise "units": "1 unit", "2 units", "0.5 units". */
export function unitsLabel(quantity: number): string {
  return quantity === 1 ? "unit" : "units"
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`
}

/** One plain sentence for a month: "2 units were used in 1 issue". Without an issue count (a source that does not carry
 * it) it says only how much; with no usage it says so. `unit` is the SAP base unit when known, else "units". */
export function describeUse(quantity: number, issues: number | null | undefined, unit?: string | null): string {
  if (!(quantity > 0)) return "No usage"
  const amount = formatQuantity(quantity)
  const what = unit ? `${amount} ${unit}` : `${amount} ${unitsLabel(quantity)}`
  const verb = !unit && quantity === 1 ? "was" : "were"
  return issues != null && issues > 0 ? `${what} ${verb} used in ${plural(issues, "issue")}` : `${what} ${verb} used`
}

/** What the Consumption (12 Month) cell says, as its lines. */
export interface ConsumptionCellView {
  kind: "used" | "unused" | "not-available" | "not-sent"
  primary: string
  secondary: string | null
  /** The fuller sentence for the cell's tooltip. */
  title: string
}

export function consumptionCellView(window: ConsumptionWindow | null | undefined): ConsumptionCellView {
  if (window === undefined) {
    return { kind: "not-sent", primary: "—", secondary: null, title: "Consumption is not available from this backend yet." }
  }
  if (window === null) {
    return {
      kind: "not-available",
      primary: "Not available",
      secondary: null,
      title: "Consumption could not be read: the latest months of consumption data are missing or incomplete.",
    }
  }
  const range = `${monthYearLabel(window.windowStart)} – ${monthYearLabel(window.windowEnd)}`
  if (window.monthsWithUse === 0 || window.quantity <= 0) {
    const last = window.lastUsed ? `Last used ${monthYearLabel(window.lastUsed)}` : "No usage recorded"
    return {
      kind: "unused",
      primary: `No usage in ${window.months}M`,
      secondary: last,
      title: `No consumption from ${range}. ${last}.`,
    }
  }
  const unit = window.unit ? ` ${window.unit}` : ""
  const quantity = `${formatQuantity(window.quantity)}${unit}`
  const how = `${plural(window.issueCount, "issue")} · ${window.monthsWithUse} of ${window.months} months`
  return {
    kind: "used",
    primary: quantity,
    secondary: how,
    title: `${quantity} issued (net of reversals) from ${range}: ${plural(window.issueCount, "issue")}, used in ${window.monthsWithUse} of ${window.months} months.`,
  }
}

// --- Chart scale ---------------------------------------------------------------------------------

/** A y-axis that ends on a round number above `max`, with about four steps: 0-3 -> 0,1,2,3; 0-31,700 -> 0..40K. */
export function niceScale(max: number, targetSteps = 4): { top: number; ticks: number[] } {
  if (!(max > 0)) return { top: 1, ticks: [0, 1] }
  const rough = max / targetSteps
  const magnitude = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((candidate) => candidate >= rough) ?? 10 * magnitude
  // Whole units only below 1: a step of 0.25 issues makes no sense on a count axis, but quantities can be fractional.
  const top = Math.ceil(max / step - 1e-9) * step
  const ticks: number[] = []
  for (let value = 0; value <= top + step / 2; value += step) ticks.push(Number(value.toPrecision(12)))
  return { top, ticks }
}
