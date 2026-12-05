import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import type { Recommendation } from "@/features/initiative-7/types/inventory"

import { ValueChangeFigure } from "./value-change-figure"

const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el)

function rec(workingCapitalImpact: number | null): Recommendation {
  return {
    factors: [],
    current: { rop: 5, maxStock: 8, safetyStock: null },
    recommended: { rop: 10, maxStock: 15, safetyStock: null },
    workingCapitalImpact,
    workingCapitalCurrency: "ZAR",
  } as unknown as Recommendation
}

describe("the report tables' Value change", () => {
  it("is the Recommendations page's figure: released in green, tied up in amber, unsigned", () => {
    const released = html(createElement(ValueChangeFigure, { rec: rec(500) }))
    expect(released).toContain("text-success")
    expect(released).toContain("500")
    const tiedUp = html(createElement(ValueChangeFigure, { rec: rec(-700) }))
    expect(tiedUp).toContain("text-warning")
    expect(tiedUp).not.toContain("-700")
  })

  it("says not available rather than showing a 0 it never worked out", () => {
    expect(html(createElement(ValueChangeFigure, { rec: rec(null) }))).toContain("not available")
  })
})
