import { describe, expect, it } from "vitest"

import type { ApiSizingInfo } from "@/features/initiative-7/types/api"
import type { SizingInfo } from "@/features/initiative-7/types/inventory"
import {
  fallbackChainText,
  mapSizingInfo,
  showSimilarMaterials,
  sizingFlagInfo,
  sizingFlagsOf,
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
    shadow: [{ method: "oar_model", status: "SIZED", rop: "15", max_stock: 43, note: null }],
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
      shadow: [{ method: "oar_model", status: "SIZED", rop: 15, maxStock: 43, note: null }],
      showDonors: true,
    })
  })

  it("keeps a real 0 and turns a missing figure into null, never 0", () => {
    const mapped = mapSizingInfo(apiSizing({ shadow: [{ method: "similarity", status: null, rop: null, max_stock: "0", note: null }] }))!
    expect(mapped.shadow[0]).toMatchObject({ rop: null, maxStock: 0 })
  })

  it("survives a payload with its lists missing", () => {
    const partial = { method_requested: "similarity", method_used: "similarity" } as unknown as ApiSizingInfo
    const mapped = mapSizingInfo(partial)!
    expect(mapped).toMatchObject({ fallbackChain: [], reviewFlags: [], keyValues: [], shadow: [], showDonors: false })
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
  })

  it("shows an unknown flag in words rather than dropping it", () => {
    expect(sizingFlagInfo("SOMETHING_NEW")).toEqual({ label: "Something new", description: "SOMETHING_NEW", tone: "default" })
  })

  it("lists each flag once, in the order sent", () => {
    expect(sizingFlagsOf(["B", "A", "B"])).toEqual(["B", "A"])
    expect(sizingFlagsOf(undefined)).toEqual([])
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
