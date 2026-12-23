import { describe, expect, it } from "vitest"

import { sentences } from "@/lib/assistant/request/sentences"

describe("sentences", () => {
  it("splits the pattern reason into its sentences, keeping decimals and ranges whole", () => {
    const reason =
      "Last 24 months (Jun 2024 – May 2026): used steadily, 8.33 a month on average. For your 3-month window: 8.33 × 3 = 25, plus 13.7 in case use runs higher ≈ 39 (about a 90% chance of being enough). Suggested 39: the plan for your window, before stock and open PO. No stock or open PO, so all 39 would be a new PR."
    expect(sentences(reason)).toEqual([
      "Last 24 months (Jun 2024 – May 2026): used steadily, 8.33 a month on average.",
      "For your 3-month window: 8.33 × 3 = 25, plus 13.7 in case use runs higher ≈ 39 (about a 90% chance of being enough).",
      "Suggested 39: the plan for your window, before stock and open PO.",
      "No stock or open PO, so all 39 would be a new PR.",
    ])
  })

  it("keeps a single sentence and drops blanks", () => {
    expect(sentences("Cost: R 2,326.50 per unit.")).toEqual(["Cost: R 2,326.50 per unit."])
    expect(sentences("  ")).toEqual([])
  })
})
