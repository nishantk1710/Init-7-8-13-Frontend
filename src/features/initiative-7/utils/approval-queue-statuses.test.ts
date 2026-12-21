import { describe, expect, it } from "vitest"

import { isInApprovalQueue, SUBMITTED_STATUSES } from "./approval-queue-statuses"
import { mapStatus } from "@/features/initiative-7/services/i7-api"

describe("the approval queues", () => {
  it.each(["PENDING_APPROVAL", "HELD", "ADJUSTED", "SENT_BACK", "APPROVED", "SAP_EXECUTION_PENDING", "REJECTED", "SAP_EXECUTED"])(
    "read %s",
    (status) => {
      expect(isInApprovalQueue(status)).toBe(true)
    },
  )

  it.each(["NOT_EVALUABLE", "READY_FOR_REVIEW", "DOWNGRADE_RECOMMENDED", "SOMETHING_NEW", ""])(
    "never read %s: nothing was submitted to approvers, or the item is closed",
    (status) => {
      expect(isInApprovalQueue(status)).toBe(false)
      expect(SUBMITTED_STATUSES).not.toContain(status)
    },
  )

  it("do not hold a Closed row: a criticality downgrade is closed, not rejected and not pending", () => {
    expect(mapStatus("DOWNGRADE_RECOMMENDED")).toBe("Closed")
    expect(mapStatus("REJECTED")).toBe("Rejected")
    expect(SUBMITTED_STATUSES.map(mapStatus)).not.toContain("Closed")
  })
})
