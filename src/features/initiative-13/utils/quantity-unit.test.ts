import { describe, expect, it } from "vitest"

import { quantityText, unitFor } from "./quantity-unit"

describe("a quantity with its unit (user, 9 Dec 2026)", () => {
  it("draws the base unit beside a quantity", () => {
    expect(quantityText(4, "EA")).toBe("4 EA")
    expect(quantityText("1250.5", " KG ")).toBe("1,250.5 KG")
  })

  it("a zero is only 0, with no unit", () => {
    expect(quantityText(0, "EA")).toBe("0")
    expect(quantityText("0.000", "EA")).toBe("0")
    expect(unitFor(0, "EA")).toBeNull()
  })

  it("no unit when SAP holds none, and nothing when there is no quantity", () => {
    expect(quantityText(4, null)).toBe("4")
    expect(quantityText(4, "  ")).toBe("4")
    expect(quantityText(null, "EA")).toBe("")
    expect(unitFor(undefined, "EA")).toBeNull()
  })
})
