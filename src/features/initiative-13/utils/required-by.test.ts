import { describe, expect, it } from "vitest"

import { requiredBy, requiredByText } from "./required-by"

const row = {
  sessionId: null as string | null,
  planRecorded: false,
  plannedStart: null as string | null,
  plannedEnd: null as string | null,
  requirementDate: "2026-11-03" as string | null,
}
const assistant = { ...row, sessionId: "S1", planRecorded: true, plannedStart: "2026-11-04", plannedEnd: "2026-11-17" }

describe("Required at (user, 9 Dec 2026): the assistant's window, else SAP's RESB-BDTER as it is", () => {
  it("an assistant reservation reads its planned consumption window", () => {
    expect(requiredBy(assistant)).toEqual({ kind: "plan", text: "04 Nov 2026 → 17 Nov 2026" })
  })

  it("an assistant reservation keeps its window even when SAP holds another requirement date", () => {
    expect(requiredBy({ ...assistant, requirementDate: "2026-12-15" })).toEqual({
      kind: "plan",
      text: "04 Nov 2026 → 17 Nov 2026",
    })
  })

  it("an assistant reservation with no plan, or a plan with no window, says so", () => {
    expect(requiredByText({ ...row, sessionId: "S1" })).toBe("No plan recorded")
    expect(requiredByText({ ...row, sessionId: "S1", planRecorded: true })).toBe("No window given")
  })

  it("a Non-AI reservation shows SAP's requirement date as it is", () => {
    expect(requiredBy(row)).toEqual({ kind: "sap", text: "03 Nov 2026" })
    expect(requiredByText({ ...row, requirementDate: "2026-12-15" })).toBe("15 Dec 2026")
  })

  it("a Non-AI reservation with no requirement date from SAP is Not recorded", () => {
    expect(requiredByText({ ...row, requirementDate: null })).toBe("Not recorded")
  })
})
