import { describe, expect, it } from "vitest"

import type { RepairChain } from "@/features/initiative-8/types/repair"
import { REGISTER_CSV_HEADERS, registerRowsToCsv } from "@/features/initiative-8/utils/register-view"
import {
  closedLineText,
  hasNoReservation,
  prRaisedBy,
  registerCreatedBy,
  registerRequester,
  reservationLabel,
  sapUser,
} from "@/features/initiative-8/utils/sap-user"

/**
 * The register's export, and the people on it (7-Dec-2026).
 *
 * The distinction these tests exist to protect: "NA" means this line can
 * never have a requester, an empty cell means nothing was recorded.
 * Collapsing them turns 5,392 new-purchase rows into what looks like a hole
 * in the feed.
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
  goodsRecipient: "PLANT FITTER",
  raisedBy: "6038084",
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

  it("exports Requester (WEMPF), Created by with its SAP ID, and the PR's ERNAM code", () => {
    expect(cell("Requester")).toBe("PLANT FITTER")
    expect(cell("Reservation created by")).toBe("Kagiso Kunderu")
    expect(cell("Reservation created by (SAP ID)")).toBe("KKUNDERU")
    // No name from SAP's user master: the ID, in both columns.
    expect(cell("PR raised by")).toBe("6038084")
    expect(cell("PR raised by (SAP ID)")).toBe("6038084")
    expect(REGISTER_CSV_HEADERS).not.toContain("Requested by")
  })

  it("names the PR and PO creators from SAP's user master, with each ID beside (8-Dec-2026)", () => {
    const named = {
      raisedByName: "Chardon Links",
      poCreatedBy: "BINCO",
      poCreatedByName: "Bin Co",
    } as Partial<RepairChain>
    expect(cell("PR raised by", named)).toBe("Chardon Links")
    expect(cell("PR raised by (SAP ID)", named)).toBe("6038084")
    expect(cell("PO created by", named)).toBe("Bin Co")
    expect(cell("PO created by (SAP ID)", named)).toBe("BINCO")
    expect(cell("PO created by")).toBe("")
  })

  it("falls back to the ID where SAP knows no name for the user", () => {
    const where = { reservedByName: undefined }
    expect(cell("Reservation created by", where)).toBe("KKUNDERU")
    // The ID column repeats it rather than leaving a hole in a column
    // somebody is about to filter on.
    expect(cell("Reservation created by (SAP ID)", where)).toBe("KKUNDERU")
  })

  it("on a line raised through the assistant: the typed requester and the signed-in user", () => {
    const assistant = {
      declarationSessionId: "S1",
      requestedFor: "Leon Boyce",
      createdByUser: "Mike Smith",
      createdByUserEmail: "mike@example.com",
    } as Partial<RepairChain>
    expect(cell("Requester", assistant)).toBe("Leon Boyce")
    expect(cell("Reservation created by", assistant)).toBe("Mike Smith")
    // The SAP user who keyed the reservation in stays in its own column.
    expect(cell("Reservation created by (SAP ID)", assistant)).toBe("KKUNDERU")
  })

  it("says NA on a new purchase, which no reservation raised", () => {
    const purchase = {
      lineType: "NEW_PURCHASE",
      reservation: undefined,
      reservedBy: undefined,
      reservedByName: undefined,
      goodsRecipient: undefined,
      reservationDate: undefined,
    } as Partial<RepairChain>
    expect(cell("Requester", purchase)).toBe("NA")
    expect(cell("Reservation created by", purchase)).toBe("NA")
    expect(cell("Reservation created by (SAP ID)", purchase)).toBe("NA")
    expect(cell("Reservation created", purchase)).toBe("NA")
    // ERNAM survives: every line is raised from a requisition, and on a new
    // purchase that desk is the only name the line has.
    expect(cell("PR raised by", purchase)).toBe("6038084")
  })

  it("says NA on a repair raised directly as a PR, with no reservation (8-Dec-2026)", () => {
    const direct = {
      reservation: undefined,
      reservedBy: undefined,
      reservedByName: undefined,
      goodsRecipient: undefined,
      reservationDate: undefined,
    } as Partial<RepairChain>
    expect(cell("Reservation", direct)).toBe("NA")
    expect(cell("Requester", direct)).toBe("NA")
    expect(cell("Reservation created by", direct)).toBe("NA")
    expect(cell("Reservation created", direct)).toBe("NA")
  })

  it("keeps the typed requester on an AI line even with no reservation", () => {
    const assistant = {
      reservation: undefined,
      goodsRecipient: undefined,
      declarationSessionId: "S1",
      requestedFor: "Leon Boyce",
      createdByUser: "Mike Smith",
    } as Partial<RepairChain>
    expect(cell("Requester", assistant)).toBe("Leon Boyce")
    expect(cell("Reservation created by", assistant)).toBe("Mike Smith")
  })

  it("exports the reservation as RSNUM/RSPOS", () => {
    expect(cell("Reservation")).toBe("1877413")
    expect(cell("Reservation", { reservationItem: "0001" })).toBe("1877413/0001")
  })

  it("names the assistant session behind the line, else Non-AI", () => {
    expect(cell("Session")).toBe("Non-AI")
    expect(cell("Session", { declarationSessionId: "S7K2", declarationSessionReference: "R12/1" })).toBe("R12/1")
    expect(cell("Session", { declarationSessionId: "S7K2" })).toBe("S7K2")
  })

  it("leaves a repair with no reservation user empty, never NA", () => {
    // It could have had one and SAP sent none -- a different statement from
    // the new purchase above, and the reason these are two tests.
    const quiet = { reservedBy: undefined, reservedByName: undefined, goodsRecipient: undefined } as Partial<RepairChain>
    expect(cell("Requester", quiet)).toBe("")
    expect(cell("Reservation created by", quiet)).toBe("")
    expect(cell("Reservation created by (SAP ID)", quiet)).toBe("")
  })

  it("writes Received or Closed in Days open on a closed line, as the register shows it", () => {
    expect(cell("Days open")).toBe(574)
    expect(cell("Days open", { lineStatus: "CLOSED", qtyUnderRepair: 0 })).toBe("Received")
    expect(cell("Days open", { lineStatus: "CLOSED", qtyUnderRepair: 1 })).toBe("Closed, not received")
  })
})

describe("Requester and Created by", () => {
  it("directly in SAP: WEMPF as typed, and the reservation's SAP user", () => {
    expect(registerRequester({ goodsRecipient: " S21 " })).toEqual({ name: "S21", detail: null })
    expect(registerCreatedBy({ reservedBy: "KKUNDERU", reservedByName: "Kagiso Kunderu" })).toEqual({
      name: "Kagiso Kunderu",
      detail: "KKUNDERU",
    })
  })

  it("through the assistant: the typed name, never WEMPF; the signed-in user, else the SAP user", () => {
    const line = { declarationSessionId: "S1", goodsRecipient: "Test", reservedBy: "KKUNDERU" }
    expect(registerRequester({ ...line, requestedFor: "mike" })).toEqual({ name: "mike", detail: null })
    expect(registerRequester(line)).toBeNull()
    expect(
      registerCreatedBy({ ...line, createdByUser: "Mike Smith", createdByUserEmail: "mike@example.com" })
    ).toEqual({ name: "Mike Smith", detail: "mike@example.com" })
    // Sign-in off: no signed-in user is sent, so the SAP user stands in.
    expect(registerCreatedBy(line)).toEqual({ name: "KKUNDERU", detail: null })
  })

  it("PR raised by: the name with the ERNAM code beneath, or the code alone", () => {
    expect(prRaisedBy(" 6038084 ", "Chardon Links")).toEqual({ name: "Chardon Links", detail: "6038084" })
    expect(prRaisedBy(" 6038084 ")).toEqual({ name: "6038084", detail: null })
    expect(prRaisedBy(undefined)).toBeNull()
  })

  it("a closed line reads Received where the units came back, Closed, not received where nothing did", () => {
    expect(closedLineText({ lineStatus: "OPEN", qtyUnderRepair: 0 })).toBeNull()
    expect(closedLineText({ lineStatus: "CLOSED", qtyUnderRepair: 0 })).toBe("Received")
    expect(closedLineText({ lineStatus: "CLOSED", qtyUnderRepair: 2 })).toBe("Closed, not received")
  })
})

describe("reservationLabel and hasNoReservation", () => {
  it("shows RSNUM/RSPOS, the number alone without an item, and null with none", () => {
    expect(reservationLabel({ reservation: "1977039", reservationItem: "0001" })).toBe("1977039/0001")
    expect(reservationLabel({ reservation: "1977039" })).toBe("1977039")
    expect(reservationLabel({ reservation: " " })).toBeNull()
    expect(reservationLabel({})).toBeNull()
  })

  it("calls a line with no reservation one raised directly as a PR", () => {
    expect(hasNoReservation({})).toBe(true)
    expect(hasNoReservation({ reservation: "" })).toBe(true)
    expect(hasNoReservation({ reservation: "1977039" })).toBe(false)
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
