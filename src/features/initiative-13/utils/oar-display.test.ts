import { describe, expect, it } from "vitest"

import type { UtilisationLedgerEntry } from "@/lib/api/i13"

import {
  coverTone,
  displayTone,
  formatShare,
  idleTone,
  isDirectPo,
  closedDetail,
  journeySteps,
  journeyStop,
  percentLabel,
  relativeDue,
} from "./oar-display"

describe("coverTone", () => {
  it("is urgent under one month", () => {
    expect(coverTone(0)).toBe("urgent")
    expect(coverTone(0.9)).toBe("urgent")
  })

  it("counts exactly 1 and exactly 6 months as in between", () => {
    expect(coverTone(1)).toBe("caution")
    expect(coverTone(6)).toBe("caution")
  })

  it("is healthy over six months", () => {
    expect(coverTone(6.1)).toBe("healthy")
  })
})

describe("idleTone", () => {
  it("turns red at 150 days", () => {
    expect(idleTone(149)).toBe("caution")
    expect(idleTone(150)).toBe("urgent")
  })
})

describe("displayTone", () => {
  it("maps the status-label tones", () => {
    expect(displayTone("success")).toBe("healthy")
    expect(displayTone("warning")).toBe("caution")
    expect(displayTone("danger")).toBe("urgent")
    expect(displayTone("info")).toBe("primary")
    expect(displayTone("neutral")).toBe("neutral")
  })
})

describe("shares", () => {
  it("never rounds a real share to 0 or 100", () => {
    expect(formatShare(0.4)).toBe("0.4")
    expect(formatShare(99.6)).toBe("99.6")
    expect(formatShare(42.4)).toBe("42")
  })

  it("is 0% of an empty total", () => {
    expect(percentLabel(5, 0)).toBe("0%")
    expect(percentLabel(1, 4)).toBe("25%")
  })
})

describe("relativeDue", () => {
  const now = new Date("2026-10-22T15:00:00Z")

  it("counts whole days ahead", () => {
    expect(relativeDue("2026-10-27T09:00:00Z", now)).toEqual({ label: "in 5 days", overdue: false })
    expect(relativeDue("2026-10-23T01:00:00Z", now)).toEqual({ label: "in 1 day", overdue: false })
  })

  it("says today, and overdue for the past", () => {
    expect(relativeDue("2026-10-22T23:00:00Z", now)).toEqual({ label: "due today", overdue: false })
    expect(relativeDue("2026-10-19T09:00:00Z", now)).toEqual({ label: "3 days overdue", overdue: true })
  })

  it("is null for an unreadable date", () => {
    expect(relativeDue("not a date", now)).toBeNull()
  })
})

const entry: UtilisationLedgerEntry = {
  ledgerId: "L1",
  material: "100",
  plant: "1300",
  reservationNumber: "5001",
  reservationItem: "1",
  prNumber: "1001",
  prItem: "10",
  poNumber: "4501",
  poItem: null,
  receivedQuantity: 2,
  issuedQuantity: null,
  openQuantity: 2,
  orderedQuantity: null,
  firstGrDate: "2026-10-01",
  latestGrDate: "2026-10-05",
  firstGiDate: null,
  latestGiDate: null,
  expectedDeliveryDate: null,
  procurementStatus: "RECEIVED",
  utilisationStatus: "NOT_ISSUED",
  linkageStatus: "FULL_CHAIN",
  dataSource: "SAP",
  attributionStatus: null,
  attributionEvidence: null,
  issueMatch: null,
  deliveryCount: 1,
  nextPlannedIssueDate: null,
  nextPlannedIssueQuantity: null,
}

describe("journeySteps", () => {
  it("ends at Closed in SAP on a closed line, with what was received, and does not stop at goods receipt", () => {
    const closed = { ...entry, procurementStatus: "CLOSED" as const, firstGrDate: null, latestGrDate: null, receivedQuantity: 2, orderedQuantity: 6, unit: "EA" }
    const steps = journeySteps(closed)
    expect(steps.map((s) => s.key)).toEqual(["reservation", "pr", "po", "gr", "closed"])
    expect(steps[4].detail).toBe("No more will be delivered · 2 of 6 EA received")
    expect(journeyStop(steps)).toBeNull()
    expect(closedDetail({ receivedQuantity: null, orderedQuantity: null, unit: null })).toBe("No more will be delivered · 0 received")
  })

  it("runs from the reservation that raised the PR to goods receipt", () => {
    const steps = journeySteps(entry)
    expect(steps.map((s) => s.key)).toEqual(["reservation", "pr", "po", "gr"])
    expect(steps.map((s) => s.reached)).toEqual([true, true, true, true])
    expect(steps[0].detail).toBe("Rsnum 5001/1")
    expect(steps[2].detail).toBe("PO 4501")
    expect(steps[3].detail).toBe("First 2026-10-01, latest 2026-10-05")
  })

  it("dates the reservation and PR steps when the backend sends their creation dates", () => {
    const dated = { ...entry, reservationCreatedOn: "2026-09-02", prCreatedOn: "2026-09-04" }
    const steps = journeySteps(dated)
    expect(steps.map((s) => s.date !== null)).toEqual([true, true, false, false])
    expect(steps[0].date).toContain("2026")
    // Not sent (an older backend, or SAP has no date): no date line.
    expect(journeySteps(entry).every((s) => s.date === null)).toBe(true)
  })

  it("dates the PO step (EKKO-AEDAT) and names who created the PR and PO (ERNAM)", () => {
    const dated = { ...entry, prCreatedBy: "6038084", poCreatedOn: "2026-09-10", poCreatedBy: "BINCO " }
    const steps = journeySteps(dated)
    expect(steps[2].date).toContain("2026")
    expect(steps.map((s) => s.by)).toEqual([null, "6038084", "BINCO", null])
    // An older backend sends neither: no "by" line.
    expect(journeySteps(entry).every((s) => s.by === null)).toBe(true)
    // Named from SAP's user master: "Name (ID)".
    const named = { ...dated, prCreatedByName: "Chardon Links", poCreatedByName: "Bin Co" }
    expect(journeySteps(named).map((s) => s.by)).toEqual([null, "Chardon Links (6038084)", "Bin Co (BINCO)", null])
  })

  it("starts a stock refill at its PR, and never shows a goods issue", () => {
    const refill = { ...entry, reservationNumber: null, firstGiDate: "2026-10-09" }
    expect(journeySteps(refill).map((s) => s.key)).toEqual(["pr", "po", "gr"])
  })

  it("starts a direct PO -- no reservation, no PR -- at its PO (8 Dec 2026)", () => {
    const direct = { ...entry, reservationNumber: null, prNumber: null, prItem: null }
    expect(isDirectPo(direct)).toBe(true)
    const steps = journeySteps(direct)
    expect(steps.map((s) => s.key)).toEqual(["po", "gr"])
    expect(journeyStop(steps)).toBeNull()
    // A reservation line always has its PR step, linked or not.
    expect(isDirectPo({ ...entry, prNumber: null })).toBe(false)
    expect(isDirectPo({ ...direct, poNumber: null })).toBe(false)
  })
})

describe("journeyStop", () => {
  it("is null once the goods receipt is recorded", () => {
    expect(journeyStop(journeySteps(entry))).toBeNull()
  })

  it("names the furthest step reached and the next one", () => {
    const ordered = { ...entry, firstGrDate: null, latestGrDate: null }
    const stop = journeyStop(journeySteps(ordered))
    expect(stop?.after?.label).toBe("PO")
    expect(stop?.next.label).toBe("Goods receipt")
  })

  it("stops before the first step when nothing is linked", () => {
    const bare = { ...entry, reservationNumber: null, prNumber: null, poNumber: null, firstGrDate: null }
    expect(journeyStop(journeySteps(bare))).toEqual({ after: null, next: expect.objectContaining({ key: "pr" }) })
  })
})
