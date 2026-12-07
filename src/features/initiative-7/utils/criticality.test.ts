import { describe, expect, it } from "vitest"

import { CRITICALITY_TIERS } from "@/features/initiative-7/types/criticality"
import { TIER_CLASSES, TIER_LABEL } from "./criticality"

describe("tier display", () => {
  it("labels and colours every tier, each with its own colour", () => {
    for (const tier of CRITICALITY_TIERS) {
      expect(TIER_LABEL[tier]).toBeTruthy()
      expect(TIER_CLASSES[tier]).toBeTruthy()
    }
    expect(new Set(Object.values(TIER_CLASSES)).size).toBe(CRITICALITY_TIERS.length)
  })

  it("uses theme tokens, never a hard-coded colour", () => {
    for (const classes of Object.values(TIER_CLASSES)) expect(classes).not.toMatch(/#[0-9a-f]{3,8}/i)
  })
})
