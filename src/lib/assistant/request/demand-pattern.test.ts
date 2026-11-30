import { describe, expect, it } from "vitest"

import type { ApiPreviewLine } from "@/lib/api/assistant-requests"

import {
  classify,
  historyEnd,
  historyWindow,
  monthTable,
  patternSuggestion,
  planMonths,
  windowMonths,
  zScore,
  type MonthIssue,
} from "@/lib/assistant/request/demand-pattern"
import {
  answersOf,
  choiceOf,
  lineFromPreview,
  lineIssues,
  oarNeedsJustification,
  previewUsage,
  savingOf,
  withChoice,
  withPattern,
  withRequired,
  type OarLine,
  type UsageState,
} from "@/lib/assistant/request/lines"

/** 24 months ending 2026-03 from a list of quantities. */
function series(values: number[]): MonthIssue[] {
  return historyWindow(
    values.map((quantity, i) => {
      const index = 2024 * 12 + 3 + i // 2024-04 onwards
      return { month: `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`, issuedQuantity: quantity }
    }),
    "2026-03"
  )
}

// Real non-prod histories (plant 1300, Apr 2024 - Mar 2026).
const SEAL = [5, 0, 0, 0, 0, 0, 0, 5, 0, 0, 3, 1, 0, 0, 0, 5, 0, 0, 3, 0, 0, 1, 0, 0]
const ROLLER = [10, 14, 10, 37, 6, 12, 0, 0, 0, 0, 0, 0, 0, 0, 5, 7, 20, 6, 10, 0, 0, 0, 0, 0]
const FIRST_AID = [0, 0, 0, 0, 0, 0, 30, 0, 0, 0, 0, 0, 10, 0, 0, 0, 0, 0, 10, 0, 0, 0, 0, 0]
const FILTER = [15, 4, 17, 5, 1, 7, 13, 12, 17, 12, 8, 9, 10, 12, 11, 14, 7, 13, 5, 9, 10, 9, 7, 5]

describe("historyWindow", () => {
  it("fills missing months with 0 and counts back from the last month", () => {
    const out = historyWindow([{ month: "2026-02", issuedQuantity: 4 }], "2026-03", 3)
    expect(out).toEqual([
      { month: "2026-01", quantity: 0 },
      { month: "2026-02", quantity: 4 },
      { month: "2026-03", quantity: 0 },
    ])
  })

  it("reads the end month from the history header", () => {
    expect(historyEnd("2023-12..2026-10")).toBe("2026-10")
    expect(historyEnd(null)).toBeNull()
  })
})

describe("classify", () => {
  it("uses I07's cutoffs", () => {
    expect(classify(FILTER).pattern).toBe("SMOOTH")
    expect(classify(SEAL).pattern).toBe("INTERMITTENT")
    expect(classify(ROLLER).pattern).toBe("LUMPY")
    expect(classify(FIRST_AID).pattern).toBe("UNCLASSIFIED")
  })

  it("needs 5 issue months", () => {
    expect(classify([1, 0, 1, 0, 1, 0, 1, 0, 0, 0, 0, 0]).pattern).toBe("UNCLASSIFIED")
    expect(classify([1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 0, 0]).pattern).toBe("INTERMITTENT")
  })
})

describe("month table", () => {
  it("plans for the smallest count reaching the safety level", () => {
    // 50% a month over 3 months: 12.5 / 50 / 87.5 / 100 -> 3 at 90%, 2 at 80%.
    const table = monthTable(0.5, 3)
    expect(table.map((r) => Math.round(r.cumulative * 1000) / 1000)).toEqual([0.125, 0.5, 0.875, 1])
    expect(planMonths(table, 0.9)).toBe(3)
    expect(planMonths(table, 0.8)).toBe(2)
  })

  it("rounds a window up to whole months, between 1 and 12", () => {
    expect(windowMonths("2026-11-27", "2027-02-27")).toBe(3)
    expect(windowMonths("2026-11-27", "2027-02-28")).toBe(4)
    expect(windowMonths("2026-11-27", "2026-11-30")).toBe(1)
    expect(windowMonths("2026-11-27", "2029-01-01")).toBe(12)
    expect(windowMonths("2026-11-27", "2026-11-01")).toBeNull()
    expect(windowMonths("", "2027-01-01")).toBeNull()
  })
})

describe("patternSuggestion", () => {
  const held = { stockOnHand: 0, openPoQuantity: 0 }

  it("waits for the window on Smooth too", () => {
    const r = patternSuggestion({ series: series(FILTER), stockOnHand: 4, openPoQuantity: 0, windowStart: "", windowEnd: "" })
    expect(r.method).toBe("average")
    expect(r.needsWindow).toBe(true)
    expect(r.suggested).toBeNull()
  })

  it("sizes Smooth as the window's average use plus a buffer, held to one year's use", () => {
    const filter = (end: string) =>
      patternSuggestion({ series: series(FILTER), stockOnHand: 4, openPoQuantity: 0, windowStart: "2026-11-27", windowEnd: end })
    // 232 / 24 = 9.67 a month, sd 4.14. 3 months: 29 + 1.2816 x 4.14 x sqrt(3) = 38.2 -> 39, less 4.
    const three = filter("2027-02-27")
    expect(three.suggested).toBe(35)
    expect(three.buffer?.toFixed(1)).toBe("9.2")
    expect(three.ceiling).toBe(116)
    expect(filter("2027-05-27").suggested).toBe(67) // 58 + 13 -> 71, less 4
    const twelve = filter("2027-11-27") // 116 + 18.4 -> 135, held to 116
    expect([twelve.capped, twelve.target, twelve.suggested]).toEqual([true, 116, 112])
  })

  it("gives Erratic the bigger buffer", () => {
    const steady = Array(24).fill(10)
    const swinging = Array.from({ length: 24 }, (_, i) => (i % 2 ? 18 : 2))
    expect(classify(steady).pattern).toBe("SMOOTH")
    expect(classify(swinging).pattern).toBe("ERRATIC")
    const win = { ...held, windowStart: "2026-11-27", windowEnd: "2027-02-27" }
    const a = patternSuggestion({ series: series(steady), ...win })
    const b = patternSuggestion({ series: series(swinging), ...win })
    expect(a.suggested).toBe(30)
    expect(a.buffer).toBe(0)
    expect(b.suggested!).toBeGreaterThan(30)
  })

  it("takes z from the normal distribution, as Python's NormalDist", () => {
    expect(zScore(0.9).toFixed(4)).toBe("1.2816")
    expect(zScore(0.8).toFixed(4)).toBe("0.8416")
    expect(zScore(0.99).toFixed(4)).toBe("2.3263")
    expect(zScore(0.5)).toBe(0)
  })

  it("waits for the window on Intermittent", () => {
    const r = patternSuggestion({ series: series(SEAL), ...held, windowStart: "", windowEnd: "" })
    expect(r.needsWindow).toBe(true)
    expect(r.suggested).toBeNull()
  })

  it("sizes Intermittent by issue months in the window, held to the ceiling", () => {
    const three = patternSuggestion({ series: series(SEAL), ...held, windowStart: "2026-11-27", windowEnd: "2027-02-27" })
    expect(three.planMonths).toBe(2)
    expect(three.suggested).toBe(7) // 2 x 3.29 = 6.6 -> 7
    const six = patternSuggestion({ series: series(SEAL), ...held, windowStart: "2026-11-27", windowEnd: "2027-05-27" })
    expect(six.planMonths).toBe(3)
    expect(six.capped).toBe(false)
    expect(six.ceiling).toBe(11) // one year's use from the 24 months: 23 / 2
    expect(six.suggested).toBe(10) // 3 x 3.29 = 9.9 -> 10
    const twelve = patternSuggestion({ series: series(SEAL), ...held, windowStart: "2026-11-27", windowEnd: "2027-11-27" })
    expect([twelve.capped, twelve.suggested]).toEqual([true, 11])
  })

  it("gives Lumpy a guide from the median size", () => {
    const r = patternSuggestion({ series: series(ROLLER), ...held, windowStart: "2026-11-27", windowEnd: "2027-05-27" })
    expect(r.advisory).toBe(true)
    expect(r.largestMonth).toBe(37)
    expect(r.suggested).toBe(40) // 4 x 10
  })

  it("states the 24 months and the chance, word for word as the backend", () => {
    const win = (start: string, end: string) => ({ ...held, windowStart: start, windowEnd: end })
    expect(patternSuggestion({ series: series(FILTER), ...win("2026-11-27", "2027-02-27"), stockOnHand: 4 }).reason).toBe(
      "Last 24 months (Apr 2024 – Mar 2026): used steadily, 9.67 a month on average. For your 3-month window: 9.67 × 3 = 29, plus 9.2 in case use runs higher ≈ 39 (about a 90% chance of being enough). Minus 4 in stock or on order = 35."
    )
    expect(patternSuggestion({ series: series(FILTER), ...win("2026-11-27", "2027-11-27"), stockOnHand: 4 }).reason).toBe(
      "Last 24 months (Apr 2024 – Mar 2026): used steadily, 9.67 a month on average. For your 12-month window: 9.67 × 12 = 116, plus 18.4 in case use runs higher ≈ 135 (about a 90% chance of being enough), held to one year's use (116). Minus 4 in stock or on order = 112."
    )
    expect(patternSuggestion({ series: series(SEAL), ...win("2026-11-27", "2027-02-27") }).reason).toBe(
      "Last 24 months (Apr 2024 – Mar 2026): used in 7 of 24 months (a 29% chance in any month), about 3.3 each time. For your 3-month window, planning for 2 months of use has a 97% chance of being enough (90% needed): 2 × 3.3 ≈ 7. Minus 0 in stock or on order = 7."
    )
    expect(patternSuggestion({ series: series(SEAL), ...win("2026-11-27", "2027-05-27") }).reason).toBe(
      "Last 24 months (Apr 2024 – Mar 2026): used in 7 of 24 months (a 29% chance in any month), about 3.3 each time. For your 6-month window, planning for 3 months of use has a 93% chance of being enough (90% needed): 3 × 3.3 ≈ 10. Minus 0 in stock or on order = 10."
    )
    expect(patternSuggestion({ series: series(ROLLER), ...win("2026-11-27", "2027-05-27") }).reason).toBe(
      "Last 24 months (Apr 2024 – Mar 2026): used in 11 of 24 months (a 46% chance in any month), usually 10 at a time but up to 37 in a month, so amounts are hard to predict. Rough guide for your 6-month window: 4 months of use (92% chance of being enough) × 10 = 40. Minus 0 in stock or on order = 40."
    )
    expect(patternSuggestion({ series: series(FIRST_AID), ...win("2026-11-27", "2027-05-27") }).reason).toBe(
      "Last 24 months (Apr 2024 – Mar 2026): used in only 3 months. At least 5 are needed to see a pattern, so no quantity is suggested."
    )
  })

  it("suggests nothing without enough history", () => {
    const r = patternSuggestion({ series: series(FIRST_AID), ...held, windowStart: "2026-11-27", windowEnd: "2027-05-27" })
    expect(r.method).toBe("none")
    expect(r.suggested).toBeNull()
  })
})

/** An OAR row as the preview builds it: no stock, today's backend suggestion 5, price R 100. */
function oarRow(): OarLine {
  const preview: ApiPreviewLine = {
    materialId: "5000021964",
    materialDescription: "SEAL WINDOW LOADER",
    plant: "1300",
    kind: "i13",
    reason: "OAR",
    facts: { stockOnHand: "0", openPoQuantity: "0", averageMonthlyConsumption: "0.08", consumptionCount12m: 1 },
    unitExists: null,
    alsoMatched: null,
    suggestion: { quantity: "5", reason: "5 suggested.", windowStart: null, windowEnd: null, windowMonths: null },
    unitPrice: { price: "100.00", currency: "ZAR", missing: null, note: null },
  }
  return lineFromPreview(preview) as OarLine
}

const ready = (values: number[]): UsageState => ({ status: "ready", series: series(values) })
const dated = (line: OarLine, end: string): OarLine => ({ ...line, windowStart: "2026-11-27", windowEnd: end })

describe("withPattern (mock)", () => {
  it("shows loading until the usage arrives, then is idempotent", () => {
    const loading = withPattern(oarRow(), undefined)
    expect(loading.pattern).toEqual({ status: "loading" })
    expect(withPattern(loading, undefined)).toBe(loading)
    const done = withPattern(dated(withRequired(oarRow(), "10"), "2027-02-27"), ready(SEAL))
    expect(withPattern(done, ready(SEAL))).toBe(done)
  })

  it("does not force Use mine while the usage is loading", () => {
    // The backend has no suggestion for this row; typing a quantity mid-load must not lock "own".
    const noBackend = { ...oarRow(), suggested: null }
    const typed = withRequired(withPattern(noBackend, undefined), "10")
    expect(typed.choice).toBeNull()
    expect(choiceOf(typed)).toBeNull()
    const loaded = withPattern(dated(typed, "2027-02-27"), ready(SEAL))
    expect(loaded.suggested).toBe(7)
    expect(choiceOf(loaded)).toBeNull()
    expect(oarNeedsJustification(loaded)).toBe(false)
  })

  it("asks for the window before an Intermittent suggestion", () => {
    const row = withPattern(withRequired(oarRow(), "10"), ready(SEAL))
    expect(row.suggested).toBeNull()
    expect(choiceOf(row)).toBeNull()
    expect(oarNeedsJustification(row)).toBe(false)
    expect(lineIssues(row)).toContain("window start")
  })

  it("moves a locked Use N with the window", () => {
    let row = withPattern(dated(withRequired(oarRow(), "10"), "2027-02-27"), ready(SEAL))
    expect(row.suggested).toBe(7)
    row = withChoice(row, "suggested")
    expect(row.quantity).toBe("7")
    expect(savingOf(row)?.value).toBe(300) // (10 - 7) x R 100
    row = withPattern(dated(row, "2027-05-27"), ready(SEAL))
    expect(row.suggested).toBe(10)
    expect(row.quantity).toBe("10")
  })

  it("treats Lumpy as a guide: no reason, no saving", () => {
    let row = withPattern(dated(withRequired(oarRow(), "60"), "2027-05-27"), ready(ROLLER))
    expect(row.suggested).toBe(40)
    row = withChoice(row, "own")
    expect(oarNeedsJustification(row)).toBe(false)
    row = withChoice(row, "suggested")
    expect(savingOf(row)?.units).toBeNull()
  })

  it("uses the requester's number without a reason when there is no pattern", () => {
    const row = withPattern(dated(withRequired(oarRow(), "20"), "2027-05-27"), ready(FIRST_AID))
    expect(row.suggested).toBeNull()
    expect(choiceOf(row)).toBe("own")
    expect(row.quantity).toBe("20")
    expect(oarNeedsJustification(row)).toBe(false)
  })

  it("falls back to the backend's suggestion when the usage cannot be loaded", () => {
    const row = withPattern(withRequired(oarRow(), "10"), { status: "error", message: "offline" })
    expect(row.suggested).toBe(5)
    expect(row.pattern?.status).toBe("error")
  })
})

describe("the backend's pattern (preview.pattern)", () => {
  const sent = (values: number[]) => {
    const row = oarRow()
    const months = series(values)
    return { ...row, preview: { ...row.preview, pattern: { pattern: "INTERMITTENT", lastMonth: "2026-03", serviceLevel: 0.9, series: months } } }
  }

  it("sizes the row from the months the backend sent", () => {
    const row = sent(SEAL)
    const usage = previewUsage(row)
    expect(usage?.status).toBe("ready")
    const sized = withPattern(dated(withRequired(row, "10"), "2027-02-27"), usage!)
    expect(sized.suggested).toBe(7)
  })

  it("submits the number the screen showed, not the preview's", () => {
    const row = withChoice(withPattern(dated(withRequired(sent(SEAL), "10"), "2027-02-27"), previewUsage(sent(SEAL))!), "suggested")
    expect(answersOf(row).seenSuggestedQuantity).toBe("7")
    expect(answersOf(row).quantity).toBe("7")
  })

  it("rounds down after taking off fractional stock", () => {
    const r = patternSuggestion({ series: series(SEAL), stockOnHand: 2.5, openPoQuantity: 0, windowStart: "2026-11-27", windowEnd: "2027-02-27" })
    expect(r.suggested).toBe(4)
  })
})
