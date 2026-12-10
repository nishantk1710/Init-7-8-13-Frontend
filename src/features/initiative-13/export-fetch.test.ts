import { describe, expect, it } from "vitest"

import type { ApiList } from "@/lib/api/client"

import { datedFilename, EXPORT_ROW_LIMIT, exportedMessage, exportLabel, fetchUpTo } from "./export-fetch"

/** A route over `count` numbered rows, recording each request it serves. */
function route(count: number, { withTotal = true } = {}) {
  const calls: Array<{ limit: number; offset: number }> = []
  const page = async (limit: number, offset: number): Promise<ApiList<number>> => {
    calls.push({ limit, offset })
    const items = Array.from({ length: Math.max(0, Math.min(limit, count - offset)) }, (_, i) => offset + i)
    return { items, total: withTotal ? count : null, headers: new Headers() }
  }
  return { page, calls }
}

describe("fetchUpTo: the first EXPORT_ROW_LIMIT rows, several pages at once (user, 10 Dec 2026)", () => {
  it("a small set is one request, and its total is what came back", async () => {
    const { page, calls } = route(812)
    const result = await fetchUpTo(page, 1000)
    expect(result.rows).toHaveLength(812)
    expect(result.total).toBe(812)
    expect(calls).toEqual([{ limit: 1000, offset: 0 }])
  })

  it("stops at the limit, in the screen's order, and keeps the full count", async () => {
    const { page, calls } = route(42_118)
    const result = await fetchUpTo(page, 1000)
    expect(result.rows).toHaveLength(EXPORT_ROW_LIMIT)
    expect(result.rows[0]).toBe(0)
    expect(result.rows.at(-1)).toBe(EXPORT_ROW_LIMIT - 1)
    expect(result.total).toBe(42_118)
    expect(calls.map((c) => c.offset)).toEqual([0, 1000, 2000, 3000, 4000])
  })

  it("never asks for more than the limit when the page size is larger", async () => {
    const { page, calls } = route(20_000)
    const result = await fetchUpTo(page, 5000)
    expect(result.rows).toHaveLength(EXPORT_ROW_LIMIT)
    expect(calls).toEqual([{ limit: 5000, offset: 0 }])
  })

  it("asks only for what is left on the last page", async () => {
    const { page, calls } = route(2_500)
    await fetchUpTo(page, 1000)
    expect(calls.at(-1)).toEqual({ limit: 500, offset: 2000 })
  })

  it("a route with no total is paged one by one, up to the limit", async () => {
    const { page, calls } = route(9_000, { withTotal: false })
    const result = await fetchUpTo(page, 2000)
    expect(result.rows).toHaveLength(EXPORT_ROW_LIMIT)
    expect(result.total).toBeNull()
    expect(calls.map((c) => c.offset)).toEqual([0, 2000, 4000])
  })
})

describe("what the export says", () => {
  it("the whole set", () => {
    expect(exportedMessage(812, 812)).toBe("Exported 812 rows.")
    expect(exportedMessage(1, 1)).toBe("Exported 1 row.")
  })

  it("only the first rows, and how to narrow it", () => {
    expect(exportedMessage(5000, 42_118)).toBe(
      "Exported the first 5,000 of 42,118 rows. Filter by plant or material to narrow it."
    )
    expect(exportedMessage(5000, null)).toMatch(/^Exported the first 5,000 rows\./)
  })

  it("the label warns before the click when the page knows the total is larger", () => {
    expect(exportLabel(42_118)).toBe("Export first 5,000")
    expect(exportLabel(5000)).toBe("Export Excel")
    expect(exportLabel(null)).toBe("Export Excel")
    expect(exportLabel(undefined)).toBe("Export Excel")
  })

  it("the file is named for the day it was exported, in South African time", () => {
    // 23:30 UTC on 9 Dec is already 10 Dec in Johannesburg.
    expect(datedFilename("oar-exceptions.xlsx", new Date("2026-12-09T23:30:00Z"))).toBe("oar-exceptions-2026-12-10.xlsx")
  })
})
