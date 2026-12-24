import { describe, expect, it } from "vitest"

import type { I13Facts } from "@/lib/api/assistant-facts"
import type { ApiSaving } from "@/lib/api/assistant-requests"
import { optionOf, sessionDecisionView } from "@/lib/assistant/session-decision"

const facts = { flow: "i13", stockOnHand: "4", openPoQuantity: "2" } as unknown as I13Facts

const saving: ApiSaving = {
  requiredQuantity: "19",
  suggestedQuantity: "16",
  finalQuantity: "16",
  quantityChoice: "suggested",
  unitsSaved: "3",
  unitPrice: "2725.20",
  currency: "ZAR",
  valueSaved: "8175.60",
  priceNote: null,
}

describe("optionOf: how a quantity is met", () => {
  it("takes stock first, then open PO, the rest a new PR, and costs the new PR only", () => {
    const o = optionOf("own", 19, 4, 2, 10)
    expect(o.formula).toBe("(Stock 4 + Open PO 2) + New PR 13 = 19")
    expect(o.newPrCost).toBe(130)
  })

  it("needs no new PR when stock and open PO cover it", () => {
    expect(optionOf("suggested", 3, 4, 2, 10)).toMatchObject({ fromStock: 3, fromPo: 0, newPr: 0, newPrCost: 0 })
  })
})

describe("sessionDecisionView", () => {
  it("shows the suggestion taken, mine not taken, and the saving as recorded", () => {
    const v = sessionDecisionView({ facts, saving, plannedQuantity: "16" })
    expect([v.needed, v.suggested, v.reserved]).toEqual([19, 16, 16])
    expect(v.chosen?.label).toBe("Use suggested")
    expect(v.chosen?.formula).toBe("(Stock 4 + Open PO 2) + New PR 10 = 16")
    expect(v.other?.label).toBe("Use mine")
    expect(v.other?.newPr).toBe(13)
    expect(v.saved).toEqual({ units: 3, value: 8175.6 })
  })

  it("compares against the suggestion when mine was used", () => {
    const v = sessionDecisionView({ facts, saving: { ...saving, quantityChoice: "own", finalQuantity: "19", unitsSaved: "0", valueSaved: "0" }, plannedQuantity: null })
    expect(v.chosen?.label).toBe("Use mine")
    expect(v.other?.quantity).toBe(16)
  })

  it("has no other option, and no saving, without a suggestion", () => {
    const v = sessionDecisionView({ facts, saving: { ...saving, suggestedQuantity: null, unitsSaved: null, quantityChoice: "own", finalQuantity: "19" }, plannedQuantity: null })
    expect(v.other).toBeNull()
    expect(v.saved).toBeNull()
  })

  it("falls back to the plan's quantity and shows no choice for an older session", () => {
    const v = sessionDecisionView({ facts, saving: null, plannedQuantity: "5" })
    expect(v.reserved).toBe(5)
    expect(v.chosen).toBeNull()
  })
})
