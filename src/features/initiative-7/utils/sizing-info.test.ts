import { describe, expect, it } from "vitest"

import type { ApiSizingInfo } from "@/features/initiative-7/types/api"
import type { SizingInfo } from "@/features/initiative-7/types/inventory"
import {
  fallbackChainText,
  mapSizingInfo,
  showSimilarMaterials,
  sizingCalculation,
  sizingMethodAdminLine,
  sizingMethodLabel,
  sizingMethodWithModel,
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
    reason: "Based on this material's own usage.",
    key_values: [{ label: "Variability cover", value: "5.03" }],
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
      reason: "Based on this material's own usage.",
      keyValues: [{ label: "Variability cover", value: "5.03" }],
      showDonors: true,
    })
  })

  it("survives a payload with its lists missing", () => {
    const partial = { method_requested: "similarity", method_used: "similarity" } as unknown as ApiSizingInfo
    const mapped = mapSizingInfo(partial)!
    expect(mapped).toMatchObject({ fallbackChain: [], reviewFlags: [], keyValues: [], showDonors: false })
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

describe("sizingCalculation (the \"i\" button)", () => {
  const sizing = (over: Partial<SizingInfo> = {}): SizingInfo => ({
    methodRequested: "oar_statistic", methodUsed: "oar_statistic", modelType: null, modelVersion: null, fallbackChain: [],
    historyTier: "RICH", demandPattern: "INTERMITTENT", leadTimeSource: "PLIFZ", reviewFlags: [], reason: "x", keyValues: [], showDonors: false,
    ...over,
  })

  it("has nothing to say for a row sized from similar materials or with no sizing block", () => {
    expect(sizingCalculation(undefined)).toBeNull()
    expect(sizingCalculation(sizing({ methodUsed: "similarity", showDonors: true }))).toBeNull()
  })

  it("names the method and the rule that was used, from the backend's Calculation value", () => {
    const exact = sizingCalculation(sizing({ keyValues: [{ label: "Calculation", value: "COMPOUND_POISSON_EXACT_TAIL" }] }))!
    expect(exact.method).toBe("Own usage (statistic)")
    expect(exact.formula).toContain("Fewer than one demand is expected")
    expect(sizingCalculation(sizing({ keyValues: [{ label: "Calculation", value: "NORMAL_APPROXIMATION" }] }))!.formula).toContain("z ×")
    expect(sizingCalculation(sizing({ keyValues: [{ label: "Calculation", value: "COMPOUND_POISSON" }] }))!.formula).toContain("irregular demand")
    const model = sizingCalculation(sizing({ methodUsed: "oar_model", modelType: "ses", keyValues: [{ label: "Calculation", value: "MODEL_FORECAST" }] }))!
    expect(model.method).toBe("Own usage (model) · SES")
    expect(model.formula).toContain("forecast monthly demand")
    expect(sizingCalculation(sizing({ methodUsed: "oar_model", modelType: "lightgbm", keyValues: [{ label: "Calculation", value: "LIGHTGBM_QUANTILE" }] }))!.formula).toContain("trained across many materials")
  })

  it("falls back to a general rule for a calculation it does not know, and always states the max rule and that safety stock is 0", () => {
    const unknown = sizingCalculation(sizing({ keyValues: [{ label: "Calculation", value: "SOMETHING_NEW" }] }))!
    const none = sizingCalculation(sizing())!
    for (const c of [unknown, none]) {
      expect(c.formula).toContain("Reorder point = the demand expected over the lead time")
      expect(c.maxRule).toContain("Maximum stock = the reorder point + the larger of")
      expect(c.safetyNote).toBe("Safety stock is 0: the cover for variability is already inside the reorder point.")
    }
  })
})

describe("what the review panel shows", () => {
  it("shows the similar-materials list only where the backend says donors belong", () => {
    expect(showSimilarMaterials({ sizing: sizing({ showDonors: true }) })).toBe(true)
    expect(showSimilarMaterials({ sizing: sizing({ showDonors: false }) })).toBe(false)
    // no sizing block (an older backend): the list stays as it always was
    expect(showSimilarMaterials({})).toBe(true)
  })

  it("puts the fallback chain in words, in order", () => {
    expect(fallbackChainText([])).toBeNull()
    expect(fallbackChainText(["LIGHTGBM_NOT_AVAILABLE", "FEW_EXPECTED_EVENTS_IN_LEAD_TIME"])).toBe(
      "lightgbm not available, then few expected events in lead time",
    )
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
