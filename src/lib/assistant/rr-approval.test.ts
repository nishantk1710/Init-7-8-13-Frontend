import { describe, expect, it } from "vitest"

import type { ApiApprovalLevel, ApiLineApproval } from "@/lib/api/assistant"
import {
  APPROVAL_FILTERS,
  APPROVAL_STATUS_LABEL,
  APPROVAL_TONE,
  approvalHeadline,
  approversText,
  levelViews,
  lineValueText,
  pendingText,
  sapRequestText,
} from "@/lib/assistant/rr-approval"

function levels(...states: ApiApprovalLevel["state"][]): ApiApprovalLevel[] {
  return [1, 2, 3, 4].map((level) => {
    const state = states[level - 1] ?? "not_required"
    const acted = state === "approved" || state === "rejected"
    return {
      level,
      state,
      by: acted ? `HOD${level}` : null,
      byName: acted && level === 1 ? "Thandi Hod" : null,
      on: acted ? "2026-11-04" : null,
    }
  })
}

function approval(overrides: Partial<ApiLineApproval> = {}): ApiLineApproval {
  return {
    status: "pending",
    rrNumber: "RR10235775",
    rrItem: "20",
    itemValue: "65794.000",
    departmentCode: "10100",
    rrCreatedOn: "2026-11-03",
    currentLevel: 2,
    levelsNeeded: 2,
    pendingSince: "2026-11-04",
    pendingDays: 3,
    overdue: true,
    approvers: [
      { userId: "HODX", name: "Pieter Approver" },
      { userId: "HODY", name: null },
    ],
    levels: levels("approved", "pending"),
    reservationNumber: null,
    checkedAt: "2026-11-07T10:00:00Z",
    earlier: [],
    ...overrides,
  }
}

describe("approvalHeadline", () => {
  it("names the level waiting and how many the line needs", () => {
    expect(approvalHeadline(approval())).toBe("Waiting on HOD 2 of 2")
  })

  it("says who rejected and when", () => {
    const a = approval({ status: "rejected", currentLevel: 1, levels: levels("rejected") })
    expect(approvalHeadline(a)).toBe("Rejected at HOD 1 by Thandi Hod on 04 Nov 2026")
  })

  it("falls back to the SAP user when SAP's user list has no name", () => {
    const a = approval({ status: "rejected", currentLevel: 2, levels: levels("approved", "rejected") })
    expect(approvalHeadline(a)).toBe("Rejected at HOD 2 by HOD2 on 04 Nov 2026")
  })

  it("tells a finished chain from a created reservation", () => {
    expect(approvalHeadline(approval({ status: "approved" }))).toMatch(/waiting for SAP to create the reservation/)
    expect(approvalHeadline(approval({ status: "reserved", reservationNumber: "2041345" }))).toBe(
      "Approved, reservation 2041345 created"
    )
  })
})

describe("pendingText", () => {
  it("counts the days at the level", () => {
    expect(pendingText(approval())).toBe("3 days, since 04 Nov 2026")
    expect(pendingText(approval({ pendingDays: 1 }))).toBe("1 day, since 04 Nov 2026")
    expect(pendingText(approval({ pendingDays: 0 }))).toBe("since 04 Nov 2026")
  })

  it("is nothing once the line is no longer pending", () => {
    expect(pendingText(approval({ status: "reserved" }))).toBeNull()
  })
})

describe("approversText", () => {
  it("lists them as listed in SAP, not as certain", () => {
    expect(approversText(approval())).toBe("Listed in SAP for HOD 2: Pieter Approver, HODY")
  })

  it("says so when SAP lists nobody", () => {
    expect(approversText(approval({ approvers: [] }))).toBe("No HOD 2 is listed in SAP for department 10100")
  })
})

describe("levelViews", () => {
  it("draws only the levels SAP needed or touched", () => {
    expect(levelViews(approval()).map((l) => [l.label, l.stateLabel, l.who, l.on])).toEqual([
      ["HOD 1", "Approved", "Thandi Hod", "04 Nov 2026"],
      ["HOD 2", "Waiting", null, null],
    ])
  })

  it("keeps a skipped level visible", () => {
    const a = approval({ levels: levels("skipped", "approved", "pending"), currentLevel: 3, levelsNeeded: 3 })
    expect(levelViews(a).map((l) => l.stateLabel)).toEqual(["Skipped in SAP", "Approved", "Waiting"])
  })
})

describe("values and references", () => {
  it("shows SAP's line value in rand", () => {
    expect(lineValueText(approval())).toBe("R 65,794")
    expect(lineValueText(approval({ itemValue: null }))).toBeNull()
  })

  it("sums up the SAP request item", () => {
    expect(sapRequestText(approval())).toBe("RR10235775 · item 20 · R 65,794 · needs HOD 1 and 2")
    expect(sapRequestText(approval({ levelsNeeded: 3 }))).toBe("RR10235775 · item 20 · R 65,794 · needs HOD 1, 2 and 3")
    expect(sapRequestText(approval({ levelsNeeded: 1, itemValue: null }))).toBe("RR10235775 · item 20 · needs HOD 1")
  })
})

describe("labels", () => {
  it("has a label and a tone for every status, and filters on the backend's values", () => {
    const statuses = ["not_raised", "pending", "rejected", "approved", "reserved", "cancelled"] as const
    for (const s of statuses) {
      expect(APPROVAL_STATUS_LABEL[s]).toBeTruthy()
      expect(APPROVAL_TONE[s]).toBeTruthy()
    }
    expect(APPROVAL_FILTERS[0]).toEqual({ value: null, label: "All" })
    expect(APPROVAL_FILTERS.slice(1).every((f) => f.value && statuses.includes(f.value))).toBe(true)
  })
})
