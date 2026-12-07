// The Criticality API client: the query string and the wire -> page mapping.

import { afterEach, describe, expect, it, vi } from "vitest"

import { buildMaterialsQuery, fetchCriticalityMaterials, mapMaterialsPage } from "./criticality-api"
import type { ApiCriticalityMaterialsResponse } from "@/features/initiative-7/types/criticality"

const response: ApiCriticalityMaterialsResponse = {
  items: [
    {
      material: "23388102",
      description: "BEARING 6205",
      plant: "1500",
      plant_name: "Gamsberg",
      criticality: "DORMANT",
      code: "D",
      blank_in_sap: false,
      stock: "12.500000",
      unit: "KG",
      classification: "OAR",
    },
    {
      material: "23388104",
      description: null,
      plant: "1500",
      plant_name: "Gamsberg",
      criticality: "NORMAL",
      code: null,
      blank_in_sap: true,
      stock: null,
    },
  ],
  total: 2,
  page: 1,
  page_size: 50,
  by_tier: [
    { criticality: "NORMAL", count: 1 },
    { criticality: "DORMANT", count: 1 },
  ],
  classification_counts: { total: 2, oar: 1, non_oar: 1 },
}

describe("buildMaterialsQuery", () => {
  it("sends only paging when nothing is filtered", () => {
    expect(buildMaterialsQuery()).toBe("page=1&page_size=50")
  })

  it("sends each filter that is set, trimmed", () => {
    const query = new URLSearchParams(
      buildMaterialsQuery({ search: "  bearing ", plant: "1500", criticality: "CAPITAL", page: 3, pageSize: 25 })
    )
    expect(Object.fromEntries(query)).toEqual({
      search: "bearing",
      plant: "1500",
      criticality: "CAPITAL",
      page: "3",
      page_size: "25",
    })
  })

  it("leaves out a blank search and an unset plant or criticality", () => {
    const query = new URLSearchParams(buildMaterialsQuery({ search: "   ", plant: null, criticality: null }))
    expect([...query.keys()]).toEqual(["page", "page_size"])
  })
})

describe("mapMaterialsPage", () => {
  it("maps the wire shape to the page's", () => {
    const page = mapMaterialsPage(response)
    expect(page.total).toBe(2)
    expect(page.pageSize).toBe(50)
    expect(page.byTier).toEqual(response.by_tier)
    expect(page.items[0]).toEqual({
      material: "23388102",
      description: "BEARING 6205",
      plant: "1500",
      plantName: "Gamsberg",
      criticality: "DORMANT",
      code: "D",
      blankInSap: false,
      stock: "12.500000",
      unit: "KG",
      classification: "OAR",
    })
    expect(page.classificationCounts).toEqual({ total: 2, oar: 1, nonOar: 1 })
    expect(page.items[1].classification).toBeNull()
    expect(page.items[1].stock).toBeNull() // no stock row is not zero
    expect(page.items[1].blankInSap).toBe(true)
    expect(page.items[1].description).toBeNull()
  })
})

describe("fetchCriticalityMaterials", () => {
  afterEach(() => vi.unstubAllGlobals())

  it("calls /criticality/materials with the query and maps the answer", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(response), { status: 200 }))
    vi.stubGlobal("fetch", fetchMock)
    const page = await fetchCriticalityMaterials({ plant: "1500", criticality: "DORMANT", classification: "OAR" })
    const url = String((fetchMock.mock.calls as unknown[][])[0][0])
    expect(url).toContain("/criticality/materials?")
    expect(url).toContain("plant=1500")
    expect(url).toContain("criticality=DORMANT")
    expect(url).toContain("classification=OAR")
    expect(page.items).toHaveLength(2)
  })
})
