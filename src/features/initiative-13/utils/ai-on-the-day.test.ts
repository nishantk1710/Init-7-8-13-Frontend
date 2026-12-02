import { describe, expect, it } from "vitest"

import {
  cellLine,
  formatSignedQty,
  monthLabel,
  movesTotal,
  outcomeTone,
  patternLabel,
} from "@/features/initiative-13/utils/ai-on-the-day"
import { toAiOnTheDay, toAiOnTheDayDetail, toAiOnTheDayTotals } from "@/lib/api/i13-ai-on-the-day"

describe("AI on the day: words and tones", () => {
  it("shows a lower suggestion as the good news and the rest as information", () => {
    expect(outcomeTone("AI lower")).toBe("healthy")
    expect(outcomeTone("AI higher")).toBe("primary")
    expect(outcomeTone("Guide only")).toBe("neutral")
    expect(outcomeTone("Not enough history")).toBe("neutral")
  })

  it("names the patterns as the request screen does", () => {
    expect(patternLabel("SMOOTH")).toBe("Smooth")
    expect(patternLabel("UNCLASSIFIED")).toBe("Not enough history")
  })

  it("writes the cell line, a guide as a guide, nothing without a suggestion", () => {
    expect(cellLine({ suggested: 12, reservedQuantity: 40, advisory: false })).toBe("AI 12 vs 40 reserved")
    expect(cellLine({ suggested: 20, reservedQuantity: 40, advisory: true })).toBe("Guide 20 vs 40 reserved")
    expect(cellLine({ suggested: null, reservedQuantity: 40, advisory: false })).toBeNull()
  })

  it("formats months and signed changes", () => {
    expect(monthLabel("2026-05")).toBe("May 2026")
    expect(formatSignedQty(-7)).toBe("−7")
    expect(formatSignedQty(3)).toBe("+3")
    expect(movesTotal([{ quantity: -3 }, { quantity: 10 }, { quantity: null }])).toBe(7)
  })
})

describe("AI on the day: the API's shapes", () => {
  it("reads the ledger column, and null where the row was not sized", () => {
    expect(toAiOnTheDay(null)).toBeNull()
    expect(
      toAiOnTheDay({
        outcome: "AI lower",
        pattern: "SMOOTH",
        suggested: 12,
        reserved_quantity: "40.000",
        difference: "28.000",
        saving_quantity: "28.000",
        saving_value: "35000.00",
        currency: "ZAR",
        advisory: false,
        created_on: "2026-11-12",
        created_on_basis: "CRDAT",
        capture_kind: "Rebuilt",
      })
    ).toEqual({
      outcome: "AI lower",
      pattern: "SMOOTH",
      suggested: 12,
      reservedQuantity: 40,
      difference: 28,
      savingQuantity: 28,
      savingValue: 35000,
      currency: "ZAR",
      advisory: false,
      createdOn: "2026-11-12",
      createdOnBasis: "CRDAT",
      captureKind: "Rebuilt",
    })
  })

  it("reads the working with its months and PO lines", () => {
    const d = toAiOnTheDayDetail({
      outcome: "Not enough history",
      pattern: "UNCLASSIFIED",
      suggested: null,
      reserved_quantity: "20",
      created_on: "2026-11-12",
      series: [{ month: "2024-11", quantity: 0 }, { month: "2024-12", quantity: 30 }],
      po_lines: [{ po_number: "4100110190", po_item: "2090", state: "OPEN", counted: "0", note: "Created on or after the day" }],
      moves_after: [{ movement_type: "261", count: 2, quantity: "-5" }],
      open_po_on_day: "0",
      held: 0,
      reason: "Last 24 months …",
    })
    expect(d.suggested).toBeNull()
    expect(d.series).toEqual([
      { month: "2024-11", quantity: 0 },
      { month: "2024-12", quantity: 30 },
    ])
    expect(d.poLines[0]).toMatchObject({ poNumber: "4100110190", poItem: "2090", counted: 0 })
    expect(d.movesAfter[0]).toEqual({ movementType: "261", count: 2, quantity: -5 })
  })

  it("reads the card, off when the backend says so", () => {
    expect(toAiOnTheDayTotals({ enabled: false }).enabled).toBe(false)
    const t = toAiOnTheDayTotals({ enabled: true, lines: 14, ai_lower: 3, saving_value: "12500.00", go_live_date: "2026-11-09" })
    expect(t).toMatchObject({ enabled: true, lines: 14, aiLower: 3, savingValue: 12500, goLiveDate: "2026-11-09" })
  })
})
