import { describe, expect, it } from "vitest"

import type { ApiSizingInfo } from "@/features/initiative-7/types/api"
import type { SizingInfo } from "@/features/initiative-7/types/inventory"
import {
  fallbackChainText,
  mapSizingInfo,
  showSimilarMaterials,
  sizingMethodAdminLine,
  sizingMethodLabel,
  sizingMethodWithModel,
  showsSimilarityConfidence,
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
      calculation: null,
      historyMonths: null,
      showDonors: true,
    })
  })

  it("maps the backend's step-by-step calculation and the history window", () => {
    const mapped = mapSizingInfo(
      apiSizing({
        history_months: 24,
        calculation: {
          steps: [
            { title: "Lead time in months", formula: "Lm = days / 30.44", numbers: "= 40 / 30.44 = 1.31", result: "1.31", note: null, table: null },
            {
              title: "Chance of 0, 1, 2 demands",
              formula: null,
              numbers: null,
              result: "16 covers 86.6%",
              note: "Fewer than 1 demand is expected.",
              table: { headers: ["Demands", "Chance"], rows: [["0", "0.64"], ["1", "0.28"]] },
            },
          ],
          technical: [{ label: "path", value: "COMPOUND_POISSON_EXACT_TAIL" }],
        },
      }),
    )!
    expect(mapped.historyMonths).toBe(24)
    expect(mapped.calculation!.steps).toHaveLength(2)
    expect(mapped.calculation!.steps[0]).toEqual({
      title: "Lead time in months", formula: "Lm = days / 30.44", numbers: "= 40 / 30.44 = 1.31", result: "1.31", note: null, table: null,
    })
    expect(mapped.calculation!.steps[1].table).toEqual({ headers: ["Demands", "Chance"], rows: [["0", "0.64"], ["1", "0.28"]] })
    expect(mapped.calculation!.technical).toEqual([{ label: "path", value: "COMPOUND_POISSON_EXACT_TAIL" }])
  })

  it("has no calculation when the backend sent none, an empty one or one with no steps (an older backend: no \"i\" button)", () => {
    expect(mapSizingInfo(apiSizing())!.calculation).toBeNull()
    expect(mapSizingInfo(apiSizing({ calculation: null }))!.calculation).toBeNull()
    expect(mapSizingInfo(apiSizing({ calculation: { steps: [], technical: [] } }))!.calculation).toBeNull()
  })

  it("fills the optional parts of a step with null and drops an empty table", () => {
    const mapped = mapSizingInfo(
      apiSizing({
        calculation: {
          steps: [{ title: "Only a title", table: { headers: ["A"], rows: [] } } as never],
          technical: undefined as never,
        },
      }),
    )!
    expect(mapped.calculation!.steps[0]).toEqual({ title: "Only a title", formula: null, numbers: null, result: null, note: null, table: null })
    expect(mapped.calculation!.technical).toEqual([])
  })

  it("survives a payload with its lists missing", () => {
    const partial = { method_requested: "similarity", method_used: "similarity" } as unknown as ApiSizingInfo
    const mapped = mapSizingInfo(partial)!
    expect(mapped).toMatchObject({ fallbackChain: [], reviewFlags: [], keyValues: [], calculation: null, historyMonths: null, showDonors: false })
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

describe("showsSimilarityConfidence", () => {
  const row = (sizingMethodUsed?: string | null) => ({ sizingMethodUsed })

  it("hides Confidence when every row was sized from the part's own usage", () => {
    expect(showsSimilarityConfidence([row("oar_statistic"), row("oar_model")])).toBe(false)
  })

  it("keeps it when any row is similarity or has no method recorded", () => {
    expect(showsSimilarityConfidence([row("oar_statistic"), row("similarity")])).toBe(true)
    expect(showsSimilarityConfidence([row(null), row(undefined)])).toBe(true)
  })

  it("keeps it for an empty list", () => {
    expect(showsSimilarityConfidence([])).toBe(true)
  })
})
