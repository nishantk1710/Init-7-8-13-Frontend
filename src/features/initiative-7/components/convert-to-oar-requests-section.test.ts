import { describe, expect, it } from "vitest"

import { requestsInTab } from "@/features/initiative-7/components/convert-to-oar-requests-section"
import type { ApiReverseRequestListItem } from "@/features/initiative-7/types/reverse-conversion"

function item(id: number, status: string, updated_at: string): ApiReverseRequestListItem {
  return {
    id,
    material: `M${id}`,
    plant: "1300",
    description: null,
    status,
    pending_role: "Inventory Controller",
    route: ["Inventory Controller", "Engineering Head", "Plant Head", "Commercial Head"],
    chain_index: 0,
    confidence: null,
    stock_value: "0",
    submitted_by: "planner",
    submitted_at: updated_at,
    updated_at,
  } as ApiReverseRequestListItem
}

describe("requestsInTab", () => {
  const all = [
    item(1, "PENDING_APPROVAL", "2026-12-01T10:00:00Z"),
    item(2, "REJECTED", "2026-12-02T10:00:00Z"),
    item(3, "SAP_EXECUTION_PENDING", "2026-12-03T10:00:00Z"),
    item(4, "SENT_BACK", "2026-12-04T10:00:00Z"),
    item(5, "HELD", "2026-12-05T10:00:00Z"),
  ]

  it("Pending holds requests in the chain, held ones included, newest first", () => {
    expect(requestsInTab(all, "pending").map((r) => r.id)).toEqual([5, 1])
  })

  it("puts each other outcome in its own tab", () => {
    expect(requestsInTab(all, "returned").map((r) => r.id)).toEqual([4])
    expect(requestsInTab(all, "approved").map((r) => r.id)).toEqual([3])
    expect(requestsInTab(all, "rejected").map((r) => r.id)).toEqual([2])
  })
})
