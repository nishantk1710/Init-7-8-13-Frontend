import { describe, expect, it } from "vitest"

import { mapQuarterPeriods } from "@/features/initiative-7/services/i7-api"
import { generateLatestLabel } from "./report-period"

const periods = mapQuarterPeriods({
  current: "Q1 2027",
  latest_closed: "Q4 2026",
  items: [
    { quarter: "Q1 2027", period_start: "2026-12-01", period_end: "2027-02-28", closed: false },
    { quarter: "Q4 2026", period_start: "2026-09-01", period_end: "2026-11-30", closed: true },
  ],
})

describe("report quarters come from the backend, never computed in the UI", () => {
  it("maps the periods response to camelCase", () => {
    expect(periods.latestClosed).toBe("Q4 2026")
    expect(periods.items[1]).toEqual({ quarter: "Q4 2026", periodStart: "2026-09-01", periodEnd: "2026-11-30", closed: true })
  })

  it("names the latest closed quarter and its dates on the generate button", () => {
    expect(generateLatestLabel(periods)).toBe("Generate Q4 2026 report (1 Sep 2026 – 30 Nov 2026)")
  })

  it("falls back to generic wording until the backend has answered", () => {
    expect(generateLatestLabel(null)).toBe("Generate latest closed quarter")
  })
})

describe("a report's material lists are read from the report, not the live list", () => {
  it("goes to the report's materials endpoint when a report quarter is given", async () => {
    const { recommendationListUrl } = await import("@/features/initiative-7/services/i7-api")
    expect(recommendationListUrl({ reportQuarter: "Q4 2026", adoptedInSap: true, page: 1 })).toBe(
      "/v1/i7/reports/quarterly/Q4%202026/materials?page=1&adopted_in_sap=true",
    )
    expect(recommendationListUrl({ adoptedInSap: true })).toBe("/v1/i7/recommendations?adopted_in_sap=true")
  })
})
