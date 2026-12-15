import { describe, expect, it, vi } from "vitest"

import { nextDaysOpenSort } from "@/features/initiative-8/components/repair-register-table"
import {
  activeRegisterFilters,
  buildRegisterOptions,
  fetchAllRegisterLines,
  loadRegisterPage,
  parseRegisterParams,
  registerDescription,
  registerHref,
  registerViewChoices,
  ruleIsOn,
  toRepairChain,
} from "@/features/initiative-8/data/live-register"
import {
  REGISTER_CSV_HEADERS,
  registerRowsToCsv,
} from "@/features/initiative-8/utils/register-view"
import {
  NO_CRITICALITY,
  isOpenRepair,
  isPrOnly,
  isRepairOverdue,
  overdueStatusOf,
  vendorLabel,
} from "@/features/initiative-8/utils/status"
import type { ApiRegisterMeta, ApiRegisterPage, ApiRepairChain } from "@/lib/api/i8"

/**
 * W5.4 — the adapter between the API and the domain type.
 *
 * The tests that earn their place here are the ones about what must NOT be
 * invented. Real data has holes the fixtures politely filled in — 1,108 of
 * 1,225 lines have no vendor name, 357 have no reorder point or new-unit lead
 * time, 63 have no agreed return date — and every one of those must survive the
 * adapter as "unknown" rather than arriving as 0 or an empty string.
 */

/** A row shaped exactly as `GET /api/i8/register` sends one. */
function apiRow(overrides: Partial<ApiRepairChain> = {}): ApiRepairChain {
  return {
    id: "4500001052-1310",
    material: {
      materialId: "8000004665",
      materialCode: "8000004665",
      description: "PUMP CASING PN:12345",
    },
    plant: { plantId: "1300", name: "Black Mountain" },
    stockOnHand: "4.000",
    reorderPoint: "2.000",
    qtyUnderRepair: "1.000",
    repairPr: { type: "PR", documentNumber: "2000028388", line: "10" },
    repairPo: { type: "PO", documentNumber: "4500001052", line: "1310" },
    vendor: "0001000123",
    vendorName: null,
    repairStatus: "PO Issued",
    overdueStatus: "OVERDUE",
    declarationStatus: "Required",
    daysOpen: 526,
    agingBucket: "60+",
    leadTimeDays: 31,
    daysElapsed: 526,
    daysInCurrentStage: 526,
    daysRemainingInRepair: -500,
    raisedAt: "2025-04-07",
    poIssuedAt: "2025-04-07",
    sentToVendorAt: null,
    expectedReturn: "2025-05-07",
    orderedQty: "1.000",
    unit: "EA",
    repairCost: "8914.34",
    newUnitLeadTimeDays: 31,
    itemCategory: "3",
    docType: "ZREP",
    corroboratedByDocType: true,
    hasPoHeader: true,
    scheduleLines: 1,
    criticality: null,
    ...overrides,
  }
}

/** Nothing imported: the register is this environment's own, as in prod.
 *  Passed explicitly because loadRegisterPage asks the backend what is
 *  loaded, and a unit test must not reach for the network to find out. */
const noImport = async () => null

describe("toRepairChain", () => {
  it("renames the wire's repairPr/repairPo to the domain's repairPR/repairPO", () => {
    // The one rename in the adapter. The domain type has said repairPR since
    // before the backend existed; Python's repair_pr camelCases to repairPr.
    const chain = toRepairChain(apiRow())
    expect(chain.repairPR.documentNumber).toBe("2000028388")
    expect(chain.repairPO?.documentNumber).toBe("4500001052")
  })

  it("parses decimals sent as strings", () => {
    const chain = toRepairChain(apiRow())
    expect(chain.stockOnHand).toBe(4)
    expect(chain.repairCost).toBe(8914.34)
    expect(chain.qtyUnderRepair).toBe(1)
  })

  describe("the verdict's working and figures (9-Dec-2026)", () => {
    it("carries the documents a finding was reached from", () => {
      const chain = toRepairChain(
        apiRow({
          verdictFindings: [
            {
              code: "SUPPLY_ON_ORDER",
              headline: "Enough was already on order that day",
              detail: "14 already ordered",
              evidence: ["Open purchase-order quantity rebuilt as at 2026-11-05"],
              table: {
                columns: ["Purchase order", "Counted"],
                rows: [["4500000001/10", "10"]],
                total: "14 counted across 2 line(s)",
                note: null,
              },
            },
          ],
        }),
      )

      const table = chain.verdictFindings?.[0].table
      expect(table?.rows).toEqual([["4500000001/10", "10"]])
      expect(table?.total).toBe("14 counted across 2 line(s)")
      // null on the wire, absent in the domain -- the page tests for presence.
      expect(table?.note).toBeUndefined()
    })

    it("leaves the working out where the rule had no documents to show", () => {
      const chain = toRepairChain(
        apiRow({
          verdictFindings: [
            { code: "DEARER_THAN_NEW", headline: "h", detail: "d", evidence: [], table: null },
          ],
        }),
      )
      expect(chain.verdictFindings?.[0].table).toBeUndefined()
    })

    it("carries the day's figures, which were stored and never shown", () => {
      const chain = toRepairChain(
        apiRow({
          verdictFigures: {
            day: "2026-11-05",
            dayBasis: "EBAN_BADAT",
            stockOnDay: "4.000",
            stockIsFloor: false,
            reorderPoint: null,
            openPoOnDay: "14.000",
            openPoLines: 2,
            poDatingKnown: true,
          },
        }),
      )

      expect(chain.verdictFigures?.stockOnDay).toBe("4.000")
      expect(chain.verdictFigures?.openPoLines).toBe(2)
      // Absent, not zero: the part is not planned to a reorder point.
      expect(chain.verdictFigures?.reorderPoint).toBeUndefined()
    })

    it("reads a missing poDatingKnown as yes, not as unknown", () => {
      // A backend that does not send it is one where every line could be
      // dated. Defaulting the other way would print "Unknown" on every row.
      const chain = toRepairChain(apiRow({ verdictFigures: { stockOnDay: "1.000" } }))
      expect(chain.verdictFigures?.poDatingKnown).toBe(true)
    })

    it("carries what the decision would have avoided", () => {
      const chain = toRepairChain(apiRow({ verdictAvoidedValue: "1800.00" }))
      expect(chain.verdictAvoidedValue).toBe(1800)
    })

    it("leaves it out on a line we do not disagree with", () => {
      expect(toRepairChain(apiRow({ verdictAvoidedValue: null })).verdictAvoidedValue).toBeUndefined()
    })

    it("carries no figures for a line that was never judged", () => {
      expect(toRepairChain(apiRow()).verdictFigures).toBeUndefined()
    })
  })

  it("keeps a missing repair cost as undefined, never as R 0.00", () => {
    // A zero would render as a free repair. No price on the line is "not
    // known", and the detail page says so.
    const chain = toRepairChain(apiRow({ repairCost: null }))
    expect(chain.repairCost).toBeUndefined()
  })

  it("keeps the repair cost's currency as SAP states it", () => {
    // A PO is priced in the vendor's currency; formatMoney tells the three apart.
    expect(toRepairChain(apiRow({ repairCostCurrency: "USD" })).repairCostCurrency).toBe("USD")
    expect(toRepairChain(apiRow({ repairCostCurrency: null })).repairCostCurrency).toBeNull()
    expect(toRepairChain(apiRow()).repairCostCurrency).toBeUndefined()
  })

  it("carries a placeholder price separately from the cost", () => {
    const chain = toRepairChain(apiRow({ repairCost: null, repairCostPlaceholder: "1.000000" }))
    expect(chain.repairCost).toBeUndefined()
    expect(chain.repairCostPlaceholder).toBe(1)
    expect(toRepairChain(apiRow()).repairCostPlaceholder).toBeUndefined()
  })

  it("does not accept In Transit Return, which is not an FRS stage", () => {
    // Since 27-Oct-2026 the fallback is what the row's documents prove: this
    // line has a PO, so it is at least "PO Issued" -- not "PR Raised".
    const chain = toRepairChain(
      apiRow({ repairStatus: "In Transit Return" } as Partial<ApiRepairChain>),
    )
    expect(chain.repairStatus).toBe("PO Issued")
  })

  it("carries the stock's condition split and the declaration's session when sent", () => {
    const chain = toRepairChain(
      apiRow({
        usableStock: "1.000000",
        damagedStock: "2.000000",
        stockConditionKnown: true,
        declarationSessionId: "SJWYMF3H1H",
        declarationSessionReference: "RRXVC7GKT6/2",
      }),
    )
    expect(chain.usableStock).toBe(1)
    expect(chain.damagedStock).toBe(2)
    expect(chain.stockConditionKnown).toBe(true)
    expect(chain.declarationSessionId).toBe("SJWYMF3H1H")
    expect(chain.declarationSessionReference).toBe("RRXVC7GKT6/2")
  })

  it("quotes the session by its ID on a backend without the reference", () => {
    const chain = toRepairChain(apiRow({ declarationSessionId: "SJWYMF3H1H" }))
    expect(chain.declarationSessionReference).toBe("SJWYMF3H1H")
  })

  it("leaves the split unknown on an older backend, never 0", () => {
    const chain = toRepairChain(apiRow({ usableStock: null }))
    expect(chain.usableStock).toBeUndefined()
    expect(chain.damagedStock).toBeUndefined()
    expect(chain.stockConditionKnown).toBeUndefined()
    expect(chain.declarationSessionId).toBeUndefined()
    expect(chain.declarationSessionReference).toBeUndefined()
  })

  it("keeps unknown stock as undefined, never as zero", () => {
    // Zero stock is what triggers a duplicate purchase. "We do not know" and
    // "there is none" must not render the same.
    const chain = toRepairChain(apiRow({ stockOnHand: null }))
    expect(chain.stockOnHand).toBeUndefined()
    expect(chain.stockOnHand).not.toBe(0)
  })

  it("keeps a missing reorder point undefined — 357 Gamsberg lines have none", () => {
    const chain = toRepairChain(apiRow({ reorderPoint: null }))
    expect(chain.reorderPoint).toBeUndefined()
  })

  it("keeps a missing new-unit lead time undefined rather than 0", () => {
    // The July MARC extract has rows for plant 1300 only. A 0 would read as "a new one
    // arrives immediately", the strongest possible case against repairing.
    const chain = toRepairChain(apiRow({ newUnitLeadTimeDays: null }))
    expect(chain.newUnitLeadTimeDays).toBeUndefined()
  })

  it("invents no vendor name — it falls back to the code", () => {
    // Only 117 of 1,225 lines resolve to a name.
    const chain = toRepairChain(apiRow({ vendorName: null }))
    expect(chain.vendorName).toBeUndefined()
    expect(vendorLabel(chain)).toBe("0001000123")
  })

  it("says 'Unknown vendor' when there is no vendor at all", () => {
    // 455 lines have no purchase-order header in the extract.
    const chain = toRepairChain(apiRow({ vendor: null, vendorName: null }))
    expect(vendorLabel(chain)).toBe("Unknown vendor")
  })

  it("converts ISO dates to the display format the fixtures use", () => {
    const chain = toRepairChain(apiRow())
    // Not "2025-04-07" — every other row in this app renders "7 Apr 2025".
    expect(chain.raisedAt).not.toContain("-")
    expect(chain.raisedAt).toContain("2025")
  })

  it("invents no return date for the 63 lines that never had one", () => {
    const chain = toRepairChain(
      apiRow({ expectedReturn: null, daysRemainingInRepair: null, overdueStatus: "NO_DUE_DATE" }),
    )
    expect(chain.expectedReturn).toBeUndefined()
    expect(chain.daysRemainingInRepair).toBeUndefined()
    // And it must not read as comfortably on time.
    expect(isRepairOverdue(chain)).toBe(false)
    expect(chain.overdueStatus).toBe("NO_DUE_DATE")
  })

  it("carries overdueStatus through, so the UI never redoes the date maths", () => {
    expect(isRepairOverdue(toRepairChain(apiRow()))).toBe(true)
    expect(isRepairOverdue(toRepairChain(apiRow({ overdueStatus: "ON_TIME" })))).toBe(false)
  })

  it("reads every live line as open -- the register serves no other kind", () => {
    // Since 19-Oct-2026 a line SAP has marked "Delivery completed", deleted or
    // blocked is not served at all, so nothing here can read as back.
    for (const overdueStatus of ["OVERDUE", "ON_TIME", "NO_DUE_DATE"] as const) {
      expect(isOpenRepair(toRepairChain(apiRow({ overdueStatus })))).toBe(true)
    }
  })

  it("carries no receipt fields -- goods receipts are not read", () => {
    const chain = toRepairChain(apiRow())
    expect(chain).not.toHaveProperty("receiptStatus")
    expect(chain).not.toHaveProperty("poBlocked")
    expect(chain).not.toHaveProperty("daysAtVendor")
    expect(chain.receivedAt).toBeUndefined()
  })

  it("carries the real declaration status, which W5.3 now computes", () => {
    expect(toRepairChain(apiRow({ declarationStatus: "Flagged" })).declarationStatus).toBe(
      "Flagged",
    )
  })

  it("falls back rather than crashing on a status it does not recognise", () => {
    // Guards the day one side adds a value. An unrecognised status must not go
    // through a Record<Union, Tone> lookup and take the table down.
    const chain = toRepairChain(
      apiRow({ repairStatus: "Teleported" } as Partial<ApiRepairChain>),
    )
    expect(chain.repairStatus).toBe("PO Issued")
    // With no PO behind it the same unknown status reads as only requested.
    expect(
      toRepairChain(
        apiRow({ repairStatus: "Teleported", repairPo: null } as Partial<ApiRepairChain>),
      ).repairStatus,
    ).toBe("PR Raised")
  })

  it("shows the material number when no description exists anywhere", () => {
    // Around a tenth of the series has a material-master row; some rows have no
    // description from any source. An empty cell would look like a bug.
    const chain = toRepairChain(
      apiRow({ material: { materialId: "8000000007", materialCode: "8000000007", description: null } }),
    )
    expect(chain.material.description).toBe("8000000007")
  })

  it("produces rows with every field the register table filters on", () => {
    const chain = toRepairChain(apiRow())
    for (const key of ["id", "material", "plant", "repairStatus", "declarationStatus", "agingBucket"]) {
      expect(chain).toHaveProperty(key)
    }
  })
})

describe("criticality", () => {
  it("carries a criticality rating through", () => {
    expect(toRepairChain(apiRow({ criticality: "CRITICAL" })).criticality).toBe("CRITICAL")
  })

  it("keeps an unrated line unrated — never NORMAL", () => {
    // ZMM065 rates well under half the universe. Defaulting the rest to NORMAL
    // would quietly downgrade parts nobody has assessed.
    expect(toRepairChain(apiRow({ criticality: null })).criticality).toBeUndefined()
    expect(toRepairChain(apiRow({ criticality: undefined })).criticality).toBeUndefined()
  })
})

describe("buildRegisterOptions", () => {
  const chains = [
    toRepairChain(apiRow({ id: "a", repairStatus: "At Vendor", criticality: "NORMAL" })),
    toRepairChain(apiRow({ id: "b", repairStatus: "PO Issued", criticality: "CRITICAL" })),
    toRepairChain(apiRow({ id: "c", repairStatus: "At Vendor" })),
    toRepairChain(apiRow({ id: "d", repairStatus: "PO Issued", vendor: null, vendorName: null })),
  ]

  it("offers only the repair statuses the data actually has, in lifecycle order", () => {
    // Two occur live -- every line is open in SAP -- not the five the type
    // allows. A status no row has is a filter that can only ever return nothing.
    expect(buildRegisterOptions(chains).repairStatusOptions).toEqual(["PO Issued", "At Vendor"])
  })

  it("lists criticalities most severe first, with unrated lines findable last", () => {
    expect(buildRegisterOptions(chains).criticalityOptions).toEqual([
      "CRITICAL",
      "NORMAL",
      NO_CRITICALITY,
    ])
  })

  it("offers no 'Not recorded' option when every line is rated", () => {
    const rated = [toRepairChain(apiRow({ criticality: "IMPACT" }))]
    expect(buildRegisterOptions(rated).criticalityOptions).toEqual(["IMPACT"])
  })

  it("keeps lines with no vendor findable", () => {
    expect(buildRegisterOptions(chains).vendorOptions).toContain("Unknown vendor")
  })
})

/**
 * The Register screen pages on the server. What these pin: the URL reads back
 * as the filters it was written from, the listing's own parameter goes on
 * every request, and the dropdowns are the server's in the order the screen
 * always had them. The filters themselves run in the backend and are tested
 * there (`tests/test_i8_queue_paging.py`).
 */

describe("parseRegisterParams and registerHref", () => {
  it("read every filter and the page", () => {
    expect(
      parseRegisterParams({
        q: " pump ",
        raisedFrom: "2026-09-01",
        raisedTo: "2026-09-30",
        plant: "1300",
        vendor: "none",
        repairStatus: "PO Issued",
        overdue: "OVERDUE",
        // Still in the URL, and deliberately not read back since
        // 7-Dec-2026: an old bookmark must not keep narrowing the register
        // from a filter the screen no longer shows or can clear.
        criticality: "CRITICAL",
        declarationStatus: "Required",
        aging: "60+",
        lateAging: "16-30",
        department: "10316",
        page: "4",
      }),
    ).toEqual({
      filters: {
        q: "pump",
        raisedFrom: "2026-09-01",
        raisedTo: "2026-09-30",
        plant: "1300",
        vendor: "none",
        repairStatus: "PO Issued",
        overdue: "OVERDUE",
        declarationStatus: "Required",
        aging: "60+",
        lateAging: "16-30",
        department: "10316",
      },
      page: 4,
    })
  })

  it("treat a blank, repeated or malformed value as absent", () => {
    expect(
      parseRegisterParams({ q: " ", plant: ["1300", "1500"], page: "x" }),
    ).toEqual({ filters: {}, page: 1 })
  })

  it("ignore the exceptions filter a link from before 3-Nov-2026 may still carry", () => {
    expect(parseRegisterParams({ exceptions: "1", plant: "1300" })).toEqual({ filters: { plant: "1300" }, page: 1 })
  })

  it("link to a page, keeping the filters and dropping page 1", () => {
    expect(registerHref({ q: "pump seal", department: "10316" }, 2)).toBe(
      "/repairable-spares/repair-register?q=pump+seal&department=10316&page=2",
    )
    expect(registerHref({})).toBe("/repairable-spares/repair-register")
  })

  it("read back as the same filters", () => {
    const filters = {
      q: "pump",
      raisedFrom: "2026-09-01",
      raisedTo: "2026-09-30",
      plant: "1300",
      vendor: "none",
      repairStatus: "At Vendor",
      overdue: "NO_DUE_DATE",
      declarationStatus: "Flagged",
      aging: "0-15",
      lateAging: "60+",
      department: "10316",
    }
    const raw = Object.fromEntries(new URL(registerHref(filters, 3), "http://x").searchParams)

    expect(parseRegisterParams(raw)).toEqual({ filters, page: 3 })
  })
})

describe("the raised-date window", () => {
  it("survives the round trip through a link, both ends and one", () => {
    const both = { raisedFrom: "2026-09-01", raisedTo: "2026-09-30" }
    expect(registerHref(both)).toBe(
      "/repairable-spares/repair-register?raisedFrom=2026-09-01&raisedTo=2026-09-30",
    )
    // One end open is a window too: "anything raised since September".
    expect(registerHref({ raisedFrom: "2026-09-01" })).toBe(
      "/repairable-spares/repair-register?raisedFrom=2026-09-01",
    )
  })

  it("counts as a filter, so Clear filters offers itself", () => {
    expect(activeRegisterFilters({ raisedFrom: "2026-09-01" })).toBe(1)
    expect(activeRegisterFilters({ raisedFrom: "2026-09-01", raisedTo: "2026-09-30" })).toBe(2)
  })
})

describe("activeRegisterFilters", () => {
  it("counts each filter set", () => {
    expect(activeRegisterFilters({})).toBe(0)
    expect(activeRegisterFilters({ q: "pump", plant: "1300", department: "10316" })).toBe(3)
  })
})

/** A `GET /api/i8/register` page as the backend sends it. */
function registerPage(
  items: ApiRepairChain[],
  extra: Partial<ApiRegisterPage> = {},
): ApiRegisterPage {
  return {
    items,
    total: items.length,
    page: 1,
    pageSize: 25,
    referenceDate: "2026-10-18",
    meta: {
      totalLines: 104,
      openLines: 104,
      excludedDeliveryCompletedLines: 4965,
    } as ApiRegisterMeta,
    ...extra,
  }
}

describe("loadRegisterPage", () => {
  const fetchSnapshot = vi.fn().mockResolvedValue({
    rules: { agingBands: "0-15,16-30" },
    sourceLoadedAt: "2026-10-18T03:40:00Z",
  })

  it("asks for one page, with the listing's own parameter always on", async () => {
    const fetchPage = vi.fn().mockResolvedValue(registerPage([apiRow()]))

    await loadRegisterPage({ plant: "1300", q: "pump", department: "10316", lateAging: "31-45" }, 3, {
      pageSize: 25,
      fetchPage,
      fetchImport: noImport,
      fetchSnapshot,
    })

    // No excludeHeld since 19-Oct-2026: every line the backend serves is open
    // in SAP, so there is nothing to hold back from the listing. No
    // withExceptions since 3-Nov-2026: the exception queue was removed.
    expect(fetchPage).toHaveBeenCalledTimes(1)
    expect(fetchPage).toHaveBeenCalledWith({
      q: "pump",
      plant: "1300",
      department: "10316",
      lateAgingBucket: "31-45",
      page: 3,
      pageSize: 25,
    })
  })

  it("sends the raised-date window on to the backend, which does the filtering", async () => {
    const fetchPage = vi.fn().mockResolvedValue(registerPage([apiRow()]))

    await loadRegisterPage({ raisedFrom: "2026-09-01", raisedTo: "2026-09-30" }, 1, {
      pageSize: 25,
      fetchPage,
      fetchImport: noImport,
      fetchSnapshot,
    })

    expect(fetchPage).toHaveBeenCalledWith({
      raisedFrom: "2026-09-01",
      raisedTo: "2026-09-30",
      page: 1,
      pageSize: 25,
    })
  })

  it("counts every match, and keeps the register's counts for the caption", async () => {
    const fetchPage = vi.fn().mockResolvedValue(registerPage([apiRow()], { total: 40 }))

    const page = await loadRegisterPage({}, 1, { fetchPage, fetchSnapshot, fetchImport: noImport })

    expect(page.total).toBe(40)
    expect(page.meta.openLines).toBe(104)
    expect(page.meta.excludedDeliveryCompletedLines).toBe(4965)
    expect(page.agingBands).toEqual(["0-15", "16-30"])
    expect(page.sourceLoadedAt).toBe("2026-10-18T03:40:00Z")
  })

  it("orders the server's dropdown values the way the screen always had them", async () => {
    const fetchPage = vi.fn().mockResolvedValue(
      registerPage([apiRow()], {
        facets: {
          plants: [
            { plantId: "1500", name: "Gamsberg" },
            { plantId: "1300", name: "Black Mountain Mining" },
          ],
          vendors: [
            { vendor: "100999", name: null },
            { vendor: "100234", name: "Acme Rewinds" },
          ],
          hasUnknownVendor: true,
          repairStatuses: ["At Vendor", "PO Issued"],
          criticalities: ["NORMAL", "CRITICAL"],
          hasUnrated: true,
        },
      }),
    )

    const { facets } = await loadRegisterPage({}, 1, { fetchPage, fetchSnapshot, fetchImport: noImport })

    expect(facets.plants.map((p) => p.name)).toEqual(["Black Mountain Mining", "Gamsberg"])
    // "Unknown vendor" and "Not recorded" keep the lines with neither findable.
    expect(facets.vendors).toEqual([
      { value: "100999", label: "100999" },
      { value: "100234", label: "Acme Rewinds" },
      { value: "none", label: "Unknown vendor" },
    ])
    expect(facets.repairStatuses).toEqual(["PO Issued", "At Vendor"])
    // The criticality facet is still sent and no longer read: the filter it
    // fed came off the screen on 7-Dec-2026.
    expect(facets).not.toHaveProperty("criticalities")
  })

  it("falls back to the page's rows when the backend sends no facets", async () => {
    const fetchPage = vi.fn().mockResolvedValue(
      registerPage([
        apiRow({ id: "a", criticality: "CRITICAL" }),
        apiRow({ id: "b", vendor: null, vendorName: null, criticality: null }),
      ]),
    )

    const { facets } = await loadRegisterPage({}, 1, { fetchPage, fetchSnapshot, fetchImport: noImport })

    expect(facets.vendors).toEqual([
      { value: "0001000123", label: "0001000123" },
      { value: "none", label: "Unknown vendor" },
    ])
  })

  it("lists the departments the backend sends, named when it knows the name", async () => {
    const fetchPage = vi.fn().mockResolvedValue(
      registerPage([apiRow()], {
        facets: {
          plants: [],
          vendors: [],
          hasUnknownVendor: false,
          repairStatuses: [],
          criticalities: [],
          hasUnrated: false,
          departments: [
            { value: "10201", name: null },
            { value: "10316", name: "Mining" },
          ],
        },
      }),
    )

    const { facets } = await loadRegisterPage({}, 1, { fetchPage, fetchSnapshot, fetchImport: noImport })

    expect(facets.departments).toEqual([
      { value: "10201", label: "10201" },
      { value: "10316", label: "10316 · Mining" },
    ])
  })

  it("reads the departments off the page's rows on a backend older than that facet", async () => {
    const fetchPage = vi.fn().mockResolvedValue(
      registerPage([apiRow({ requester: "10316", requesterName: "Mining" }), apiRow({ requester: null })]),
    )

    const { facets } = await loadRegisterPage({}, 1, { fetchPage, fetchSnapshot, fetchImport: noImport })

    expect(facets.departments).toEqual([{ value: "10316", label: "10316 · Mining" }])
  })
})

describe("fetchAllRegisterLines", () => {
  const batch = (start: number, count: number) =>
    Array.from({ length: count }, (_, i) => apiRow({ id: `L${start + i}` }))

  it("pages until the count is reached, with the screen's filters", async () => {
    const fetchPage = vi
      .fn()
      .mockResolvedValueOnce(registerPage(batch(0, 500), { total: 700 }))
      .mockResolvedValueOnce(registerPage(batch(500, 200), { total: 700 }))

    const chains = await fetchAllRegisterLines({ vendor: "none" }, fetchPage)

    expect(chains).toHaveLength(700)
    expect(fetchPage).toHaveBeenLastCalledWith(
      expect.objectContaining({ vendor: "none", page: 2, pageSize: 500 }),
    )
  })

  it("stops on a short page even if the count says more", async () => {
    const fetchPage = vi.fn().mockResolvedValue(registerPage(batch(0, 3), { total: 9000 }))

    expect(await fetchAllRegisterLines({}, fetchPage)).toHaveLength(3)
    expect(fetchPage).toHaveBeenCalledTimes(1)
  })
})

describe("toRepairChain: who declared, and who raised the repair", () => {
  it("carries who declared, when, the condition, the next action and the requester", () => {
    const chain = toRepairChain(
      apiRow({
        declarationStatus: "Flagged",
        declaredBy: "R. Kruger",
        declaredAt: "2026-09-12T09:30:00Z",
        condition: "Scrap",
        nextAction: "Assessed as Scrap but sent for repair anyway.",
        requester: "TMOKOENA",
      }),
    )
    expect(chain.declaredBy).toBe("R. Kruger")
    // A display date, not the ISO timestamp.
    expect(chain.declaredAt).toContain("2026")
    expect(chain.declaredAt).not.toContain("T")
    expect(chain.condition).toBe("Scrap")
    expect(chain.declarationNextAction).toBe("Assessed as Scrap but sent for repair anyway.")
    expect(chain.requester).toBe("TMOKOENA")
  })

  it("reads an unrecognised condition as not recorded, never as Repairable", () => {
    const chain = toRepairChain(
      apiRow({ condition: "Mostly fine" } as unknown as Partial<ApiRepairChain>),
    )
    expect(chain.condition).toBeUndefined()
  })

  it("leaves everything undefined when no declaration exists", () => {
    // Also what an older backend, which sends none of these fields, produces.
    const chain = toRepairChain(apiRow())
    expect(chain.declaredBy).toBeUndefined()
    expect(chain.declaredAt).toBeUndefined()
    expect(chain.condition).toBeUndefined()
  })
})

describe("registerRowsToCsv", () => {
  it("writes one row per filtered chain — all of them, not a page", () => {
    const chains = Array.from({ length: 120 }, (_, i) => toRepairChain(apiRow({ id: `line-${i}` })))
    const rows = registerRowsToCsv(chains)
    expect(rows).toHaveLength(120)
    for (const row of rows) expect(row).toHaveLength(REGISTER_CSV_HEADERS.length)
  })

  it("leaves unknown values empty rather than writing 0", () => {
    // A CSV cell is read without the column's caveats beside it: an exported 0
    // asserts "none" where the source only said "not recorded".
    const [row] = registerRowsToCsv([
      toRepairChain(apiRow({ stockOnHand: null, reorderPoint: null, criticality: null })),
    ])
    const cell = (header: string) => row[REGISTER_CSV_HEADERS.indexOf(header)]
    expect(cell("Criticality")).toBe("")
  })

  it("exports the verdict as its own column, beside the money it earned", () => {
    // One column on screen carries the session OR the verdict; a spreadsheet
    // is filtered a column at a time, so they are two here (10-Dec-2026).
    const [row] = registerRowsToCsv([
      toRepairChain(apiRow({ verdict: "We disagree", verdictAvoidedValue: "1800.00" })),
    ])
    const cell = (header: string) => row[REGISTER_CSV_HEADERS.indexOf(header)]
    expect(cell("Verdict")).toBe("We disagree")
    expect(cell("Savings")).toBe(1800)
  })

  it("leaves the verdict blank where there was nothing to conclude", () => {
    // The backend serves "" there, and the screen shows a dash. Never "No
    // concern", which would claim a check that could not be made.
    const [row] = registerRowsToCsv([toRepairChain(apiRow({ verdict: "" }))])
    expect(row[REGISTER_CSV_HEADERS.indexOf("Verdict")]).toBe("")
  })

  describe("the shelf as it stood when the line was raised (9-Dec-2026)", () => {
    const cell = (row: (string | number)[], header: string) =>
      row[REGISTER_CSV_HEADERS.indexOf(header)]

    it("writes the figures down from the day, not today's", () => {
      const [row] = registerRowsToCsv([
        toRepairChain(
          apiRow({
            stockOnHand: "99.000",
            reorderPoint: "99.000",
            verdictFigures: { stockOnDay: "4.000", reorderPoint: "2.000" },
          }),
        ),
      ])
      expect(cell(row, "Stock on hand when raised")).toBe("4.000")
      expect(cell(row, "Reorder point when raised")).toBe("2.000")
    })

    it("says NA where we were not reading when the line was raised", () => {
      const [row] = registerRowsToCsv([toRepairChain(apiRow({ stockOnHand: "99.000" }))])
      expect(cell(row, "Stock on hand when raised")).toBe("NA")
      expect(cell(row, "Reorder point when raised")).toBe("NA")
    })

    it("tells a part with no reorder point from a line we never read", () => {
      // Different answers. "NA" is we were not looking; "Not planned" is we
      // looked and SAP holds no reorder point for that part -- which is most
      // of the series.
      const [row] = registerRowsToCsv([
        toRepairChain(apiRow({ verdictFigures: { stockOnDay: "4.000", reorderPoint: null } })),
      ])
      expect(cell(row, "Stock on hand when raised")).toBe("4.000")
      expect(cell(row, "Reorder point when raised")).toBe("Not planned")
    })
  })

  it("carries the overdue status, the one kind of late there is", () => {
    // "Lead-time status" and "Days over lead time" left the export on
    // 11-Dec-2026 with the verdict behind them; the planned time itself stays.
    const [row] = registerRowsToCsv([toRepairChain(apiRow())])
    const cell = (header: string) => row[REGISTER_CSV_HEADERS.indexOf(header)]
    expect(cell("Overdue status")).toBe("Overdue")
    expect(REGISTER_CSV_HEADERS).not.toContain("Lead-time status")
    expect(REGISTER_CSV_HEADERS).not.toContain("Days over lead time")
    expect(cell("Repair PO")).toBe("4500001052/1310")
  })

  it("carries the repair PR and the department, as the screen shows them", () => {
    const [po, pr] = registerRowsToCsv([
      toRepairChain(apiRow({ requester: "10303", requesterName: "ENGG-PLANT MAINT" })),
      toRepairChain(
        apiRow({
          id: "PR-2000028756-10",
          lineKind: "PR",
          repairPo: null,
          repairPr: { type: "PR", documentNumber: "2000028756", line: "10" },
          requester: "40200",
          requesterName: null,
        }),
      ),
    ])
    const cell = (row: (string | number)[], header: string) => row[REGISTER_CSV_HEADERS.indexOf(header)]
    // A PO line is named by the PR it was raised from, not by its PO -- the
    // same column, read the same way, on both rows (27-Nov-2026).
    expect(cell(po, "Repair PR")).toBe("2000028388/10")
    // "Requisitioner", not "Department": AFNAM is a 5-digit department code
    // only on a repair PR. On a new purchase it holds a desk -- REP, BINCO,
    // GINCO, OAR, POD, BMW -- so the old heading was wrong on most rows once
    // purchases were listed (1-Dec-2026).
    // SAP's own value, beside the words. The export is checked against SAP,
    // where ZMNP is searchable and "Sent for repair" is not. The register
    // itself shows only the words (2-Dec-2026).
    expect(REGISTER_CSV_HEADERS).toContain("SAP doc type")
    expect(cell(po, "Requisitioner")).toBe("10303 · ENGG-PLANT MAINT")
    expect(cell(pr, "Repair PR")).toBe("2000028756/10")
    expect(cell(pr, "Requisitioner")).toBe("40200")
    // The PO is still written down, in the reference columns at the end.
    expect(cell(po, "Repair PO")).toBe("4500001052/1310")
    expect(cell(pr, "Repair PO")).toBe("")
  })

  it("follows the screen: status first, declaration next, reference columns last", () => {
    const at = (header: string) => REGISTER_CSV_HEADERS.indexOf(header)
    expect(at("Repair status")).toBeLessThan(at("Declaration status"))
    // Not "Repair PR": it names the row, so it sits second, beside the
    // material -- not among the reference columns at the end.
    for (const reference of ["Criticality", "Repair PO"]) {
      expect(at(reference)).toBeGreaterThan(at("Declared at"))
    }
  })

  it("exports no justification or exceptions column (3-Nov-2026)", () => {
    expect(REGISTER_CSV_HEADERS).not.toContain("Justification")
    expect(REGISTER_CSV_HEADERS).not.toContain("Exceptions")
  })

  it("exports who declared, empty when no one has", () => {
    const cell = (row: (string | number)[], header: string) =>
      row[REGISTER_CSV_HEADERS.indexOf(header)]
    const [declared, bare] = registerRowsToCsv([
      toRepairChain(
        apiRow({
          declarationStatus: "Completed",
          declaredBy: "R. Kruger",
          declaredAt: "2026-09-12T09:30:00Z",
        }),
      ),
      toRepairChain(apiRow()),
    ])
    expect(cell(declared, "Declared by")).toBe("R. Kruger")
    // A dash is screen punctuation; in a spreadsheet it is a value.
    expect(cell(bare, "Declared by")).toBe("")
  })

  it("exports no turnaround, partial-receipt or blocked column", () => {
    // Every line is open in SAP and goods receipts are not read (19-Oct-2026),
    // so each would be the same value on every row.
    for (const gone of ["Turnaround (days)", "Partially received", "Blocked in SAP", "Receipt status"]) {
      expect(REGISTER_CSV_HEADERS).not.toContain(gone)
    }
  })
})

describe("overdueStatusOf and isOpenRepair", () => {
  it("uses the backend's overdue status when it sent one", () => {
    expect(overdueStatusOf(toRepairChain(apiRow({ overdueStatus: "NO_DUE_DATE" })))).toBe(
      "NO_DUE_DATE",
    )
  })

  it("reads a closed repair as back, not open", () => {
    const closed = { ...toRepairChain(apiRow()), overdueStatus: "RECEIVED" as const }
    expect(isOpenRepair(closed)).toBe(false)
    expect(isOpenRepair(toRepairChain(apiRow()))).toBe(true)
  })
})

describe("registerDescription", () => {
  const meta = { totalLines: 104, openLines: 104 } as ApiRegisterMeta

  it("leads with the open lines, which is every line it lists", () => {
    expect(registerDescription(meta, "2026-10-15")).toContain(
      "104 open repair lines, as at 2026-10-15.",
    )
  })

  it("says what SAP closed, blocked or deleted, so the total can be reconciled", () => {
    const text = registerDescription(
      {
        ...meta,
        excludedDeliveryCompletedLines: 4965,
        excludedBlockedLines: 68,
        excludedDeletedLines: 44,
      },
      "2026-10-15",
    )
    expect(text).toContain("Not shown: 4,965 delivery completed, 68 blocked and 44 deleted in SAP.")
  })

  it("names only the exclusions that occurred", () => {
    const text = registerDescription({ ...meta, excludedDeliveryCompletedLines: 7 }, "2026-10-15")
    expect(text).toContain("Not shown: 7 delivery completed in SAP.")
    expect(text).not.toContain("blocked")
    expect(text).not.toContain("deleted")
  })

  it("names the lines received in SAP whose PO is not closed (4-Nov-2026)", () => {
    const alone = registerDescription({ ...meta, excludedReceivedLines: 2 }, "2026-11-04")
    expect(alone).toContain("Not shown: 2 received in SAP, PO not closed.")

    const besides = registerDescription(
      { ...meta, excludedDeliveryCompletedLines: 5015, excludedReceivedLines: 1 },
      "2026-11-04",
    )
    expect(besides).toContain("Not shown: 5,015 delivery completed in SAP.")
    expect(besides).toContain("Also not shown: 1 received in SAP, PO not closed.")
  })

  it("names the requests for quotation apart from what SAP closed", () => {
    const text = registerDescription(
      {
        ...meta,
        excludedDeliveryCompletedLines: 4982,
        excludedBlockedLines: 68,
        excludedDeletedLines: 549,
        excludedRfqLines: 1,
      },
      "2026-10-21",
    )
    expect(text).toContain(
      "Not shown: 4,982 delivery completed, 68 blocked and 549 deleted in SAP, " +
        "and 1 on a request for quotation.",
    )
  })

  it("names requests for quotation on their own when nothing else is left out", () => {
    expect(registerDescription({ ...meta, excludedRfqLines: 2 }, "2026-10-21")).toContain(
      "Not shown: 2 on requests for quotation.",
    )
  })

  it("says nothing about exclusions a backend does not report", () => {
    const text = registerDescription(meta, "2026-10-15")
    expect(text).not.toContain("Not shown")
  })

  // The caption used to open "1,181 repair lines from the July extract" in
  // static text, and went on saying it after a CSV full pull had replaced
  // every raw table underneath -- so the one line a reader would use to tell
  // the two sources apart was the one line that could not know.
  it("never names the source, whatever the backend serves", () => {
    const withStamp = registerDescription(meta, "2026-09-24", "2026-10-07T05:01:11Z")
    const without = registerDescription(meta, "2026-09-24")
    for (const text of [withStamp, without]) {
      expect(text).not.toContain("July")
      expect(text).not.toContain("extract")
    }
    expect(withStamp).toContain("104 open repair lines")
  })

  it("reports how fresh the data is when the backend says", () => {
    const text = registerDescription(meta, "2026-09-24", "2026-10-07T05:01:11Z")
    expect(text).toContain("SAP data loaded")
    expect(text).toContain("2026")
  })

  it("claims no freshness the backend did not give it", () => {
    for (const absent of [undefined, null, ""]) {
      expect(registerDescription(meta, "2026-09-24", absent)).not.toContain("loaded")
    }
  })
})

describe("repair PRs with no PO yet (27-Oct-2026)", () => {
  /** A PR-only row as section 2.1 of the phase-1 design has the backend send it. */
  function prRow(overrides: Partial<ApiRepairChain> = {}): ApiRepairChain {
    return apiRow({
      id: "PR-2000029113-10",
      lineKind: "PR",
      repairPr: { type: "PR", documentNumber: "2000029113", line: "10" },
      repairPo: null,
      vendor: null,
      vendorName: null,
      repairStatus: "PR Raised",
      overdueStatus: "NOT_ORDERED",
      daysOpen: 12,
      daysElapsed: 12,
      daysInCurrentStage: 12,
      agingBucket: "0-15",
      daysRemainingInRepair: null,
      raisedAt: "2026-05-28",
      poIssuedAt: null,
      expectedReturn: null,
      requester: "10305",
      requesterName: "Engineering",
      ...overrides,
    })
  }

  it("reads a PR row as one, with no PO, vendor or due date invented", () => {
    const chain = toRepairChain(prRow())
    expect(chain.lineKind).toBe("PR")
    expect(chain.id).toBe("PR-2000029113-10")
    expect(chain.repairPR).toEqual({ type: "PR", documentNumber: "2000029113", line: "10" })
    expect(chain.repairPO).toBeUndefined()
    expect(chain.vendor).toBeUndefined()
    expect(chain.expectedReturn).toBeUndefined()
    expect(chain.repairStatus).toBe("PR Raised")
    expect(chain.daysOpen).toBe(12)
    expect(isPrOnly(chain)).toBe(true)
  })

  it("carries NOT_ORDERED through, and never reads it as late", () => {
    const chain = toRepairChain(prRow())
    expect(chain.overdueStatus).toBe("NOT_ORDERED")
    expect(overdueStatusOf(chain)).toBe("NOT_ORDERED")
    expect(isRepairOverdue(chain)).toBe(false)
    expect(isOpenRepair(chain)).toBe(true)
  })

  it("carries the department name when the backend knows it, and only then", () => {
    expect(toRepairChain(prRow()).requesterName).toBe("Engineering")
    const unnamed = toRepairChain(prRow({ requesterName: null }))
    expect(unnamed.requester).toBe("10305")
    expect(unnamed.requesterName).toBeUndefined()
  })

  it("reads a row from an older backend, which sends no lineKind, as a PO line", () => {
    const old = apiRow()
    delete old.lineKind
    delete old.requesterName
    const chain = toRepairChain(old)
    expect(chain.lineKind).toBe("PO")
    expect(chain.requesterName).toBeUndefined()
    expect(isPrOnly(chain)).toBe(false)
  })

  it("reads a row with no PO as a PR row even when lineKind is missing", () => {
    // Fail closed: nothing PO-only may be offered on a row with no PO.
    const chain = toRepairChain(prRow({ lineKind: undefined }))
    expect(chain.lineKind).toBe("PR")
    expect(isPrOnly(chain)).toBe(true)
  })

  it("believes the backend's PO marking", () => {
    expect(toRepairChain(apiRow({ lineKind: "PO" })).lineKind).toBe("PO")
  })

  it("exports a PR row as No PO yet, not as an unknown vendor or a missing date", () => {
    const [pr, po] = registerRowsToCsv([toRepairChain(prRow()), toRepairChain(apiRow())])
    const cell = (row: (string | number)[], header: string) => row[REGISTER_CSV_HEADERS.indexOf(header)]

    expect(pr).toHaveLength(REGISTER_CSV_HEADERS.length)
    expect(cell(pr, "Line")).toBe("PR-2000029113-10")
    expect(cell(pr, "Vendor")).toBe("No PO yet")
    expect(cell(pr, "Repair status")).toBe("PR raised")
    expect(cell(pr, "Overdue status")).toBe("No PO yet")
    expect(cell(pr, "Expected return")).toBe("")
    expect(cell(pr, "Repair PR")).toBe("2000029113/10")
    expect(cell(pr, "Repair PO")).toBe("")
    expect(cell(pr, "Raised")).toBe("28 May 2026")

    // A PO line reads exactly as it did.
    expect(cell(po, "Vendor")).toBe("0001000123")
    expect(cell(po, "Repair status")).toBe("PO Issued")
    expect(cell(po, "Overdue status")).toBe("Overdue")
  })

  it("exports a row with no PO as a PR row even from an older backend", () => {
    const [row] = registerRowsToCsv([toRepairChain(prRow({ lineKind: undefined, overdueStatus: "NO_DUE_DATE" }))])
    expect(row[REGISTER_CSV_HEADERS.indexOf("Vendor")]).toBe("No PO yet")
    expect(row[REGISTER_CSV_HEADERS.indexOf("Overdue status")]).toBe("No PO yet")
  })
})

describe("registerViewChoices", () => {
  const counts = { all: 120, overdue: 40, undeclared: 104, atVendor: 3 }

  it("leaves out the No PO yet pill when an older backend sends no count for it", () => {
    expect(registerViewChoices(counts).map((c) => c.value)).toEqual(["", "overdue", "atVendor"])
  })

  it("offers no Not declared pill, even though the backend still counts it", () => {
    // Taken out 15-Dec-2026 at the client's request. The count keeps arriving
    // and `view=undeclared` keeps working; only the pill is gone.
    expect(registerViewChoices(counts).map((c) => c.value)).not.toContain("undeclared")
  })

  it("offers no With exceptions pill, even when an older backend still counts it", () => {
    const older = { ...counts, withExceptions: 90 }
    expect(registerViewChoices(older).map((c) => c.value)).not.toContain("withExceptions")
  })

  it("offers it, with its count, when the backend sends one", () => {
    const choices = registerViewChoices({ ...counts, notOrdered: 16 })
    expect(choices.at(-1)).toEqual({ value: "notOrdered", label: "No PO yet", count: 16 })
    expect(choices[0]).toEqual({ value: "", label: "All", count: 120 })
  })

  describe("on the register screen", () => {
    const values = (choices: { value: string }[]) => choices.map((c) => c.value)

    it("hides the No PO yet pill while the backend's switch is off and it counts 0", () => {
      // The switch-off backend sends notOrdered: 0 on every page; a pill that
      // can only find nothing is noise.
      const choices = registerViewChoices({ ...counts, notOrdered: 0 }, { repairRequestsEnabled: false })
      expect(values(choices)).not.toContain("notOrdered")
      expect(values(choices)).toHaveLength(3)
    })

    it("shows it while the switch is on, even at 0 under a filter", () => {
      const choices = registerViewChoices({ ...counts, notOrdered: 0 }, { repairRequestsEnabled: true })
      expect(choices.at(-1)).toEqual({ value: "notOrdered", label: "No PO yet", count: 0 })
    })

    it("shows it when it counts rows, even if the switch could not be read", () => {
      const choices = registerViewChoices({ ...counts, notOrdered: 4 }, { repairRequestsEnabled: false })
      expect(values(choices)).toContain("notOrdered")
    })

    it("keeps it while it is the selected view, so the selection does not vanish", () => {
      const choices = registerViewChoices(
        { ...counts, notOrdered: 0 },
        { repairRequestsEnabled: false, selected: "notOrdered" },
      )
      expect(values(choices)).toContain("notOrdered")
    })

    it("still leaves it out when an older backend sends no count", () => {
      const choices = registerViewChoices(counts, { repairRequestsEnabled: true, selected: "notOrdered" })
      expect(values(choices)).not.toContain("notOrdered")
    })
  })
})

describe("ruleIsOn", () => {
  it("reads every way the backend can say true", () => {
    for (const value of [true, 1, "true", "True", "1"]) expect(ruleIsOn(value)).toBe(true)
  })

  it("reads absent, false and zero as off", () => {
    for (const value of [undefined, null, false, 0, "false", "False", "0", ""]) {
      expect(ruleIsOn(value)).toBe(false)
    }
  })

  it("is read by the register page from the snapshot, and off when that fails", async () => {
    const fetchPage = vi.fn().mockResolvedValue(registerPage([apiRow()]))
    const on = await loadRegisterPage({}, 1, {
      fetchPage,
      fetchImport: noImport,
      fetchSnapshot: vi.fn().mockResolvedValue({ rules: { repairRequestsEnabled: 1 } }),
    })
    expect(on.repairRequestsEnabled).toBe(true)

    const older = await loadRegisterPage({}, 1, {
      fetchPage,
      fetchImport: noImport,
      fetchSnapshot: vi.fn().mockResolvedValue({ rules: { agingBands: "0-15" } }),
    })
    expect(older.repairRequestsEnabled).toBe(false)

    const failed = await loadRegisterPage({}, 1, {
      fetchPage,
      fetchImport: noImport,
      fetchSnapshot: vi.fn().mockRejectedValue(new Error("down")),
    })
    expect(failed.repairRequestsEnabled).toBe(false)
  })
})

describe("the days-open sort cycle", () => {
  it("starts with the longest-waiting first", () => {
    // The question a reader opens this column with is "what has been waiting
    // longest", not "what is newest".
    expect(nextDaysOpenSort(undefined)).toBe("-daysOpen")
  })

  it("then shortest first", () => {
    expect(nextDaysOpenSort("-daysOpen")).toBe("daysOpen")
  })

  it("then back to the register's own order", () => {
    // Three states, not two: a reader can always get back to what they saw
    // when they arrived.
    expect(nextDaysOpenSort("daysOpen")).toBeUndefined()
  })

  it("treats an order it does not know as no order", () => {
    expect(nextDaysOpenSort("vendor")).toBe("-daysOpen")
  })
})

describe("an imported register", () => {
  const fetchSnapshot = vi.fn().mockResolvedValue({ rules: {} })
  const summary = {
    source: "prod",
    exportedAt: "2026-12-15T14:00:00Z",
    referenceDate: "2026-12-02",
    lines: 12769,
    verdicts: 3115,
  }

  it("asks the backend for the imported rows and says so on the page", async () => {
    const fetchPage = vi.fn().mockResolvedValue(registerPage([apiRow()]))
    const page = await loadRegisterPage({ plant: "1300" }, 1, {
      fetchPage,
      fetchSnapshot,
      fetchImport: async () => summary,
    })

    expect(fetchPage).toHaveBeenCalledWith(expect.objectContaining({ source: "prod" }))
    expect(page.importedFrom).toEqual(summary)
  })

  it("asks for nothing in particular when none is loaded", async () => {
    const fetchPage = vi.fn().mockResolvedValue(registerPage([apiRow()]))
    const page = await loadRegisterPage({}, 1, { fetchPage, fetchSnapshot, fetchImport: noImport })

    expect(fetchPage).toHaveBeenCalledWith(expect.objectContaining({ source: undefined }))
    expect(page.importedFrom).toBeNull()
  })

  it("exports the register on screen, not the live one", async () => {
    const fetchPage = vi.fn().mockResolvedValue(registerPage([apiRow()]))
    await fetchAllRegisterLines({ plant: "1300" }, fetchPage, "prod")

    expect(fetchPage).toHaveBeenCalledWith(expect.objectContaining({ source: "prod" }))
  })
})
