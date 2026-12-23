// The shared monthly consumption chart: every month gets its own label, windows and years are grouped, and the Issues
// row and the prediction tick appear only when there is data for them. Rendered to static markup (no DOM in vitest).

import { describe, expect, it } from "vitest"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { groupBands, groupYears, MonthlyConsumptionBars, type MonthBar } from "./monthly-consumption-bars"

function bars(count: number, overrides: (i: number) => Partial<MonthBar> = () => ({})): MonthBar[] {
  return Array.from({ length: count }, (_, i) => {
    const index = 8 + i // Sep 2024 onward
    const year = 2024 + Math.floor(index / 12)
    const month = (index % 12) + 1
    return {
      month: `${year}-${String(month).padStart(2, "0")}`,
      label: "x",
      quantity: i === 5 ? 3 : 0,
      issues: i === 5 ? 2 : 0,
      band: i < 12 ? "Before" : "Latest",
      tone: i < 12 ? ("prior" as const) : ("latest" as const),
      ...overrides(i),
    }
  })
}

const render = (list: MonthBar[]) =>
  renderToStaticMarkup(createElement(MonthlyConsumptionBars, { bars: list, ariaLabel: "Monthly consumption" }))

describe("groupBands", () => {
  it("groups consecutive months of one window", () => {
    expect(groupBands(bars(24))).toEqual([
      { band: "Before", tone: "prior", count: 12 },
      { band: "Latest", tone: "latest", count: 12 },
    ])
  })
})

describe("groupYears", () => {
  it("groups consecutive months of one year", () => {
    expect(groupYears(bars(24))).toEqual([
      { year: "2024", count: 4 },
      { year: "2025", count: 12 },
      { year: "2026", count: 8 },
    ])
  })

  it("gives no years for months without a calendar month", () => {
    expect(groupYears(bars(3, () => ({ month: undefined })))).toEqual([])
  })
})

describe("MonthlyConsumptionBars", () => {
  it("labels every one of 24 months, so none can be skipped or run together", () => {
    const markup = render(bars(24))
    expect((markup.match(/>(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)</g) ?? []).length).toBe(24)
  })

  it("scrolls sideways at a minimum width per month instead of squeezing", () => {
    expect(render(bars(24))).toContain("min-width:1056px")
  })

  it("names the windows and shows the years and the Issues row", () => {
    const markup = render(bars(24))
    expect(markup).toContain(">Before<")
    expect(markup).toContain(">Latest<")
    expect(markup).toContain(">2025<")
    expect(markup).toContain(">Issues<")
  })

  it("prints a value on a used month and a faint 0 on an empty one", () => {
    const markup = render(bars(24))
    expect(markup).toContain(">3<")
    expect(markup).toContain(">0<")
  })

  it("hides the Issues row when the source carries no counts", () => {
    expect(render(bars(12, () => ({ issues: null })))).not.toContain(">Issues<")
  })

  it("describes a month to a screen reader", () => {
    expect(render(bars(24))).toContain("Feb 2025: 3 units were used in 2 issues")
  })

  it("draws a forecast bar only when a month has a prediction", () => {
    expect(render(bars(12))).not.toContain("bg-chart-2")
    expect(render(bars(12, (i) => (i === 5 ? { forecast: 2 } : {})))).toContain("bg-chart-2")
  })
})
