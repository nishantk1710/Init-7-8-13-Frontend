import { describe, expect, it } from "vitest"

import { materialsHref, parseMaterialsFilters } from "@/components/materials/materials-params"

describe("parseMaterialsFilters", () => {
  it("reads every filter", () => {
    expect(
      parseMaterialsFilters({ search: " bearing ", plant: "1500", classification: "OAR", mrp_type: "vb", criticality: "CRITICAL", movement: "FAST", page: "3" })
    ).toEqual({
      search: "bearing",
      plant: "1500",
      classification: "OAR",
      mrpType: "VB",
      criticality: "CRITICAL",
      movement: "FAST",
      page: 3,
    })
  })

  it("drops what it does not recognise and starts on page 1", () => {
    expect(
      parseMaterialsFilters({ classification: "oar", page: "0", search: "", plant: ["1300", "1500"], mrp_type: "P D", criticality: "critical", movement: "fast" })
    ).toEqual({
      search: undefined,
      plant: undefined,
      classification: undefined,
      mrpType: undefined,
      criticality: undefined,
      movement: undefined,
      page: 1,
    })
  })
})

describe("sort", () => {
  it("reads a known column and its order, high to low unless asked otherwise", () => {
    expect(parseMaterialsFilters({ sort: "unit_price" })).toMatchObject({ sort: "unit_price", order: "desc" })
    expect(parseMaterialsFilters({ sort: "reorder_point", order: "asc" })).toMatchObject({
      sort: "reorder_point",
      order: "asc",
    })
  })

  it("drops an unknown column, and an order that has no column", () => {
    expect(parseMaterialsFilters({ sort: "plant", order: "asc" })).toMatchObject({ sort: undefined, order: undefined })
    expect(parseMaterialsFilters({ order: "asc" })).toMatchObject({ sort: undefined, order: undefined })
  })

  it("is in the link, with the page reset by the caller, and round-trips", () => {
    expect(materialsHref({ sort: "unit_price", order: "asc", page: 1 })).toBe("/materials?sort=unit_price&order=asc")
    const filters = { plant: "1300", sort: "maximum_stock" as const, order: "desc" as const, page: 2 }
    const query = Object.fromEntries(new URLSearchParams(materialsHref(filters).split("?")[1]))
    expect(parseMaterialsFilters(query)).toMatchObject(filters)
  })
})

describe("materialsHref", () => {
  it("leaves page 1 and unset filters out", () => {
    expect(materialsHref({ page: 1 })).toBe("/materials")
    expect(materialsHref({ search: "ball", classification: "NON_OAR", page: 2 })).toBe(
      "/materials?search=ball&classification=NON_OAR&page=2"
    )
  })

  it("round-trips through the parser", () => {
    const filters = { search: "hex bolt", plant: "1300", classification: "OAR" as const, mrpType: "VM", criticality: "NORMAL" as const, page: 4 }
    const query = Object.fromEntries(new URLSearchParams(materialsHref(filters).split("?")[1]))
    expect(parseMaterialsFilters(query)).toEqual(filters)
  })
})
