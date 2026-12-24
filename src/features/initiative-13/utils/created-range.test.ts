import { describe, expect, it } from "vitest"

import {
  poCreatedRangeQuery,
  createdDatesMissing,
  createdRangeQuery,
  isoDay,
  periodText,
  quickRange,
  quickRangeOf,
  saToday,
} from "@/features/initiative-13/utils/created-range"

describe("isoDay", () => {
  it("keeps a real YYYY-MM-DD day only", () => {
    expect(isoDay("2026-12-10")).toBe("2026-12-10")
    expect(isoDay("2026-02-30")).toBeUndefined()
    expect(isoDay("10/12/2026")).toBeUndefined()
    expect(isoDay("")).toBeUndefined()
    expect(isoDay(undefined)).toBeUndefined()
  })
})

describe("createdRangeQuery", () => {
  it("drops invalid days and puts a reversed range right", () => {
    expect(createdRangeQuery("2026-12-10", "2026-12-01")).toEqual({ createdFrom: "2026-12-01", createdTo: "2026-12-10" })
    expect(createdRangeQuery("nonsense", "2026-12-01")).toEqual({ createdFrom: undefined, createdTo: "2026-12-01" })
    expect(createdRangeQuery(undefined, undefined)).toEqual({ createdFrom: undefined, createdTo: undefined })
  })
})

describe("quick ranges", () => {
  it("end today and include it", () => {
    expect(quickRange("last7", "2026-12-10")).toEqual({ createdFrom: "2026-12-04", createdTo: "2026-12-10" })
    expect(quickRange("last30", "2026-12-10")).toEqual({ createdFrom: "2026-11-11", createdTo: "2026-12-10" })
    expect(quickRange("thisMonth", "2026-12-10")).toEqual({ createdFrom: "2026-12-01", createdTo: "2026-12-10" })
    expect(quickRange("last7", "2027-01-02")).toEqual({ createdFrom: "2026-12-27", createdTo: "2027-01-02" })
  })

  it("are recognised from the URL", () => {
    expect(quickRangeOf({ createdFrom: "2026-12-04", createdTo: "2026-12-10" }, "2026-12-10")).toBe("last7")
    expect(quickRangeOf({ createdFrom: "2026-12-03", createdTo: "2026-12-10" }, "2026-12-10")).toBeUndefined()
  })

  it("take today in South Africa", () => {
    // 23:30 UTC on 9 Dec is 01:30 on 10 Dec in Johannesburg.
    expect(saToday(new Date("2026-12-09T23:30:00Z"))).toBe("2026-12-10")
  })
})

describe("createdDatesMissing", () => {
  it("reads the backend's header", () => {
    expect(createdDatesMissing(new Headers({ "X-I13-Created-Dates": "missing" }))).toBe(true)
    expect(createdDatesMissing(new Headers({ "X-I13-Created-Dates": "stored" }))).toBe(false)
    expect(createdDatesMissing(new Headers())).toBe(false)
    expect(createdDatesMissing(undefined)).toBe(false)
  })
})

describe("quick picks (user review, Dec 2026)", () => {
  it("covers the whole of last month, this year so far and all of last year", () => {
    expect(quickRange("lastMonth", "2026-12-18")).toEqual({ createdFrom: "2026-11-01", createdTo: "2026-11-30" })
    expect(quickRange("lastMonth", "2027-01-05")).toEqual({ createdFrom: "2026-12-01", createdTo: "2026-12-31" })
    expect(quickRange("lastMonth", "2028-03-01")).toEqual({ createdFrom: "2028-02-01", createdTo: "2028-02-29" })
    expect(quickRange("thisYear", "2026-12-18")).toEqual({ createdFrom: "2026-01-01", createdTo: "2026-12-18" })
    expect(quickRange("lastYear", "2026-12-18")).toEqual({ createdFrom: "2025-01-01", createdTo: "2025-12-31" })
  })
})

describe("periodText: the period a Ledger card counts", () => {
  const CREATED = "Created (RESB-CRDAT)"
  const REQUIRED = "Required by (RESB-BDTER)"

  it("says all dates with no time filter", () => {
    expect(periodText({}, CREATED, REQUIRED)).toMatch(/^All dates in the SAP data, not one period\./)
  })

  it("names the created range", () => {
    expect(periodText({ createdFrom: "2026-11-01", createdTo: "2026-11-30" }, CREATED, REQUIRED)).toBe(
      "Created (RESB-CRDAT) 1 Nov 2026 – 30 Nov 2026."
    )
  })

  it("names the required-by range when only it is set (was: all dates)", () => {
    expect(periodText({ requiredFrom: "2027-01-01", requiredTo: "2027-01-31" }, CREATED, REQUIRED)).toBe(
      "Required by (RESB-BDTER) 1 Jan 2027 – 31 Jan 2027."
    )
  })

  it("names both when both are set, and open-ended ends", () => {
    expect(periodText({ createdFrom: "2026-12-01", requiredTo: "2027-03-31" }, CREATED, REQUIRED)).toBe(
      "Created (RESB-CRDAT) on or after 1 Dec 2026 · Required by (RESB-BDTER) up to 31 Mar 2027."
    )
  })

  it("ignores a required-by range where the tab does not filter on it", () => {
    expect(periodText({ requiredFrom: "2027-01-01" }, CREATED)).toMatch(/^All dates/)
  })
})

describe("poCreatedRangeQuery: Procurement lines' PO created at (24 Dec 2026)", () => {
  it("puts a reversed pair right and names it for the PO range", () => {
    expect(poCreatedRangeQuery("2026-12-31", "2026-12-01")).toEqual({ poCreatedFrom: "2026-12-01", poCreatedTo: "2026-12-31" })
    expect(poCreatedRangeQuery(undefined, undefined)).toEqual({ poCreatedFrom: undefined, poCreatedTo: undefined })
  })

  it("is named in the period a card counts", () => {
    expect(periodText({ poCreatedFrom: "2026-12-01" }, "PR created at", undefined, "PO created at")).toMatch(/PO created at/)
  })
})
