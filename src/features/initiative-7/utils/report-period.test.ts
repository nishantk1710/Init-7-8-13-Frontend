import { describe, expect, it } from "vitest"

import { SNAPSHOT_QUARTER } from "@/features/initiative-7/utils/quarterly-snapshot"
import { isQuarterLabel, landingReports } from "./report-period"

describe("which labels are report quarters", () => {
  it("calls Q<n> <year> a quarter and nothing else", () => {
    expect(isQuarterLabel("Q4 2026")).toBe(true)
    expect(isQuarterLabel("Q1 2027")).toBe(true)
    expect(isQuarterLabel("Oct 2026")).toBe(false)
    expect(isQuarterLabel("Q5 2026")).toBe(false)
  })
})

describe("the reports the page lists", () => {
  const generated = ["Q1 2026", "Oct 2026", "Sep 2026", "Q4 2025", "Dec 2025", "Q3 2026", "Q4 2026"]

  it("lists every generated quarter, newest first, with the Q2 snapshot always offered", () => {
    const quarters = landingReports(generated)
    expect(quarters).toEqual(["Q4 2026", "Q3 2026", "Q2 2026", "Q1 2026", "Q4 2025"])
    expect(quarters).toContain(SNAPSHOT_QUARTER)
  })

  it("never lists an old saved monthly report", () => {
    expect(landingReports(generated).every(isQuarterLabel)).toBe(true)
    expect(landingReports(["Oct 2026", "Sep 2026"])).toEqual([SNAPSHOT_QUARTER])
  })

  it("shows only the Q2 snapshot when no quarter has been generated", () => {
    expect(landingReports([])).toEqual([SNAPSHOT_QUARTER])
  })
})
