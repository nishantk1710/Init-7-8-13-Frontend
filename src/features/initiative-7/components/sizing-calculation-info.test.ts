import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { SizingCalculationBody, SizingCalculationInfo } from "./sizing-calculation-info"
import type { SizingInfo } from "@/features/initiative-7/types/inventory"

const sizing = (over: Partial<SizingInfo> = {}): SizingInfo => ({
  methodRequested: "oar_statistic",
  methodUsed: "oar_statistic",
  modelType: null,
  modelVersion: null,
  fallbackChain: [],
  historyTier: "RICH",
  demandPattern: "INTERMITTENT",
  leadTimeSource: "PLIFZ",
  reviewFlags: [],
  reason: null,
  keyValues: [],
  historyMonths: 24,
  showDonors: false,
  calculation: {
    steps: [
      { title: "Lead time in months", formula: "Lm = lead time days / 30.44", numbers: "= 40 / 30.44 = 1.31", result: "Lm = 1.31", note: null, table: null },
      {
        title: "Chance of 0, 1, 2 demands while waiting",
        formula: null,
        numbers: null,
        result: "The smallest stock covering 85% is 16 (covers 86.6%)",
        note: "Fewer than 1 demand is expected, so the quick formula is not reliable.",
        table: { headers: ["Demands", "Chance"], rows: [["0", "0.64"], ["1", "0.28"]] },
      },
    ],
    technical: [{ label: "path", value: "COMPOUND_POISSON_EXACT_TAIL" }],
  },
  ...over,
})

describe("the calculation walkthrough", () => {
  const markup = renderToStaticMarkup(createElement(SizingCalculationBody, { sizing: sizing() }))

  it("lists the steps in order, each with its title, formula, numbers and result", () => {
    expect(markup.indexOf("1. Lead time in months")).toBeLessThan(markup.indexOf("2. Chance of 0, 1, 2 demands while waiting"))
    expect(markup).toContain("Lm = lead time days / 30.44")
    expect(markup).toContain("= 40 / 30.44 = 1.31")
    expect(markup).toContain("The smallest stock covering 85% is 16 (covers 86.6%)")
    expect(markup).toContain("Fewer than 1 demand is expected")
    expect((markup.match(/data-testid="sizing-step"/g) ?? []).length).toBe(2)
  })

  it("draws a step's table", () => {
    expect(markup).toContain("<th")
    expect(markup).toContain(">Demands<")
    expect(markup).toContain(">0.64<")
  })

  it("keeps the raw trace in a Technical details section that starts closed", () => {
    expect(markup).toContain("Technical details")
    expect(markup).toContain("COMPOUND_POISSON_EXACT_TAIL")
    expect(markup).toMatch(/<details(?![^>]*\sopen)/)
  })

  it("says a simpler method answered when the chain has a step", () => {
    const withChain = renderToStaticMarkup(createElement(SizingCalculationBody, { sizing: sizing({ fallbackChain: ["FEW_EXPECTED_EVENTS_IN_LEAD_TIME"] }) }))
    expect(withChain).toContain("A simpler method answered: few expected events in lead time.")
    expect(markup).not.toContain("A simpler method answered")
  })
})

describe("the i button", () => {
  const button = (s: SizingInfo | undefined) => renderToStaticMarkup(createElement(SizingCalculationInfo, { sizing: s }))

  it("shows for any row with a calculation, similarity included", () => {
    expect(button(sizing())).toContain("sizing-calculation-button")
    expect(button(sizing({ methodUsed: "similarity", showDonors: true }))).toContain("sizing-calculation-button")
  })

  it("is absent with no sizing block or no calculation (an older backend)", () => {
    expect(button(undefined)).toBe("")
    expect(button(sizing({ calculation: null }))).toBe("")
  })
})
