import { describe, expect, it } from "vitest"

import { quarterOf, recentQuarters } from "./report-period"

describe("report quarters follow the pipeline cycle, starting in December", () => {
  it("puts the run of 1 December 2026 in Q1 2027", () => {
    expect(quarterOf(new Date(2026, 11, 1))).toEqual({ quarter: 1, year: 2027 })
    expect(quarterOf(new Date(2027, 1, 28))).toEqual({ quarter: 1, year: 2027 })
    expect(quarterOf(new Date(2027, 2, 1))).toEqual({ quarter: 2, year: 2027 })
    expect(quarterOf(new Date(2027, 5, 1))).toEqual({ quarter: 3, year: 2027 })
    expect(quarterOf(new Date(2027, 8, 1))).toEqual({ quarter: 4, year: 2027 })
    expect(quarterOf(new Date(2027, 10, 30))).toEqual({ quarter: 4, year: 2027 })
  })

  it("lists the current quarter and the ones before it, newest first", () => {
    expect(recentQuarters(new Date(2026, 11, 5), 3)).toEqual(["Q1 2027", "Q4 2026", "Q3 2026"])
  })
})
