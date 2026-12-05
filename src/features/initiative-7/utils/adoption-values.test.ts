import { describe, expect, it } from "vitest"

import { mapAdoptionListItem, type AdoptionFieldLine } from "@/features/initiative-7/services/i7-api"
import type { ApiAdoptionListItem } from "@/features/initiative-7/types/api"

import { fieldResult, valueChangeKind } from "./adoption-values"

function field(overrides: Partial<AdoptionFieldLine> = {}): AdoptionFieldLine {
  return {
    key: "reorder_point",
    label: "Reorder point",
    expected: "10",
    before: "5",
    now: "6",
    changedOn: null,
    changedTime: null,
    daysAfter: null,
    matched: false,
    toward: true,
    direction: "up",
    ...overrides,
  }
}

describe("fieldResult (directional: the backend decides, this only words it)", () => {
  it("an increase SAP took part of the way is partial", () => {
    expect(fieldResult(field())).toEqual({ label: "Increased, not to the approved value", tone: "warning" })
  })

  it("a decrease SAP took part of the way is partial", () => {
    expect(fieldResult(field({ expected: "5", before: "10", now: "8", direction: "down" })).label).toBe(
      "Decreased, not to the approved value",
    )
  })

  it("the approved value is adopted", () => {
    expect(fieldResult(field({ now: "10", matched: true, toward: false })).tone).toBe("success")
  })

  it("an unchanged value and a move the other way are told apart", () => {
    expect(fieldResult(field({ now: "5", toward: false })).label).toBe("Not changed")
    expect(fieldResult(field({ now: "3", toward: false })).label).toBe("Moved the other way")
  })

  it("never words a result as a percentage", () => {
    for (const f of [field(), field({ now: "5", toward: false }), field({ now: "10", matched: true })]) {
      expect(fieldResult(f).label).not.toMatch(/%/)
    }
  })
})

describe("valueChangeKind", () => {
  it("keeps the backend's sign: positive released, negative tied up, null not available", () => {
    expect(valueChangeKind(500)).toEqual({ kind: "released", amount: 500 })
    expect(valueChangeKind(-700)).toEqual({ kind: "tied-up", amount: 700 })
    expect(valueChangeKind(0)).toEqual({ kind: "unchanged", amount: 0 })
    expect(valueChangeKind(null)).toEqual({ kind: "none" })
  })
})

describe("mapAdoptionListItem values", () => {
  const base: ApiAdoptionListItem = {
    recommendation_id: "REC-STD-M1-1300",
    sap_material_number: "M1",
    sap_plant_code: "1300",
    description: "Bearing, ball 6205-2RS",
    status: "PARTIALLY_ADOPTED",
    is_conversion_adoption: false,
    detail: "",
    values: {
      unit_price: "100.0000",
      currency: "ZAR",
      before: { rop: "5", max_stock: "8", rop_value_change: null, max_stock_value_change: null },
      system_recommended: { rop: "12", max_stock: "20", rop_value_change: "-700", max_stock_value_change: "-1200" },
      approved: { rop: "10", max_stock: "15", rop_value_change: "-500", max_stock_value_change: "-700" },
      adjusted: true,
      sap_now: { rop: "6", max_stock: "8", rop_value_change: "-100", max_stock_value_change: "0" },
    },
  }

  it("keeps the system recommendation and SAP's actual values apart, as numbers", () => {
    const row = mapAdoptionListItem(base)
    expect(row.description).toBe("Bearing, ball 6205-2RS")
    expect(row.values?.systemRecommended).toEqual({ rop: 12, maxStock: 20, ropValueChange: -700, maxStockValueChange: -1200 })
    expect(row.values?.sapNow).toEqual({ rop: 6, maxStock: 8, ropValueChange: -100, maxStockValueChange: 0 })
    expect(row.values?.adjusted).toBe(true)
  })

  it("has no SAP values before the hand-over, and no values at all from an older backend", () => {
    expect(mapAdoptionListItem({ ...base, values: { ...base.values!, sap_now: null } }).values?.sapNow).toBeNull()
    expect(mapAdoptionListItem({ ...base, values: undefined }).values).toBeNull()
  })
})

describe("adoptionRecommendationType", () => {
  it("words the three types as the Recommendations page does, with a fallback for an older backend", async () => {
    const { adoptionRecommendationType } = await import("@/features/initiative-7/services/i7-api")
    expect(adoptionRecommendationType("STOCK_ITEM", false)).toBe("Stock item")
    expect(adoptionRecommendationType("OAR_TO_STOCK", true)).toBe("OAR to Stock item")
    expect(adoptionRecommendationType("STOCK_TO_OAR", false)).toBe("Stock item to OAR")
    expect(adoptionRecommendationType(undefined, true)).toBe("OAR to Stock item")
    expect(adoptionRecommendationType(undefined, false)).toBe("Stock item")
  })
})
