import { describe, expect, it } from "vitest"

import { adoptionCards } from "./adoption-status-cards"

describe("adoptionCards", () => {
  const cards = adoptionCards({ adopted: 12, partiallyAdopted: 5, notAdopted: 3, pending: 18, notReviewed: 42 })

  it("has the five blocks in order, Not reviewed included", () => {
    expect(cards.map((c) => [c.label, c.count])).toEqual([
      ["Adopted", 12],
      ["Partially adopted", 5],
      ["Not adopted", 3],
      ["Pending", 18],
      ["Not reviewed", 42],
    ])
  })

  it("says Pending is only what every role approved and is waiting on SAP", () => {
    expect(cards.find((c) => c.label === "Pending")?.hint).toBe("Approved by every role, waiting on SAP")
  })

  it("no longer describes partial adoption as being close to the approved value", () => {
    expect(cards.map((c) => c.hint).join(" ")).not.toMatch(/close|%/i)
  })

  it("is blue, never the indigo primary, and every card explains itself", () => {
    expect(cards.map((c) => c.tone)).not.toContain("info")
    expect(cards.find((c) => c.label === "Not reviewed")?.tone).toBe("action")
    for (const card of cards) expect(card.how.length).toBeGreaterThan(0)
  })
})
