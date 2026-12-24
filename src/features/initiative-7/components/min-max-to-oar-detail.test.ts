// Clicking a Min-Max to OAR row opens why it is recommended and its consumption chart.
//
// The chart's data is a pure function, tested directly. The components cannot be rendered in this suite's node
// environment, so what the table, the panel and the chart promise is checked from their source, as the other
// Min-Max to OAR tests do.

import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

import { chartPoints } from "@/features/initiative-7/components/min-max-to-oar-chart"
import { REVERSE_REASONS, type ApiReverseConsumption } from "@/features/initiative-7/types/reverse-conversion"

const SRC = join(__dirname, "..", "..", "..")
const read = (relative: string) => readFileSync(join(SRC, relative), "utf8")
const I7 = "features/initiative-7"

function months(start: [number, number], count: number, quantities: Record<string, string> = {}): ApiReverseConsumption["months"] {
  return Array.from({ length: count }, (_, i) => {
    const index = start[0] * 12 + (start[1] - 1) + i
    const month = `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`
    return { month, net_issued_quantity: quantities[month] ?? "0", issue_count: quantities[month] ? 1 : 0, reversal_count: 0 }
  })
}

const consumption = (quantities: Record<string, string> = {}): ApiReverseConsumption => ({
  material: "1000051",
  plant: "1500",
  anchor_month: "2026-10",
  latest_window_start: "2025-11",
  months: months([2024, 11], 24, quantities),
})

describe("the chart's data", () => {
  it("is one point per month, oldest first, 24 of them", () => {
    const points = chartPoints(consumption())
    expect(points).toHaveLength(24)
    expect(points[0].month).toBe("2024-11")
    expect(points[23].month).toBe("2026-10")
  })

  it("marks exactly the latest 12 months, the window the rule counts", () => {
    const points = chartPoints(consumption())
    expect(points.filter((p) => p.latest)).toHaveLength(12)
    expect(points.find((p) => p.latest)?.month).toBe("2025-11")
    expect(points.slice(0, 12).every((p) => !p.latest)).toBe(true)
  })

  it("reads decimal strings as numbers, keeps gaps as zero, and never draws a negative bar", () => {
    const points = chartPoints(consumption({ "2026-03": "4.500", "2026-05": "-2" }))
    expect(points.find((p) => p.month === "2026-03")).toMatchObject({ quantity: 4.5, issues: 1 })
    expect(points.find((p) => p.month === "2026-04")?.quantity).toBe(0)
    expect(points.find((p) => p.month === "2026-05")?.quantity).toBe(0)
  })

  it("labels a month with a short name and year", () => {
    expect(chartPoints(consumption())[0].label).toBe("Nov '24")
  })
})

describe("the table", () => {
  const table = read(`${I7}/components/min-max-to-oar-table.tsx`)

  it("opens a row's detail when it is clicked, and closes it when it is clicked again", () => {
    expect(table).toContain("onClick={() => setOpenKey(isOpen ? null : key)}")
    expect(table).toContain("aria-expanded={isOpen}")
    expect(table).toContain("<MinMaxToOarDetail row={row} onChanged={onChanged} />")
  })

  it("opens like the OAR and Stock item table: a chevron column, then a full-width open row", () => {
    expect(table).toContain('<TableHead className="w-8" />')
    expect(table).toContain("<ChevronDown")
    expect(table).toContain("<ChevronRight")
    expect(table).toContain("<TableCell colSpan={COLUMN_COUNT - 1}")
    expect(table).toContain("bg-muted/30 py-4 whitespace-normal")
  })

  it("keeps one row open at a time", () => {
    expect(table).toContain("const [openKey, setOpenKey] = useState<string | null>(null)")
  })

  it("has no Category column, and has an OAR conversion (Eligible / Not eligible) column and a Confidence column", () => {
    expect(table).not.toContain("<TableHead>Category</TableHead>")
    expect(table).toContain("OAR conversion</TableHead>")
    expect(table).toContain('row.conversion_eligibility === "eligible" ? "Eligible" : "Not eligible"')
    expect(table).toContain("<ArrowRightLeft")
    expect(table.indexOf("OAR conversion</TableHead>")).toBeLessThan(table.indexOf('title="How sure the rule'))
  })

  it("has no Reason column: the reason is in the open row", () => {
    expect(table).not.toContain("<TableHead>Reason</TableHead>")
    expect(table).not.toContain("{row.reason_label}")
    expect(table).not.toContain("{row.explanation}")
  })
})

describe("the panel", () => {
  const detail = read(`${I7}/components/min-max-to-oar-detail.tsx`)

  it("is one column: the Move to OAR box and its reason first, then the full-width consumption history", () => {
    expect(detail).toContain('<div className="flex flex-col gap-4">')
    expect(detail).not.toContain("lg:grid-cols-2")
    expect(detail).toContain("Consumption history (last 24 months)")
    expect(detail).toContain("<ConsumptionChart consumption={data} />")
    expect(detail.indexOf("Move from Min-Max to OAR ordering")).toBeLessThan(detail.indexOf("Consumption history"))
  })

  it("has a Reason section with the reason and its explanation, and how sure the rule is, as the OAR row does", () => {
    expect(detail).toContain("Move from Min-Max to OAR ordering")
    expect(detail).toContain(">Reason</dt>")
    expect(detail).toContain("{row.reason_label}")
    expect(detail).toContain("{row.explanation}")
    expect(detail).toContain("confidence</StatusBadge>")
    expect(detail.indexOf("Issues, last 12 months")).toBeLessThan(detail.indexOf(">Reason</dt>"))
  })

  it("uses the OAR row's own card, heading and fact styles", () => {
    expect(detail).toContain("rounded-lg border border-border bg-background p-3")
    expect(detail).toContain("text-xs font-medium tracking-[0.5px] text-muted-foreground uppercase")
    expect(detail).toContain("border-t border-border pt-3")
  })

  it("asks for the consumption only for the row that is open, measured to the stored run's month", () => {
    expect(detail).toContain("useReverseConsumption(row.material, row.plant)")
  })

  it("says whether the material can move to OAR or stays on Min-Max", () => {
    expect(detail).toContain('"Can move to OAR" : "Stays on Min-Max"')
  })

  it("says it is only a suggestion and writes nothing to SAP", () => {
    expect(detail).toContain("A suggestion only")
    expect(detail).not.toMatch(/apiPost|method:\s*"(POST|PUT|PATCH|DELETE)"/)
  })
})

describe("the chart", () => {
  const chart = read(`${I7}/components/min-max-to-oar-chart.tsx`)

  const bars = read(`${I7}/components/monthly-consumption-bars.tsx`)

  it("uses theme colour tokens only, never a hard-coded colour", () => {
    for (const source of [chart, bars]) expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(bars).toContain("bg-chart-1")
  })

  it("explains what the two colours are, and names the windows on the chart itself", () => {
    expect(chart).toContain("(what the rule counts)")
    expect(chart).toContain("months before")
    expect(chart).toContain("counted by the rule")
  })

  it("draws the shared monthly bars, which scroll sideways instead of squeezing the month labels", () => {
    expect(chart).toContain("<MonthlyConsumptionBars")
    expect(bars).toContain("MIN_MONTH_WIDTH_PX")
    expect(bars).toContain("overflow-x-scroll")
  })

  it("shows each month's issue count under the months", () => {
    expect(chart).toContain("issues: Math.max(p.issues - p.reversals, 0)")
    expect(bars).toContain(">Issues<")
  })
})

describe("the reasons on screen", () => {
  it("say why a material is converted, in the planner's words", () => {
    const labels = REVERSE_REASONS.map((r) => r.label)
    expect(labels).toContain("Zero issues in 24 months and never moved")
    expect(labels).toContain("Zero issues in 24 months but moved before")
    expect(labels).toContain("Lead time unknown or above 90 days")
    expect(labels).toContain("Zero issues in latest 12 complete months but used previously")
    expect(labels).toContain("Obsolete")
  })

  it("offer only the reasons of Convert to OAR, the only rows this view lists", () => {
    expect(REVERSE_REASONS.map((r) => r.code)).toEqual([
      "sparse_recurring_demand",
      "unknown_criticality",
      "lead_time",
      "lapsed",
      "borderline_frequency",
      "stale_last_movement",
      "lifetime_criterion",
      "inconsistent_movement",
      "never_moved",
      "zero_use_24m",
      "obsolete_criticality",
    ])
  })
})

describe("the table keeps only the columns that identify and sort a row", () => {
  const table = read(`${I7}/components/min-max-to-oar-table.tsx`)
  const detail = read(`${I7}/components/min-max-to-oar-detail.tsx`)

  it("shows Material Number, Material Description, Plant, Criticality, Stock value, OAR conversion and Confidence, behind a chevron column", () => {
    for (const heading of ["Material Number", "Material Description", "Plant", "Criticality", "OAR conversion", "Stock value"])
      expect(table, heading).toMatch(new RegExp(`${heading}\\s*</TableHead>`))
    expect(table).toContain("Confidence")
    expect(table).toContain("const WIDTHS = [3, 10, 20, 11, 10, 17, 11, 12, 8]")
  })

  it("adds one Consumption (12 Month) column, between Criticality and Stock value", () => {
    const criticality = table.indexOf("<TableHead>Criticality</TableHead>")
    const consumption = table.search(/Consumption \(12 Month\)\s*<\/TableHead>/)
    const value = table.search(/Stock value\s*<\/TableHead>/)
    expect(consumption).toBeGreaterThan(criticality)
    expect(value).toBeGreaterThan(consumption)
    expect(table).toContain("<ConsumptionCell")
  })

  it.each([
    "MRP type",
    "Issues (last 12 months)",
    "Months Active (out of 12)",
    "First movement",
    "Last movement",
    "History (months)",
    "Lead time",
    "Stock on hand (base unit)",
    "Current ROP / Max stock (base unit)",
    "Unit price",
  ])("has no %s column: it is in the open row", (heading) => {
    expect(table).not.toContain(`<TableHead>${heading}</TableHead>`)
    const escaped = heading.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")
    expect(table).not.toMatch(new RegExp(`${escaped}\\s*</TableHead>`))
  })

  it("shows every one of those figures in the open row instead", () => {
    for (const label of [
      "Issues, last 12 months",
      "Months Active (out of 12)",
      "First movement",
      "Last movement",
      "History",
      "Lead time",
      "Stock on hand (base unit)",
      "Current ROP / Max stock (base unit)",
      "Unit price (ZAR)",
    ])
      expect(detail, label).toContain(`label="${label}"`)
  })

  it("has no (no currency) or (month) wording, and never states a currency the source did not give", () => {
    expect(table + detail).not.toContain("(no currency)")
    expect(table + detail).not.toContain("movement (month)")
    expect(table).not.toMatch(/ZAR|NAD/)
  })
})

describe("lead time wording", () => {
  it("is the figure with its unit: 70 days, 30 days, 1 day", async () => {
    const { formatLeadTime } = await import("@/features/initiative-7/utils/reverse-conversion-query")
    expect(formatLeadTime(70)).toBe("70 days")
    expect(formatLeadTime(30)).toBe("30 days")
    expect(formatLeadTime(1)).toBe("1 day")
    expect(formatLeadTime(120)).toBe("120 days")
    expect(formatLeadTime(null)).toBe("—")
    expect(read(`${I7}/components/min-max-to-oar-detail.tsx`)).toContain("formatLeadTime(lead)")
  })
})

describe("Stock value sits before OAR conversion, in ZAR", () => {
  const table = read(`${I7}/components/min-max-to-oar-table.tsx`)

  it("comes after the Criticality column and before OAR conversion", () => {
    const criticality = table.indexOf("<TableHead>Criticality</TableHead>")
    const value = table.search(/Stock value\s*<\/TableHead>/)
    const conversion = table.indexOf(">OAR conversion</TableHead>")
    expect(criticality).toBeGreaterThan(-1)
    expect(value).toBeGreaterThan(criticality)
    expect(conversion).toBeGreaterThan(value)
    // The cells follow the same order.
    expect(table.indexOf("<StockValueCell row={row} />")).toBeGreaterThan(table.indexOf("No criticality recorded"))
    expect(table.indexOf("<StockValueCell row={row} />")).toBeLessThan(table.indexOf('row.conversion_eligibility === "eligible" ? "success"'))
  })

  it("says why a value is not stated: no price, or a price that is not counted (not ZAR or NAD)", () => {
    expect(table).toContain("No price")
    expect(table).toContain("Not counted")
    expect(table).toContain("not in ZAR or NAD")
  })

  it("never works a currency out itself: it shows what the API stated", () => {
    expect(table).not.toMatch(/\bUSD\b|\bEUR\b/)
    expect(table).not.toContain("TO_ZAR")
  })
})

describe("the Stock value heading carries no bracket", () => {
  it("reads just Stock value, with no (ZAR) after it", () => {
    const table = read(`${I7}/components/min-max-to-oar-table.tsx`)
    expect(table).toMatch(/Stock value\s*<\/TableHead>/)
    expect(table).not.toContain("Stock value (ZAR)")
  })
})

describe("materials left out of the recommendation are explained", () => {
  it("the reconciliation line says a material can be left out for a price not in ZAR or NAD", () => {
    const panels = read(`${I7}/components/min-max-to-oar-panels.tsx`)
    expect(panels).toContain("left out (flagged for deletion, or a price not in ZAR or NAD)")
  })
})

describe("Convert to OAR is the recommendation; the Min-Max alternative sits beside it for Medium and Low", () => {
  const detail = read(`${I7}/components/min-max-to-oar-detail.tsx`)
  const table = read(`${I7}/components/min-max-to-oar-table.tsx`)

  it("labels the Convert to OAR card Recommended, and does not spell out ROP and max stock going to 0", async () => {
    const { formatChange } = await import("@/features/initiative-7/utils/reverse-conversion-query")
    expect(detail).toContain("Recommended</span>")
    expect(detail).not.toContain("ROP (current → new)")
    expect(detail).not.toContain("Max stock (current → new)")
    expect(detail).not.toContain("convertToOarChange")
    expect(formatChange(12, 8)).toBe("12 → 8")
    expect(formatChange(null, 8)).toBe("— → 8") // a missing current figure is not shown as 0
    expect(formatChange(1500, 800)).toBe("1,500 → 800")
  })

  it("shows the Stock item alternative in its own dashed card, worded as comparison only", () => {
    expect(detail).toContain("If you keep it on Min-Max")
    expect(detail).toContain("it is not the recommended action")
    expect(detail).toContain("border-dashed")
    expect(detail).toContain("ROP (current → recommended)")
    expect(detail).toContain("Max stock (current → recommended)")
  })

  it("draws the alternative only when the backend sent one (never for High confidence)", () => {
    expect(detail).toContain("const alternative = row.min_max_alternative ?? null")
    expect(detail).toContain("{alternative && (")
  })

  it("has no Min-Max alternative column: the alternative is in the open row only", () => {
    expect(table).not.toMatch(/Min-Max alternative\s*<\/TableHead>/)
    expect(table).not.toContain("AlternativeCell")
    expect(table).not.toContain("min_max_alternative")
  })

  it("never writes a recommendation of its own: the alternative is read, as the backend sent it", () => {
    expect(detail + table).not.toMatch(/apiPost|apiFetch/)
  })
})

describe("the reason in the open row is three short labelled lines", () => {
  const detail = read(`${I7}/components/min-max-to-oar-detail.tsx`)
  const types = read(`${I7}/types/reverse-conversion.ts`)

  it("shows each line under its own label (What we saw, What it means, What to do), as the backend sent them", () => {
    expect(types).toContain("explanation_points?: ApiReverseExplanationPoint[]")
    expect(detail).toContain("const points = row.explanation_points ?? []")
    expect(detail).toContain("{points.map((point) => (")
    expect(detail).toContain("{point.label}")
    expect(detail).toContain("{point.text}")
  })

  it("says who wrote the reason, as the OAR panel does: a model, or the standard wording built from the figures", () => {
    expect(types).toContain('explanation_source?: "AI_GENERATED" | "DETERMINISTIC_FALLBACK"')
    expect(detail).toContain('row.explanation_source === "AI_GENERATED" ? "Written by AI" : "Standard wording, built from the figures"')
  })

  it("falls back to the one-paragraph reason when the backend sent no lines", () => {
    expect(detail).toContain("points.length > 0 ? (")
    expect(detail).toContain('<span className="font-semibold">{row.reason_label}:</span> {row.explanation}')
  })

  it("shows a one-paragraph reason as the reason's name, a colon, then the explanation", () => {
    expect(detail).toContain("points.length > 0 ? (")
    expect(detail).toContain("{row.reason_label}:")
  })

  it("writes no reason text of its own: the words come from the backend", () => {
    expect(detail).not.toMatch(/What we saw|What it means|What to do/)
  })
})
