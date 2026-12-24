import { describe, expect, it } from "vitest"

import type { ActException } from "@/lib/api/i13"
import { exceptionSteps, whyRaised } from "@/features/initiative-13/utils/exception-view"

function exception(over: Partial<ActException>): ActException {
  return {
    exceptionId: "ACT-1",
    exceptionType: "NOT_ISSUED_30_DAYS",
    status: "AWAITING_REQUESTER",
    material: "4000002200",
    plant: "1300",
    reservationNumber: "2041345",
    reservationItem: "1",
    sessionId: "S1N8AXM48P",
    ledgerEntryId: null,
    ownerRequesterId: "KKUNDERU",
    detectedAt: "2026-12-04T00:52:13Z",
    requesterDueAt: "2026-12-16T09:39:16Z",
    escalatedAt: null,
    resolvedAt: null,
    currentAssigneeType: null,
    currentAssigneeId: null,
    routingStatus: null,
    reason: "Planned use from 2026-11-04, nothing issued after 30 days",
    evidence: { basis: "PLANNED", since: "2026-11-04", days: "30" },
    createdAt: null,
    updatedAt: null,
    ...over,
  }
}

describe("whyRaised (user review, 24 Dec 2026)", () => {
  it("says each type in one short line from its evidence", () => {
    expect(whyRaised(exception({}))).toBe("Planned use from 4 Nov 2026, nothing issued in 30 days")
    expect(whyRaised(exception({ evidence: { basis: "RECEIVED", since: "2026-10-01", days: "30" } }))).toBe(
      "Received 1 Oct 2026, nothing issued in 30 days"
    )
    expect(
      whyRaised(exception({ exceptionType: "PLAN_BREACH", evidence: { planned_use_date: "2026-12-19" } }))
    ).toBe("Plan window ended 19 Dec 2026, nothing issued")
    expect(
      whyRaised(exception({ exceptionType: "NO_PLAN", evidence: { no_plan_reason: "MISSING_SESSION" } }))
    ).toBe("Reserved without an assistant plan (no assistant session)")
    expect(
      whyRaised(
        exception({
          exceptionType: "QUANTITY_OVERRIDE",
          evidence: { requested_quantity: "12.000", suggested_quantity: "10.000" },
        })
      )
    ).toBe("Kept 12 against the suggested 10")
  })

  it("falls back to detection's text with readable dates", () => {
    expect(whyRaised(exception({ evidence: {}, reason: "Window ended 2026-12-02" }))).toBe("Window ended 2 Dec 2026")
  })
})

describe("exceptionSteps", () => {
  const now = new Date("2026-12-24T12:00:00Z")

  it("an overdue request for a reason is red, the HOD and closing still to come", () => {
    expect(exceptionSteps(exception({}), now)).toEqual([
      { label: "Planned use starts", detail: "4 Nov 2026", state: "done" },
      { label: "Exception raised", detail: "4 Dec 2026", state: "late" },
      { label: "Waiting for the requester", detail: "Reason due 16 Dec 2026", state: "late" },
      { label: "Plant HOD", detail: "If no reason is given", state: "todo" },
      { label: "Closed", detail: "Not yet", state: "todo" },
    ])
  })

  it("a reason not yet due is the current step", () => {
    const steps = exceptionSteps(exception({ requesterDueAt: "2027-01-03T00:00:00Z" }), now)
    expect(steps[2]).toEqual({ label: "Waiting for the requester", detail: "Reason due 3 Jan 2027", state: "current" })
  })

  it("a closed exception is green all the way", () => {
    const steps = exceptionSteps(
      exception({
        exceptionType: "PLAN_BREACH",
        status: "RESOLVED",
        evidence: { planned_use_date: "2026-12-02" },
        resolvedAt: "2026-12-15T20:31:06Z",
      }),
      now
    )
    expect(steps.map((s) => s.state)).toEqual(["done", "done", "done", "todo", "done"])
    expect(steps.at(-1)).toEqual({ label: "Closed", detail: "15 Dec 2026", state: "done" })
  })

  it("an escalated one shows when it went to the HOD", () => {
    const steps = exceptionSteps(exception({ status: "ESCALATED", escalatedAt: "2026-12-21T08:00:00Z" }), now)
    expect(steps[3]).toEqual({ label: "Plant HOD", detail: "Since 21 Dec 2026", state: "late" })
  })
})
