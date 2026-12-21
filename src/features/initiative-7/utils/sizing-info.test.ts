import { describe, expect, it } from "vitest"

import type { ApiSizingInfo } from "@/features/initiative-7/types/api"
import type { Recommendation, SizingInfo } from "@/features/initiative-7/types/inventory"
import {
  canConfirmCriticalityReview,
  criticalityChoiceOptions,
  DEFAULT_REVIEW_ROLES,
  downgradeSummary,
  fallbackChainText,
  isCriticalityReviewPending,
  isInsuranceMinimum,
  ledgerActionLabel,
  mapSizingInfo,
  reviewPanelProps,
  showSimilarMaterials,
  sizingFlagInfo,
  sizingFlagsOf,
  sizingMethodAdminLine,
  sizingMethodLabel,
  sizingMethodWithModel,
  submitBlockedByReview,
} from "./sizing-info"

function apiSizing(overrides: Partial<ApiSizingInfo> = {}): ApiSizingInfo {
  return {
    method_requested: "oar_statistic",
    method_used: "oar_statistic",
    model_type: null,
    model_version: null,
    fallback_chain: [],
    history_tier: "RICH",
    demand_pattern: "SMOOTH",
    lead_time_source: "PLIFZ",
    review_flags: [],
    action: null,
    values_source: "SIZED",
    insurance_min_rop: null,
    insurance_min_max: null,
    criticality_review: null,
    reason: "Based on this material's own usage.",
    key_values: [{ label: "Variability cover", value: "5.03" }],
    shadow: [{ method: "oar_model", status: "SIZED", rop: "15", max_stock: 43, note: null }],
    donor_reference: null,
    show_donors: false,
    ...overrides,
  }
}

function sizing(overrides: Partial<SizingInfo> = {}): SizingInfo {
  return { ...mapSizingInfo(apiSizing())!, ...overrides }
}

describe("mapSizingInfo", () => {
  it("is undefined when there is no sizing block (a stock item, or an older backend)", () => {
    expect(mapSizingInfo(null)).toBeUndefined()
    expect(mapSizingInfo(undefined)).toBeUndefined()
  })

  it("reads every field of the wire shape into the app's camelCase type", () => {
    const mapped = mapSizingInfo(
      apiSizing({
        method_requested: "oar_model",
        method_used: "oar_statistic",
        model_type: "ses",
        model_version: "v3",
        fallback_chain: ["LIGHTGBM_NOT_AVAILABLE", "NO_MONTHLY_SERIES"],
        history_tier: "SPARSE",
        demand_pattern: "INTERMITTENT",
        lead_time_source: "PO_MEDIAN",
        review_flags: ["MAX_ABOVE_12M_USAGE"],
        action: "CRITICALITY_REVIEW",
        values_source: "INSURANCE_MINIMUM",
        insurance_min_rop: 0,
        insurance_min_max: 1,
        criticality_review: { choice: "INSURANCE_MINIMUM", decided_by: "alice", decided_at: "2026-12-22T10:00:00Z", comment: "stops the mill" },
        donor_reference: { rop: "12", max_stock: 30, label: "From similar materials." },
        show_donors: true,
      }),
    )
    expect(mapped).toEqual({
      methodRequested: "oar_model",
      methodUsed: "oar_statistic",
      modelType: "ses",
      modelVersion: "v3",
      fallbackChain: ["LIGHTGBM_NOT_AVAILABLE", "NO_MONTHLY_SERIES"],
      historyTier: "SPARSE",
      demandPattern: "INTERMITTENT",
      leadTimeSource: "PO_MEDIAN",
      reviewFlags: ["MAX_ABOVE_12M_USAGE"],
      action: "CRITICALITY_REVIEW",
      valuesSource: "INSURANCE_MINIMUM",
      insuranceMinRop: 0,
      insuranceMinMax: 1,
      criticalityReview: { choice: "INSURANCE_MINIMUM", decidedBy: "alice", decidedAt: "2026-12-22T10:00:00Z", comment: "stops the mill" },
      reason: "Based on this material's own usage.",
      keyValues: [{ label: "Variability cover", value: "5.03" }],
      shadow: [{ method: "oar_model", status: "SIZED", rop: 15, maxStock: 43, note: null }],
      donorReference: { rop: 12, maxStock: 30, label: "From similar materials." },
      showDonors: true,
      reviewRoles: ["Inventory Controller", "Engineering Head"],
    })
  })

  it("keeps a real 0 and turns a missing figure into null, never 0", () => {
    const mapped = mapSizingInfo(apiSizing({ insurance_min_rop: 0, insurance_min_max: null, shadow: [{ method: "similarity", status: null, rop: null, max_stock: "0", note: null }] }))!
    expect(mapped.insuranceMinRop).toBe(0)
    expect(mapped.insuranceMinMax).toBeNull()
    expect(mapped.shadow[0]).toMatchObject({ rop: null, maxStock: 0 })
  })

  it("survives a payload with its lists missing", () => {
    const partial = { method_requested: "similarity", method_used: "similarity" } as unknown as ApiSizingInfo
    const mapped = mapSizingInfo(partial)!
    expect(mapped).toMatchObject({ fallbackChain: [], reviewFlags: [], keyValues: [], shadow: [], showDonors: false, donorReference: null, criticalityReview: null })
  })
})

describe("sizingMethodLabel", () => {
  it.each([
    ["similarity", "Similar materials"],
    ["oar_statistic", "Own usage (statistic)"],
    ["oar_model", "Own usage (model)"],
    [null, "Similar materials"],
    [undefined, "Similar materials"],
    ["something_new", "something_new"],
  ])("%s -> %s", (method, label) => {
    expect(sizingMethodLabel(method)).toBe(label)
  })

  it("adds the model when one answered", () => {
    expect(sizingMethodWithModel("oar_model", "ses")).toBe("Own usage (model) · SES")
    expect(sizingMethodWithModel("oar_statistic", null)).toBe("Own usage (statistic)")
  })
})

describe("sizingFlagInfo", () => {
  it("states what each known flag means: flagged, never silently acted on", () => {
    expect(sizingFlagInfo("MAX_ABOVE_12M_USAGE").description).toBe(
      "Max is above 12 months of this material's own usage; flagged, not capped.",
    )
    expect(sizingFlagInfo("MODEL_DIVERGES_FROM_STATISTIC").description).toBe(
      "The model's reorder point is far from the statistical one; flagged, not overridden.",
    )
    expect(sizingFlagInfo("CRITICALITY_REVIEW").label).toBe("Criticality review suggested")
  })

  it("shows an unknown flag in words rather than dropping it", () => {
    expect(sizingFlagInfo("SOMETHING_NEW")).toEqual({ label: "Something new", description: "SOMETHING_NEW", tone: "default" })
  })

  it("lists each flag once, in the order sent", () => {
    expect(sizingFlagsOf(["B", "A", "B"])).toEqual(["B", "A"])
    expect(sizingFlagsOf(undefined)).toEqual([])
  })
})

describe("ledgerActionLabel", () => {
  it.each([
    ["CRIT_REVIEW", "Criticality review"],
    ["SEND_BACK", "send back"],
    ["APPROVE", "approve"],
    ["RELEASE_HOLD", "release hold"],
  ])("%s reads %s", (action, label) => {
    expect(ledgerActionLabel(action)).toBe(label)
  })
})

type ReviewRow = Pick<Recommendation, "sizingAction" | "criticalityReviewChoice" | "rawStatus">

describe("isCriticalityReviewPending / submitBlockedByReview", () => {
  const cases: [string, ReviewRow, boolean][] = [
    ["flagged, no values, no choice", { sizingAction: "CRITICALITY_REVIEW", criticalityReviewChoice: null, rawStatus: "NOT_EVALUABLE" }, true],
    ["flagged but sized (has values)", { sizingAction: "CRITICALITY_REVIEW", criticalityReviewChoice: null, rawStatus: "READY_FOR_REVIEW" }, false],
    ["already answered Normal", { sizingAction: "CRITICALITY_REVIEW", criticalityReviewChoice: "NORMAL", rawStatus: "NOT_EVALUABLE" }, false],
    ["answered insurance minimum", { sizingAction: "CRITICALITY_REVIEW", criticalityReviewChoice: "INSURANCE_MINIMUM", rawStatus: "READY_FOR_REVIEW" }, false],
    ["closed", { sizingAction: null, criticalityReviewChoice: "NORMAL", rawStatus: "DOWNGRADE_RECOMMENDED" }, false],
    ["no action at all", { sizingAction: null, criticalityReviewChoice: null, rawStatus: "NOT_EVALUABLE" }, false],
    ["a list row from an older backend", {}, false],
  ]
  it.each(cases)("%s", (_name, row, expected) => {
    expect(isCriticalityReviewPending(row)).toBe(expected)
    expect(submitBlockedByReview(row) !== null).toBe(expected)
  })

  it("says what to do", () => {
    expect(submitBlockedByReview({ sizingAction: "CRITICALITY_REVIEW", criticalityReviewChoice: null, rawStatus: "NOT_EVALUABLE" })).toMatch(
      /choose Normal, or the insurance minimum/,
    )
  })
})

describe("criticalityChoiceOptions", () => {
  it("offers exactly two answers, Normal first, and states the insurance minimum on offer", () => {
    const [normal, insurance] = criticalityChoiceOptions(0, 1)
    expect(normal).toEqual({
      choice: "NORMAL",
      label: "Normal",
      description: "Not a production stopper: change criticality to Normal, stays on OAR.",
    })
    expect(insurance.choice).toBe("INSURANCE_MINIMUM")
    expect(insurance.description).toContain("Reorder point 0, max stock 1.")
    expect(criticalityChoiceOptions(0, 1)).toHaveLength(2)
  })

  it("says nothing about figures it was not given", () => {
    expect(criticalityChoiceOptions(null, null)[1].description).not.toMatch(/Reorder point/)
    expect(criticalityChoiceOptions(2, null)[1].description).not.toMatch(/Reorder point/)
  })
})

describe("canConfirmCriticalityReview", () => {
  const cases: [string, Parameters<typeof canConfirmCriticalityReview>[0], boolean][] = [
    ["nothing chosen, no comment", { choice: null, comment: "", submitting: false }, false],
    ["a choice but no comment", { choice: "NORMAL", comment: "", submitting: false }, false],
    ["a choice and a blank comment", { choice: "INSURANCE_MINIMUM", comment: "  \n ", submitting: false }, false],
    ["a comment but no choice", { choice: null, comment: "why", submitting: false }, false],
    ["both", { choice: "NORMAL", comment: "not critical", submitting: false }, true],
    ["both, while saving", { choice: "NORMAL", comment: "not critical", submitting: true }, false],
  ]
  it.each(cases)("%s", (_name, form, expected) => {
    expect(canConfirmCriticalityReview(form)).toBe(expected)
  })
})

describe("downgradeSummary", () => {
  const decision = { choice: "NORMAL" as const, decidedBy: "alice", decidedAt: "2026-12-22T10:00:00Z", comment: "spare, not stopper" }

  it("reads a Closed row: who, when and why", () => {
    expect(downgradeSummary({ rawStatus: "DOWNGRADE_RECOMMENDED", sizing: sizing({ criticalityReview: decision }) })).toEqual({
      title: "Criticality downgrade recommended",
      by: "alice",
      at: "2026-12-22T10:00:00Z",
      comment: "spare, not stopper",
    })
  })

  it("still says what it is when the decision block is absent", () => {
    expect(downgradeSummary({ rawStatus: "DOWNGRADE_RECOMMENDED" })).toEqual({
      title: "Criticality downgrade recommended",
      by: "",
      at: "",
      comment: null,
    })
  })

  it("is null for any other status", () => {
    expect(downgradeSummary({ rawStatus: "REJECTED", sizing: sizing({ criticalityReview: decision }) })).toBeNull()
    expect(downgradeSummary({})).toBeNull()
  })
})

describe("who may answer a criticality review", () => {
  it("takes the roles the backend sends", () => {
    expect(mapSizingInfo(apiSizing({ review_roles: ["Plant Head"] }))?.reviewRoles).toEqual(["Plant Head"])
  })

  it("falls back to the default roles when an older payload has none (the backend is what enforces it)", () => {
    expect(mapSizingInfo(apiSizing())?.reviewRoles).toEqual([...DEFAULT_REVIEW_ROLES])
    expect(mapSizingInfo(apiSizing({ review_roles: [] }))?.reviewRoles).toEqual(["Inventory Controller", "Engineering Head"])
  })

  it("hands the allowed roles to the review panel, with the defaults when there is no sizing block", () => {
    const rec = { rawStatus: "NOT_EVALUABLE", sizingAction: "CRITICALITY_REVIEW", criticalityReviewChoice: null }
    expect(reviewPanelProps({ ...rec, sizing: sizing({ reviewRoles: ["Plant Head"] }) }).roles).toEqual(["Plant Head"])
    expect(reviewPanelProps({ ...rec, sizing: undefined }).roles).toEqual([...DEFAULT_REVIEW_ROLES])
  })
})

describe("what the review panel shows", () => {
  it("shows the similar-materials list only where the backend says donors belong", () => {
    expect(showSimilarMaterials({ sizing: sizing({ showDonors: true }) })).toBe(true)
    expect(showSimilarMaterials({ sizing: sizing({ showDonors: false }) })).toBe(false)
    // no sizing block (an older backend): the list stays as it always was
    expect(showSimilarMaterials({})).toBe(true)
  })

  it("marks insurance-minimum values as not sized, from the list field or the detail's block", () => {
    expect(isInsuranceMinimum({ valuesSource: "INSURANCE_MINIMUM" })).toBe(true)
    expect(isInsuranceMinimum({ sizing: sizing({ valuesSource: "INSURANCE_MINIMUM" }) })).toBe(true)
    expect(isInsuranceMinimum({ valuesSource: "SIZED" })).toBe(false)
    expect(isInsuranceMinimum({})).toBe(false)
  })

  it("puts the fallback chain in words, in order", () => {
    expect(fallbackChainText([])).toBeNull()
    expect(fallbackChainText(["LIGHTGBM_NOT_AVAILABLE", "FEW_EXPECTED_EVENTS_IN_LEAD_TIME"])).toBe(
      "lightgbm not available, then few expected events in lead time",
    )
  })

  it("hands the decision panel only what it needs", () => {
    expect(
      reviewPanelProps({
        sizingAction: "CRITICALITY_REVIEW",
        criticalityReviewChoice: null,
        rawStatus: "NOT_EVALUABLE",
        sizing: sizing({ insuranceMinRop: 0, insuranceMinMax: 1 }),
      }),
    ).toEqual({ pending: true, insuranceMinRop: 0, insuranceMinMax: 1, roles: ["Inventory Controller", "Engineering Head"] })
    expect(reviewPanelProps({ rawStatus: "READY_FOR_REVIEW" })).toEqual({
      pending: false,
      insuranceMinRop: null,
      insuranceMinMax: null,
      roles: [...DEFAULT_REVIEW_ROLES],
    })
  })
})

describe("sizingMethodAdminLine", () => {
  it.each([
    [{ method: "oar_statistic", model_type: "auto", shadow: true }, "Sizing method: oar_statistic (shadow on)"],
    [{ method: "similarity", model_type: "auto", shadow: false }, "Sizing method: similarity (shadow off)"],
    [{ method: "oar_model", model_type: "sba", shadow: true }, "Sizing method: oar_model / sba (shadow on)"],
  ] as const)("%j", (info, line) => {
    expect(sizingMethodAdminLine(info)).toBe(line)
  })
})
