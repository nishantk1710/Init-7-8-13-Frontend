import { describe, expect, it } from "vitest"

import type { RepairChain } from "@/features/initiative-8/types/repair"
import { REGISTER_CSV_HEADERS, registerRowsToCsv } from "@/features/initiative-8/utils/register-view"
import { sapUser } from "@/features/initiative-8/utils/sap-user"

/**
 * The register's export, and the two people on it (7-Dec-2026).
 *
 * The distinction these tests exist to protect: "NA" means this line can
 * never have a requester, an empty cell means SAP sent none. Collapsing them
 * turns 5,392 new-purchase rows into what looks like a hole in the feed.
 */

const base = {
  id: "4500001639-10",
  lineKind: "PO",
  lineType: "REPAIR",
  material: { materialId: "8000005700", materialCode: "8000005700", description: "APRON FEEDER TAIL SHAFT" },
  plant: { plantId: "1500", name: "Gamsberg" },
  repairPR: { type: "PR", documentNumber: "2000028450", line: "10" },
  repairPO: { type: "PO", documentNumber: "4500001639", line: "10" },
  lineStatus: "OPEN",
  reservation: "1877413",
  reservationDate: "10 Apr 2025",
  reservedBy: "KKUNDERU",
  reservedByName: "Kagiso Kunderu",
  raisedBy: "6038084",
  raisedByName: "Thabo Mokoena",
  vendor: "500750",
  vendorName: "Osborn Engineered Products SA",
  repairStatus: "PO Issued",
  declarationStatus: "Historical",
  overdueStatus: "OVERDUE",
  leadTimeStatus: "BEYOND_LEAD_TIME",
  daysOpen: 574,
  agingBucket: "60+",
  qtyUnderRepair: 1,
  raisedAt: "09 May 2025",
} as unknown as RepairChain

const row = (overrides: Partial<RepairChain> = {}) =>
  registerRowsToCsv([{ ...base, ...overrides } as RepairChain])[0]

const cell = (header: string, overrides: Partial<RepairChain> = {}) =>
  row(overrides)[REGISTER_CSV_HEADERS.indexOf(header)]

describe("the register export", () => {
  it("gives every header a cell", () => {
    // The headers and the row are built in two separate places, so nothing
    // but this keeps them the same length. One added to either without the
    // other silently shifts every column after it.
    expect(row()).toHaveLength(REGISTER_CSV_HEADERS.length)
  })

  it("exports both people as a name and as the SAP ID beside it", () => {
    // Both, because the export is checked against SAP, where only the ID is
    // searchable, and a name alone cannot be looked up.
    expect(cell("Requested by")).toBe("Kagiso Kunderu")
    expect(cell("Requested by (SAP ID)")).toBe("KKUNDERU")
    expect(cell("PR raised by")).toBe("Thabo Mokoena")
    expect(cell("PR raised by (SAP ID)")).toBe("6038084")
  })

  it("falls back to the ID where SAP knows no name for the user", () => {
    const where = { reservedByName: undefined, raisedByName: undefined }
    expect(cell("Requested by", where)).toBe("KKUNDERU")
    expect(cell("PR raised by", where)).toBe("6038084")
    // The ID column repeats it rather than leaving a hole in a column
    // somebody is about to filter on.
    expect(cell("Requested by (SAP ID)", where)).toBe("KKUNDERU")
  })

  it("says NA on a new purchase, which no reservation raised", () => {
    const purchase = {
      lineType: "NEW_PURCHASE",
      reservation: undefined,
      reservedBy: undefined,
      reservedByName: undefined,
      reservationDate: undefined,
    } as Partial<RepairChain>
    expect(cell("Requested by", purchase)).toBe("NA")
    expect(cell("Requested by (SAP ID)", purchase)).toBe("NA")
    expect(cell("Reservation created", purchase)).toBe("NA")
    // ERNAM survives: every line is raised from a requisition, and on a new
    // purchase that desk is the only name the line has.
    expect(cell("PR raised by", purchase)).toBe("Thabo Mokoena")
  })

  it("leaves a repair with no reservation user empty, never NA", () => {
    // It could have had one and SAP sent none -- a different statement from
    // the new purchase above, and the reason these are two tests.
    const quiet = { reservedBy: undefined, reservedByName: undefined } as Partial<RepairChain>
    expect(cell("Requested by", quiet)).toBe("")
    expect(cell("Requested by (SAP ID)", quiet)).toBe("")
  })
})

describe("sapUser", () => {
  it("leads with the name and keeps the ID beside it", () => {
    expect(sapUser("KKUNDERU", "Kagiso Kunderu")).toEqual({ name: "Kagiso Kunderu", sapId: "KKUNDERU" })
  })

  it("shows the ID alone where SAP knows no name", () => {
    expect(sapUser("6038084", null)).toEqual({ name: "6038084", sapId: null })
  })

  it("does not print a desk account twice", () => {
    // SAP answers NAME_TEXT with the user ID for an account with no person
    // behind it, and "REP / REP" reads as two facts where there is one.
    expect(sapUser("REP", "REP")).toEqual({ name: "REP", sapId: null })
  })

  it("is nothing at all where SAP sent no user", () => {
    expect(sapUser(undefined, undefined)).toBeNull()
    expect(sapUser("   ", "")).toBeNull()
  })
})
