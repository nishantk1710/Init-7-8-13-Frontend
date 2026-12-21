import { describe, expect, it } from "vitest"

import { blockingReasonText } from "@/features/initiative-7/utils/blocking-reason"

describe("blockingReasonText", () => {
  it("puts the no-neighbours blocker in words", () => {
    expect(blockingReasonText("NO_SIMILAR_MATERIALS_FOUND")).toMatch(/No similar materials were found/)
  })

  it("reads an older row's SUCCESS (the search's status, not a result) the same way", () => {
    expect(blockingReasonText("SUCCESS")).toBe(blockingReasonText("NO_SIMILAR_MATERIALS_FOUND"))
  })

  it("explains too few and none-qualifying neighbours differently", () => {
    expect(blockingReasonText("NOT_EVALUABLE_INSUFFICIENT_NEIGHBOURS")).toMatch(/Too few/)
    expect(blockingReasonText("NO_ELIGIBLE_NEIGHBORS")).toMatch(/None of the similar materials qualified/)
  })

  it("explains an unsigned service level", () => {
    expect(blockingReasonText("SERVICE_LEVEL_UNSET")).toMatch(/service level/)
  })

  it("shows an unknown reason exactly as the backend wrote it, never a guess", () => {
    expect(blockingReasonText("safety stock status=X, rop status=X")).toBe("safety stock status=X, rop status=X")
  })
})

describe("blockingReasonText: the history gate", () => {
  it("words INSUFFICIENT_HISTORY for a COLD_START material", () => {
    expect(blockingReasonText("INSUFFICIENT_HISTORY", "COLD_START")).toBe(
      "This material does not have sufficient consumption history. OAR stock recommendations are not generated.",
    )
  })

  it("uses the clearer no-history wording for a NO_HISTORY material", () => {
    expect(blockingReasonText("INSUFFICIENT_HISTORY", "NO_HISTORY")).toBe(
      "This material has no consumption history. OAR stock recommendations cannot be generated.",
    )
  })

  it("words an unknown history status without guessing", () => {
    expect(blockingReasonText("HISTORY_STATUS_UNKNOWN")).toMatch(/not known/)
  })
})

describe("blockingReasonText: an incomplete history window", () => {
  it("says the SAP data is missing a month, not that the material lacks history", () => {
    const text = blockingReasonText("INCOMPLETE_HISTORY_WINDOW")
    expect(text).toMatch(/missing or incomplete/)
    expect(text).not.toMatch(/no consumption history/)
  })
})

describe("a criticality review", () => {
  it("says a reviewer has to decide, not that something failed", () => {
    expect(blockingReasonText("CRITICALITY_REVIEW")).toMatch(/production stopper/)
  })
})
