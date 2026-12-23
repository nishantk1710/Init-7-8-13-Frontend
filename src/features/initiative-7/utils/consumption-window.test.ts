// The Consumption (12 Month) column's wording and the chart scale. Pure helpers: the figures themselves are the backend's.

import { describe, expect, it } from "vitest"

import type { ApiConsumptionWindow } from "@/features/initiative-7/types/api"
import {
  consumptionCellView,
  describeUse,
  formatCompact,
  mapConsumptionWindow,
  monthShortLabel,
  monthYearLabel,
  niceScale,
} from "./consumption-window"

const API: ApiConsumptionWindow = {
  window_start: "2025-12",
  window_end: "2026-11",
  months: 12,
  quantity: "1240.000",
  issue_count: 18,
  months_with_use: 9,
  last_used: "2026-11",
  unit_of_measure: "EA",
}

describe("mapConsumptionWindow", () => {
  it("reads the wire shape, parsing the decimal string", () => {
    expect(mapConsumptionWindow(API)).toEqual({
      windowStart: "2025-12",
      windowEnd: "2026-11",
      months: 12,
      quantity: 1240,
      issueCount: 18,
      monthsWithUse: 9,
      lastUsed: "2026-11",
      unit: "EA",
    })
  })

  it("keeps null as null: no usable window is not zero use", () => {
    expect(mapConsumptionWindow(null)).toBeNull()
  })
})

describe("consumptionCellView", () => {
  it("says how much on the first line and how often on the second", () => {
    const view = consumptionCellView(mapConsumptionWindow(API))
    expect(view.kind).toBe("used")
    expect(view.primary).toBe("1,240 EA")
    expect(view.secondary).toBe("18 issues · 9 of 12 months")
  })

  it("says issue, not issues, for one", () => {
    const view = consumptionCellView(mapConsumptionWindow({ ...API, quantity: "1", issue_count: 1, months_with_use: 1 }))
    expect(view.secondary).toBe("1 issue · 1 of 12 months")
  })

  it("says no usage, and when it was last used, instead of a bare zero", () => {
    const view = consumptionCellView(
      mapConsumptionWindow({ ...API, quantity: "0", issue_count: 0, months_with_use: 0, last_used: "2025-03" }),
    )
    expect(view.kind).toBe("unused")
    expect(view.primary).toBe("No usage in 12M")
    expect(view.secondary).toBe("Last used Mar 2025")
  })

  it("says no usage recorded when it was never used", () => {
    const view = consumptionCellView(
      mapConsumptionWindow({ ...API, quantity: "0", issue_count: 0, months_with_use: 0, last_used: null }),
    )
    expect(view.secondary).toBe("No usage recorded")
  })

  it("says not available when the backend had no usable window, and a dash for a backend that does not send it", () => {
    expect(consumptionCellView(null).primary).toBe("Not available")
    expect(consumptionCellView(undefined).primary).toBe("—")
  })

  it("leaves the unit off when the extract gave none", () => {
    expect(consumptionCellView(mapConsumptionWindow({ ...API, unit_of_measure: null })).primary).toBe("1,240")
  })
})

describe("month labels", () => {
  it("words a month", () => {
    expect(monthYearLabel("2026-02")).toBe("Feb 2026")
    expect(monthShortLabel("2026-02")).toBe("Feb")
    expect(monthYearLabel("nonsense")).toBe("nonsense")
  })
})

describe("formatCompact", () => {
  it("keeps small numbers whole and shortens large ones", () => {
    expect(formatCompact(0)).toBe("0")
    expect(formatCompact(3)).toBe("3")
    expect(formatCompact(950)).toBe("950")
    expect(formatCompact(31700)).toBe("31.7K")
    expect(formatCompact(1200000)).toBe("1.2M")
  })
})

describe("niceScale", () => {
  it("ends on a round number above the largest value, with a tick at zero", () => {
    expect(niceScale(3)).toEqual({ top: 3, ticks: [0, 1, 2, 3] })
    const big = niceScale(32850)
    expect(big.top).toBeGreaterThanOrEqual(32850)
    expect(big.ticks[0]).toBe(0)
    expect(big.ticks[big.ticks.length - 1]).toBe(big.top)
    expect(big.ticks.length).toBeLessThanOrEqual(7)
  })

  it("has a usable axis when nothing was used", () => {
    expect(niceScale(0).top).toBeGreaterThan(0)
  })
})

describe("describeUse", () => {
  it("says how much was used in how many issues, in one sentence", () => {
    expect(describeUse(2, 1)).toBe("2 units were used in 1 issue")
    expect(describeUse(1240, 18)).toBe("1,240 units were used in 18 issues")
    expect(describeUse(1, 1)).toBe("1 unit was used in 1 issue")
  })

  it("uses the base unit when it is known", () => {
    expect(describeUse(2, 1, "EA")).toBe("2 EA were used in 1 issue")
  })

  it("says only how much when there is no issue count, and no usage when nothing was used", () => {
    expect(describeUse(2, null)).toBe("2 units were used")
    expect(describeUse(2, 0)).toBe("2 units were used")
    expect(describeUse(0, 0)).toBe("No usage")
  })
})
