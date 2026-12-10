import { describe, expect, it } from "vitest"

import { generatedBeforeToday } from "./report-freshness"

const now = new Date("2026-12-10T09:00:00Z") // 11:00 on 10 Dec in Johannesburg

describe("generatedBeforeToday (South African days)", () => {
  it("a report generated earlier today is today's", () => {
    expect(generatedBeforeToday("2026-12-10T06:00:00Z", now)).toBe(false)
  })

  it("one from an earlier day is not", () => {
    expect(generatedBeforeToday("2026-12-07T12:00:00Z", now)).toBe(true)
  })

  it("the day turns at midnight in Johannesburg, not UTC", () => {
    // 23:00 UTC on 9 Dec is 01:00 on 10 Dec in Johannesburg: today.
    expect(generatedBeforeToday("2026-12-09T23:00:00Z", now)).toBe(false)
    // 21:30 UTC on 9 Dec is 23:30 on 9 Dec there: yesterday.
    expect(generatedBeforeToday("2026-12-09T21:30:00Z", now)).toBe(true)
  })

  it("an unreadable timestamp counts as earlier", () => {
    expect(generatedBeforeToday("not a date", now)).toBe(true)
  })
})
