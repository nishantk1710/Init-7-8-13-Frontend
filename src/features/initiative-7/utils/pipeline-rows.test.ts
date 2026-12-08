import { describe, expect, it } from "vitest"

import type { Recommendation } from "@/features/initiative-7/types/inventory"
import type { ApiReverseRequestListItem } from "@/features/initiative-7/types/reverse-conversion"
import {
  PIPELINE_TYPES,
  byLongestWaiting,
  fromRecommendation,
  fromRequest,
  matchesSearch,
  recommendationType,
} from "./pipeline-rows"

function rec(overrides: Partial<Recommendation> = {}): Recommendation {
  return {
    id: "42",
    material: { materialId: "5000081531", materialCode: "5000081531", description: "KEY SKIRT SIZE4" },
    isOar: false,
    risk: "low",
    status: "In Approval",
    generatedAt: "2026-11-01T00:00:00Z",
    updatedAt: "2026-11-17T00:00:00Z",
    pendingRole: "Engineering Manager",
    chainIndex: 1,
    routeLength: 4,
    ...overrides,
  } as Recommendation
}

function request(overrides: Partial<ApiReverseRequestListItem> = {}): ApiReverseRequestListItem {
  return {
    id: 7,
    material: "5000020373",
    plant: "1300",
    description: null,
    status: "PENDING_APPROVAL",
    pending_role: "Inventory Controller",
    route: ["Inventory Controller", "Engineering Manager", "Commercial Manager", "Finance"],
    chain_index: 0,
    confidence: null,
    stock_value: "0",
    submitted_by: "planner",
    submitted_at: "2026-11-26T08:00:00Z",
    updated_at: "2026-11-27T08:00:00Z",
    ...overrides,
  } as ApiReverseRequestListItem
}

describe("the Pipeline's type, in the Recommendations page's words", () => {
  it("offers the three types in the Recommendations page's order", () => {
    expect([...PIPELINE_TYPES]).toEqual(["OAR to Stock item", "Stock item to OAR", "Stock item"])
  })

  it("calls a recommendation on an OAR material OAR to Stock item, any other Stock item", () => {
    expect(recommendationType({ isOar: true })).toBe("OAR to Stock item")
    expect(recommendationType({ isOar: false })).toBe("Stock item")
    expect(recommendationType({ isOar: null })).toBe("Stock item")
    expect(recommendationType({})).toBe("Stock item")
  })

  it("calls every Convert to OAR request Stock item to OAR", () => {
    expect(fromRequest(request()).type).toBe("Stock item to OAR")
  })
})

describe("one row shape for both", () => {
  it("keeps a recommendation's risk, chain position and detail link", () => {
    const row = fromRecommendation(rec(), "PENDING_APPROVAL")
    expect(row).toMatchObject({
      key: "rec-42",
      href: "/inventory-planning/recommendations/42",
      rawStatus: "PENDING_APPROVAL",
      risk: "low",
      pendingRole: "Engineering Manager",
      done: 1,
      of: 4,
      updatedAt: "2026-11-17T00:00:00Z",
    })
  })

  it("gives a request no risk, opens its decision page, and falls back to the number for a missing description", () => {
    const row = fromRequest(request())
    expect(row.key).toBe("request-7")
    expect(row.risk).toBeNull()
    expect(row.href).toContain("5000020373")
    expect(row.material.description).toBe("5000020373")
    expect(row).toMatchObject({ done: 0, of: 4, submittedAt: "2026-11-26T08:00:00Z", updatedAt: "2026-11-27T08:00:00Z" })
  })

  it("never lets a recommendation and a request on the same material collide", () => {
    const a = fromRecommendation(rec({ id: "7" }), "PENDING_APPROVAL")
    const b = fromRequest(request({ id: 7 }))
    expect(a.key).not.toBe(b.key)
  })
})

describe("order and search", () => {
  it("puts the longest waiting first, whatever its type", () => {
    const older = fromRequest(request({ updated_at: "2026-11-01T00:00:00Z" }))
    const newer = fromRecommendation(rec({ updatedAt: "2026-11-20T00:00:00Z" }), "PENDING_APPROVAL")
    expect([newer, older].sort(byLongestWaiting).map((r) => r.key)).toEqual([older.key, newer.key])
  })

  it("matches the material number or description, ignoring case", () => {
    const row = fromRecommendation(rec(), "PENDING_APPROVAL")
    expect(matchesSearch(row, "")).toBe(true)
    expect(matchesSearch(row, "skirt")).toBe(true)
    expect(matchesSearch(row, "500008")).toBe(true)
    expect(matchesSearch(row, "valve")).toBe(false)
  })
})
