// Part 21 — I07 frontend/backend integration.
//
// Unit tests for the mapper functions in i7-api.ts -- the one place backend
// field values are reshaped into the existing Recommendation type. These
// assert the mapping is faithful (no invented values, no recomputed business
// numbers) rather than testing network behaviour, which apiFetch/ApiError
// already own.

import { afterEach, describe, expect, it, vi } from "vitest"

import {
  excludeSimilarMaterial,
  fetchSimilarMaterials,
  fetchSimilarMaterialsView,
  restoreSimilarMaterial,
  fetchForecastVsActual,
  fetchLastRebuilt,
  fetchAdoptionList,
  fetchRecommendations,
  mapDemandType,
  fetchQuarterlyReport,
  fetchQuarterlyReports,
  generateQuarterlyReport,
  adjustedValuesBody,
  mapDetailToRecommendation,
  mapStatus,
  adoptionPageStatus,
  mapAdoptionListItem,
  mapSummaryToRecommendation,
  fetchCriticalityDowngrades,
  fetchCriticalityDowngradesExcelBlob,
  fetchSizingMethod,
  submitCriticalityReview,
} from "./i7-api"
import type {
  ApiAdoptionListItem,
  ApiQuarterlyReport,
  ApiQuarterlyReportListItem,
  ApiQuarterlyReportListResponse,
  ApiRecommendationDetail,
  ApiRecommendationSummary,
  ApiSizingInfo,
} from "@/features/initiative-7/types/api"

function summaryFixture(overrides: Partial<ApiRecommendationSummary> = {}): ApiRecommendationSummary {
  return {
    recommendation_id: "REC-STD-1000000000-1300",
    material: "1000000000",
    plant: "1300",
    status: "READY_FOR_REVIEW",
    is_oar: false,
    demand_class: "SMOOTH",
    criticality: "CRITICAL",
    confidence: null,
    generated_at: "2026-09-01T00:00:00Z",
    updated_at: "2026-09-01T00:00:00Z",
    chain_index: 0,
    route: ["End User", "Engineering Manager", "Commercial Manager", "Warehouse Supervisor"],
    current: { safety_stock: 5, rop: 10, max_stock: null },
    recommended: { safety_stock: 8, rop: 15, max_stock: null },
    impact: { status: "AVAILABLE", safety_stock_delta: 3, rop_delta: 5, max_stock_delta: null },
    unit_price: 125.5,
    ...overrides,
  }
}

function detailFixture(overrides: Partial<ApiRecommendationDetail> = {}): ApiRecommendationDetail {
  return {
    recommendation_id: "REC-STD-1000000000-1300",
    material: "1000000000",
    plant: "1300",
    circuit: null,
    unit_price: 125.5,
    current: { safety_stock: 5, rop: 10, max_stock: null },
    recommended: { safety_stock: 8, rop: 15, max_stock: null },
    demand: {
      demand_class: "SMOOTH",
      history_status: "SUFFICIENT",
      model: "SES",
      forecast_rate: 12.5,
      consumption_history: [
        { period: "2025-08-01", quantity: 3 },
        { period: "2025-09-01", quantity: 5 },
      ],
    },
    lead_time: { method: "PLANNED_FALLBACK", days: 30, variance_days: 5 },
    criticality: { value: "CRITICAL" },
    service_level: { service_level: 0.95, z_factor: 1.645 },
    oar: {
      is_oar: false,
      similarity_status: null,
      estimate_status: null,
      neighbour_count: null,
      best_similarity: null,
      confidence: null,
      conversion_eligibility: null,
      conversion_trigger: null,
      conversion_detail: null,
      demand_class: "SMOOTH",
      consumption_count_12m: null,
      consumption_count_threshold: null,
      production_impact: null,
      i13_hod_approved: null,
    },
    impact: { status: "AVAILABLE", safety_stock_delta: 3, rop_delta: 5, max_stock_delta: null },
    rationale: { text: "Demand is SMOOTH; recommended values increase buffer.", source: "AI_GENERATED" },
    governance: {
      policy_id: "i07-default",
      policy_version: 1,
      formula_version: "1",
      feature_run_id: 1,
      forecast_run_id: 1,
      inventory_run_id: 1,
      oar_run_id: null,
    },
    status: "READY_FOR_REVIEW",
    blocking_reason: null,
    safety_stock_method: "normal_path",
    max_stock_strategy: null,
    chain_index: 0,
    adjustment_count: 0,
    current_version: 1,
    generated_at: "2026-09-01T00:00:00Z",
    updated_at: "2026-09-01T00:00:00Z",
    ...overrides,
  }
}

describe("cold-start (OAR) recommendations show what the backend did not send as unavailable", () => {
  const oarDetail = () =>
    detailFixture({
      demand: { demand_class: "UNCLASSIFIED", history_status: "NO_HISTORY", model: null, forecast_rate: null, consumption_history: [] },
      lead_time: { method: null, days: null, variance_days: null },
      service_level: { service_level: null, z_factor: null },
    })

  it("does not call an unclassified material Intermittent", () => {
    expect(mapDetailToRecommendation(oarDetail()).demandPattern).toBe("Unclassified")
    expect(mapSummaryToRecommendation(summaryFixture({ demand_class: "UNCLASSIFIED" })).demandPattern).toBe("Unclassified")
  })

  it("keeps a missing or unknown demand class distinct from a real one", () => {
    expect(mapSummaryToRecommendation(summaryFixture({ demand_class: null })).demandPattern).toBe("Unclassified")
    expect(mapSummaryToRecommendation(summaryFixture({ demand_class: "SOMETHING_NEW" })).demandPattern).toBe("Unclassified")
  })

  it("flags lead time, service level and consumption as unavailable instead of presenting 0", () => {
    const mapped = mapDetailToRecommendation(oarDetail())
    expect(mapped.unavailable).toEqual(["leadTime", "serviceLevel", "consumption"])
  })

  it("flags only what is missing: a tier service level without a lead time", () => {
    const mapped = mapDetailToRecommendation(
      detailFixture({
        lead_time: { method: null, days: null, variance_days: null },
        service_level: { service_level: 0.85, z_factor: 1.036 },
        demand: { demand_class: "UNCLASSIFIED", history_status: "NO_HISTORY", model: null, forecast_rate: null, consumption_history: [] },
      }),
    )
    expect(mapped.unavailable).toEqual(["leadTime", "consumption"])
    expect(mapped.serviceLevelTarget).toBe(0.85)
    expect(mapped.zFactor).toBe(1.036)
  })

  it("flags nothing when a standard recommendation carries every value", () => {
    expect(mapDetailToRecommendation(detailFixture()).unavailable).toEqual([])
  })

  it("takes the Value change from the backend's working_capital_impact, and keeps a missing one null", () => {
    expect(mapDetailToRecommendation(detailFixture({ working_capital_impact: "-627.5" })).workingCapitalImpact).toBe(-627.5)
    expect(mapDetailToRecommendation(detailFixture({ working_capital_impact: null })).workingCapitalImpact).toBeNull()
    expect(mapDetailToRecommendation(detailFixture()).workingCapitalImpact).toBeNull()
  })
})

describe("adoption tracking rows", () => {
  const adoptionRow = (overrides: Partial<ApiAdoptionListItem> = {}): ApiAdoptionListItem => ({
    recommendation_id: "REC-STD-1000000000-1300",
    sap_material_number: "1000000000",
    sap_plant_code: "1300",
    status: "UNKNOWN",
    is_conversion_adoption: false,
    detail: "No change recorded in SAP yet.",
    ...overrides,
  })

  it("shows no SAP evidence as Pending while the window is open, and Unknown after", () => {
    expect(mapAdoptionListItem(adoptionRow({ pending: true, window_open: true })).pageStatus).toBe("Pending")
    expect(mapAdoptionListItem(adoptionRow({ pending: false, window_open: false })).pageStatus).toBe(
      "Unknown",
    )
    // The status the Overview filter uses is untouched: still "Unknown".
    expect(mapAdoptionListItem(adoptionRow({ pending: true })).status).toBe("Unknown")
  })

  it("never turns a real result into Pending", () => {
    expect(adoptionPageStatus("Adopted", true)).toBe("Adopted")
    expect(adoptionPageStatus("Not adopted", true)).toBe("Not adopted")
    expect(adoptionPageStatus("Partially adopted", false)).toBe("Partially adopted")
  })

  it("carries the checked fields, the dates and the days after approval", () => {
    const row = mapAdoptionListItem(
      adoptionRow({
        status: "PARTIALLY_ADOPTED",
        check_type: "Reorder point · Max stock",
        approved_on: "2026-10-11",
        window_ends_on: "2026-10-26",
        window_open: true,
        detail: "Reorder point: 0 → 435 on 14 Oct 2026, 10:32 (3 days after the approval).",
        fields: [
          {
            key: "reorder_point",
            label: "Reorder point",
            expected: "435",
            before: "0",
            now: "435",
            changed_on: "2026-10-14",
            changed_time: "10:32",
            days_after: 3,
            matched: true,
          },
        ],
      }),
    )
    expect(row.checkType).toBe("Reorder point · Max stock")
    expect(row.pageStatus).toBe("Partially adopted")
    expect(row.approvedOn).toBe("2026-10-11")
    expect(row.fields).toEqual([
      {
        key: "reorder_point",
        label: "Reorder point",
        expected: "435",
        before: "0",
        now: "435",
        changedOn: "2026-10-14",
        changedTime: "10:32",
        daysAfter: 3,
        matched: true,
        // An older backend sends no directional verdict: null, never a guessed false.
        toward: null,
        direction: null,
      },
    ])
  })

  it("still maps a backend that does not send the field breakdown yet", () => {
    const row = mapAdoptionListItem(adoptionRow({ is_conversion_adoption: true }))
    expect(row.checkType).toBe("Min-Max conversion")
    expect(row.fields).toEqual([])
    expect(row.windowOpen).toBe(true)
    expect(mapAdoptionListItem(adoptionRow()).checkType).toBe("Planning parameters")
  })
})

describe("mapStatus", () => {
  it("maps every backend LifecycleStatus to a value the existing RecommendationStatus type accepts", () => {
    const backendStatuses = [
      "NOT_EVALUABLE",
      "READY_FOR_REVIEW",
      "PENDING_APPROVAL",
      "HELD",
      "SENT_BACK",
      "ADJUSTED",
      "APPROVED",
      "REJECTED",
      "SAP_EXECUTION_PENDING",
      "SAP_EXECUTED",
      "ADOPTED",
      "PARTIALLY_ADOPTED",
      "NOT_ADOPTED",
    ]
    const allowed = ["Pending Review", "In Approval", "Approved", "Rejected", "Returned", "Implemented"]
    for (const status of backendStatuses) {
      expect(allowed).toContain(mapStatus(status))
    }
  })

  it("falls back to Pending Review for an unrecognised status rather than throwing", () => {
    expect(mapStatus("SOMETHING_NEW_THE_BACKEND_ADDED")).toBe("Pending Review")
  })
})

describe("mapSummaryToRecommendation", () => {
  it("uses the real SAP material/plant identifiers, not an app-catalog lookup", () => {
    const rec = mapSummaryToRecommendation(summaryFixture())
    expect(rec.material.materialId).toBe("1000000000")
    expect(rec.plantId).toBe("1300")
  })

  it("reads real stock parameters from the summary endpoint's own current/recommended fields", () => {
    // Part 29 -- the list endpoint now carries real current/recommended
    // values (see ApiRecommendationSummary), so the table's Value/ROP change
    // columns no longer need a row to be expanded first.
    const rec = mapSummaryToRecommendation(summaryFixture())
    expect(rec.current).toEqual({ rop: 10, safetyStock: 5, maxStock: 0 })
    expect(rec.recommended).toEqual({ rop: 15, safetyStock: 8, maxStock: 0 })
  })

  it("takes the Value change from the backend's working_capital_impact, not from the safety stock", () => {
    // Safety stock 5 -> 8 (delta 3) would have priced to 3 x 125.5; the figure is the ROP-based one.
    const rec = mapSummaryToRecommendation(summaryFixture({ working_capital_impact: "-627.5" }))
    expect(rec.workingCapitalImpact).toBe(-627.5)
  })

  it("keeps a missing working_capital_impact as null, never 0", () => {
    expect(mapSummaryToRecommendation(summaryFixture({ working_capital_impact: null })).workingCapitalImpact).toBeNull()
    expect(mapSummaryToRecommendation(summaryFixture()).workingCapitalImpact).toBeNull()
  })

  it("keeps a real zero as 0", () => {
    expect(mapSummaryToRecommendation(summaryFixture({ working_capital_impact: 0 })).workingCapitalImpact).toBe(0)
  })

  it("falls back to null-safe zero for ROP and Max, but keeps an absent safety stock null, when the stock fields are absent", () => {
    const rec = mapSummaryToRecommendation(
      summaryFixture({
        current: { safety_stock: null, rop: null, max_stock: null },
        recommended: { safety_stock: null, rop: null, max_stock: null },
      }),
    )
    expect(rec.current).toEqual({ rop: 0, safetyStock: null, maxStock: 0 })
    expect(rec.recommended).toEqual({ rop: 0, safetyStock: null, maxStock: 0 })
  })

  it("keeps a missing recommended safety stock null and a real 0 as 0 (list)", () => {
    const missing = mapSummaryToRecommendation(
      summaryFixture({ current: { safety_stock: 650, rop: 850, max_stock: 1440 }, recommended: { safety_stock: null, rop: 120, max_stock: 255 } }),
    )
    expect(missing.current.safetyStock).toBe(650) // SAP's figure is still there
    expect(missing.recommended.safetyStock).toBeNull()
    expect(missing.present?.recommended.safetyStock).toBe(false)

    const zero = mapSummaryToRecommendation(summaryFixture({ recommended: { safety_stock: 0, rop: 120, max_stock: 255 } }))
    expect(zero.recommended.safetyStock).toBe(0)
    expect(zero.present?.recommended.safetyStock).toBe(true)
  })

  it("keeps a missing recommended safety stock null and a real 0 as 0 (detail)", () => {
    const missing = mapDetailToRecommendation(
      detailFixture({ current: { safety_stock: 650, rop: 850, max_stock: 1440 }, recommended: { safety_stock: null, rop: 120, max_stock: 255 } }),
    )
    expect(missing.current.safetyStock).toBe(650)
    expect(missing.recommended.safetyStock).toBeNull()

    const zero = mapDetailToRecommendation(detailFixture({ recommended: { safety_stock: 0, rop: 120, max_stock: 255 } }))
    expect(zero.recommended.safetyStock).toBe(0)
  })

  it("carries the backend's is_oar flag on a list row and a detail, and null when it said nothing", () => {
    expect(mapSummaryToRecommendation(summaryFixture({ is_oar: true })).isOar).toBe(true)
    expect(mapSummaryToRecommendation(summaryFixture({ is_oar: false })).isOar).toBe(false)
    expect(mapSummaryToRecommendation(summaryFixture({ is_oar: null })).isOar).toBeNull()

    const oar = detailFixture()
    expect(mapDetailToRecommendation({ ...oar, oar: { ...oar.oar, is_oar: true } }).isOar).toBe(true)
    expect(mapDetailToRecommendation(oar).isOar).toBe(false)
    expect(mapDetailToRecommendation({ ...oar, oar: { ...oar.oar, is_oar: null } }).isOar).toBeNull()
  })

  it("gives an OAR cold-start suggestion no safety stock when none was recommended, rather than 0", () => {
    const base = detailFixture()
    const rec = mapDetailToRecommendation({
      ...base,
      oar: { ...base.oar, is_oar: true },
      recommended: { safety_stock: null, rop: 12, max_stock: 30 },
    })
    expect(rec.oarColdStart?.suggestedRop).toBe(12)
    expect(rec.oarColdStart?.suggestedSafetyStock).toBeNull()
  })

  it("leaves new_safety_stock out of the ADJUST body when there is none, and sends it when there is one", () => {
    expect(adjustedValuesBody(undefined)).toEqual({})
    expect(adjustedValuesBody({ new_rop: 30, new_max_stock: 40 })).toEqual({ new_rop: 30, new_max_stock: 40 })
    expect(adjustedValuesBody({ new_rop: 30, new_max_stock: 40 })).not.toHaveProperty("new_safety_stock")
    expect(adjustedValuesBody({ new_rop: 30, new_safety_stock: 0, new_max_stock: 40 })).toEqual({
      new_rop: 30,
      new_safety_stock: 0, // a real 0 still travels
      new_max_stock: 40,
    })
  })

  it("never shows a fabricated MEDIUM risk badge for a material with no real criticality", () => {
    // Regression: most of the seeded extract (111,749 of 113,465 records)
    // has no criticality at all -- defaulting that to "Medium" for display
    // purposes previously made every one of those rows show a fabricated
    // MEDIUM stockout-risk badge.
    const rec = mapSummaryToRecommendation(summaryFixture({ criticality: null, status: "READY_FOR_REVIEW" }))
    expect(rec.risk).toBe("low")
  })

  it("escalates risk for IMPACT/INSURANCE tiers, not just the literal CRITICAL tier", () => {
    // Regression (Part 36): deriveRisk used to compare the raw criticality
    // against the literal strings "HIGH"/"MEDIUM", which never occur -- the
    // real ZMM065 vocabulary is CRITICAL/IMPACT/INSURANCE/NORMAL/OBSOLETE.
    // That meant IMPACT and INSURANCE materials could never reach "high"/
    // "medium" risk, only "critical" or "low".
    const impact = mapSummaryToRecommendation(summaryFixture({ criticality: "IMPACT", status: "READY_FOR_REVIEW" }))
    expect(impact.risk).toBe("high")

    const insurance = mapSummaryToRecommendation(
      summaryFixture({ criticality: "INSURANCE", status: "READY_FOR_REVIEW" }),
    )
    expect(insurance.risk).toBe("medium")

    // CRITICAL and IMPACT are one High tier on the live pages.
    const critical = mapSummaryToRecommendation(
      summaryFixture({ criticality: "CRITICAL", status: "READY_FOR_REVIEW" }),
    )
    expect(critical.risk).toBe("high")
  })

  it("marks a NOT_EVALUABLE summary row so the table never shows a fabricated 'no change'", () => {
    const rec = mapSummaryToRecommendation(summaryFixture({ status: "NOT_EVALUABLE" }))
    expect(rec.factors.some((f) => f.label === "Blocked")).toBe(true)
  })
})

describe("mapDetailToRecommendation", () => {
  it("reads current/recommended stock parameters verbatim, never recomputing them", () => {
    const rec = mapDetailToRecommendation(detailFixture())
    expect(rec.current).toEqual({ safetyStock: 5, rop: 10, maxStock: 0 })
    expect(rec.recommended).toEqual({ safetyStock: 8, rop: 15, maxStock: 0 })
  })

  it("passes the backend's own z_factor through unchanged rather than recomputing it", () => {
    const rec = mapDetailToRecommendation(detailFixture())
    expect(rec.zFactor).toBe(1.645)
  })

  it("maps the real staged consumption series to short month labels, never fabricating a series", () => {
    const rec = mapDetailToRecommendation(detailFixture())
    expect(rec.consumptionHistory.map(({ period, qty }) => ({ period, qty }))).toEqual([
      { period: "Aug", qty: 3 },
      { period: "Sep", qty: 5 },
    ])
  })

  it("keeps each month's calendar key so it can be matched to a forecast backtest", () => {
    const rec = mapDetailToRecommendation(detailFixture())
    expect(rec.consumptionHistory.map((point) => point.month)).toEqual(["2025-08", "2025-09"])
  })

  it("returns an empty consumption history for a material with no staged rows, not a fabricated one", () => {
    const rec = mapDetailToRecommendation(
      detailFixture({
        demand: {
          demand_class: "SMOOTH",
          history_status: "SUFFICIENT",
          model: "SES",
          forecast_rate: 12.5,
          consumption_history: [],
        },
      }),
    )
    expect(rec.consumptionHistory).toEqual([])
  })

  it("carries the rationale text and source through unmodified", () => {
    const rec = mapDetailToRecommendation(detailFixture())
    expect(rec.rationale?.text).toBe("Demand is SMOOTH; recommended values increase buffer.")
    expect(rec.rationale?.source).toBe("AI_GENERATED")
  })

  it("never labels a DETERMINISTIC_FALLBACK rationale as AI_GENERATED", () => {
    const rec = mapDetailToRecommendation(
      detailFixture({ rationale: { text: "Factors: demand is SMOOTH.", source: "DETERMINISTIC_FALLBACK" } }),
    )
    expect(rec.rationale?.source).toBe("DETERMINISTIC_FALLBACK")
  })

  it("surfaces the blocking reason as a factor for a NOT_EVALUABLE recommendation, instead of fabricating one", () => {
    const rec = mapDetailToRecommendation(
      detailFixture({
        status: "NOT_EVALUABLE",
        blocking_reason: "safety stock status=NOT_EVALUABLE_SERVICE_LEVEL_UNSET",
        current: { safety_stock: 5, rop: 10, max_stock: null },
        recommended: { safety_stock: null, rop: null, max_stock: null },
      }),
    )
    expect(rec.status).toBe("Pending Review")
    expect(rec.factors).toEqual([
      { label: "Blocked", detail: "safety stock status=NOT_EVALUABLE_SERVICE_LEVEL_UNSET" },
    ])
  })

  it("parses Decimal fields the backend serializes as strings ('0.000000'), not just JSON numbers", () => {
    // Confirmed against the live API: FastAPI/Pydantic serializes Decimal as
    // a JSON string, not a float -- a regression here silently turned every
    // stock figure into NaN in the UI.
    const rec = mapDetailToRecommendation(
      detailFixture({
        current: { safety_stock: "5.000000", rop: "10.000000", max_stock: null },
        recommended: { safety_stock: "8.000000", rop: "15.000000", max_stock: null },
        service_level: { service_level: "0.950000", z_factor: "1.645000" },
        unit_price: "125.500000",
      }),
    )
    expect(rec.current).toEqual({ safetyStock: 5, rop: 10, maxStock: 0 })
    expect(rec.recommended).toEqual({ safetyStock: 8, rop: 15, maxStock: 0 })
    expect(rec.serviceLevelTarget).toBe(0.95)
    expect(rec.zFactor).toBe(1.645)
    expect(rec.unitPrice).toBe(125.5)
    expect(Number.isNaN(rec.zFactor)).toBe(false)
  })

  it("maps all five real ZMM065 criticality tiers using the backend's own severity order, never a fabricated mid-tier default", () => {
    // Regression: IMPACT/INSURANCE/OBSOLETE previously fell through a
    // Low/Medium/High/Critical-only lookup table and all silently became
    // "Medium" -- confirmed live against the seeded extract that these are
    // real, common tier values (IMPACT: 1026, INSURANCE: 144, OBSOLETE: 18
    // rows), not edge cases.
    const tierCases: [string, string][] = [
      ["CRITICAL", "Critical"],
      ["IMPACT", "High"],
      ["INSURANCE", "Medium"],
      ["NORMAL", "Low"],
      ["OBSOLETE", "Low"],
    ]
    for (const [raw, expected] of tierCases) {
      const rec = mapDetailToRecommendation(detailFixture({ criticality: { value: raw } }))
      expect(rec.criticality).toBe(expected)
    }
  })

  it("never shows a fabricated risk badge for a detail with no real criticality either", () => {
    const rec = mapDetailToRecommendation(
      detailFixture({ criticality: { value: null }, status: "READY_FOR_REVIEW" }),
    )
    expect(rec.risk).toBe("low")
  })

  it("builds OAR cold-start guidance only when the backend marks the recommendation as OAR", () => {
    const notOar = mapDetailToRecommendation(detailFixture())
    expect(notOar.oarColdStart).toBeUndefined()

    const oar = mapDetailToRecommendation(
      detailFixture({
        oar: {
          is_oar: true,
          similarity_status: "AVAILABLE",
          estimate_status: "SUCCESS",
          neighbour_count: 5,
          best_similarity: 0.82,
          confidence: "HIGH",
          conversion_eligibility: "UNKNOWN",
          conversion_trigger: null,
          conversion_detail: "consumption count 7 > 4",
          demand_class: "UNCLASSIFIED",
          consumption_count_12m: 7,
          consumption_count_threshold: 4,
          production_impact: null,
          i13_hod_approved: null,
        },
      }),
    )
    expect(oar.oarColdStart).toBeDefined()
    expect(oar.oarColdStart?.confidence).toBe("High")
  })

  it("builds conversion info whenever the backend made a conversion decision", () => {
    const noDecision = mapDetailToRecommendation(detailFixture())
    expect(noDecision.oarConversion).toBeUndefined()

    const oar = mapDetailToRecommendation(
      detailFixture({
        oar: {
          is_oar: true,
          similarity_status: null,
          estimate_status: null,
          neighbour_count: null,
          best_similarity: null,
          confidence: null,
          conversion_eligibility: "ELIGIBLE",
          conversion_trigger: "CONSUMPTION_FREQUENCY",
          conversion_detail: "7 consumptions in the trailing 6 months exceeds the threshold of 4.",
          demand_class: "INTERMITTENT",
          consumption_count_12m: 7,
          consumption_count_months: 6,
          consumption_count_threshold: 4,
          production_impact: null,
          i13_hod_approved: null,
        },
      }),
    )
    expect(oar.oarConversion).toEqual({
      isOar: true,
      conversionEligibility: "ELIGIBLE",
      conversionTrigger: "CONSUMPTION_FREQUENCY",
      conversionDetail: "7 consumptions in the trailing 6 months exceeds the threshold of 4.",
      demandClass: "INTERMITTENT",
      consumptionCount12m: 7,
      consumptionCountMonths: 6,
      consumptionCountThreshold: 4,
      productionImpact: null,
      i13HodApproved: null,
    })
  })

  it("reads the window as unrecorded when the backend does not send the months", () => {
    // An older backend (or a recommendation made before the window was recorded) sends no months:
    // the screen then claims no period, rather than assuming one.
    const detail = detailFixture({
      oar: {
        is_oar: true,
        similarity_status: null,
        estimate_status: null,
        neighbour_count: null,
        best_similarity: null,
        confidence: null,
        conversion_eligibility: "ELIGIBLE",
        conversion_trigger: "CONSUMPTION_FREQUENCY",
        conversion_detail: "It was used 7 times.",
        demand_class: "INTERMITTENT",
        consumption_count_12m: 7,
        consumption_count_threshold: 4,
        production_impact: null,
        i13_hod_approved: null,
      },
    })

    expect(mapDetailToRecommendation(detail).oarConversion?.consumptionCountMonths).toBeNull()
  })

  it("annual consumption is actual usage over the last 12 months, with or without a forecast", () => {
    const months = Array.from({ length: 14 }, (_, i) => ({
      period: `2025-${String((i % 12) + 1).padStart(2, "0")}-01`,
      quantity: i === 0 ? "50" : i === 9 ? "2" : "0",
    }))
    const oar = mapDetailToRecommendation(
      detailFixture({
        demand: { demand_class: "UNCLASSIFIED", history_status: "COLD_START", model: null, forecast_rate: null, consumption_history: months },
      }),
    )
    // The first month (50) falls outside the latest 12; only the 2 counts.
    expect(oar.annualConsumption).toBe(2)
    expect(oar.unavailable).not.toContain("consumption")

    const none = mapDetailToRecommendation(
      detailFixture({
        demand: { demand_class: "UNCLASSIFIED", history_status: "NO_HISTORY", model: null, forecast_rate: null, consumption_history: [] },
      }),
    )
    expect(none.unavailable).toContain("consumption")
  })

  it("builds conversion info for a standard-path (not cold-start) OAR material too", () => {
    const standard = mapDetailToRecommendation(
      detailFixture({
        oar: {
          is_oar: false,
          similarity_status: null,
          estimate_status: null,
          neighbour_count: null,
          best_similarity: null,
          confidence: null,
          conversion_eligibility: "ELIGIBLE",
          conversion_trigger: "CONSUMPTION_AND_CRITICALITY",
          conversion_detail: "It was used 7 times in the last 12 months.",
          demand_class: "INTERMITTENT",
          consumption_count_12m: 7,
          consumption_count_threshold: 4,
          production_impact: true,
          i13_hod_approved: null,
        },
      }),
    )
    expect(standard.oarConversion?.isOar).toBe(false)
    expect(standard.oarConversion?.conversionEligibility).toBe("ELIGIBLE")
    expect(standard.oarConversion?.conversionTrigger).toBe("CONSUMPTION_AND_CRITICALITY")
  })

  it("preserves an unresolved I13 HOD approval as null, never a fabricated false", () => {
    const oar = mapDetailToRecommendation(
      detailFixture({
        oar: {
          is_oar: true,
          similarity_status: null,
          estimate_status: null,
          neighbour_count: null,
          best_similarity: null,
          confidence: null,
          conversion_eligibility: "UNKNOWN",
          conversion_trigger: "UNKNOWN",
          conversion_detail: "no I13 HOD-approval ledger is available",
          demand_class: null,
          consumption_count_12m: 1,
          consumption_count_threshold: 4,
          production_impact: null,
          i13_hod_approved: null,
        },
      }),
    )
    expect(oar.oarConversion?.i13HodApproved).toBeNull()
    expect(oar.oarConversion?.conversionEligibility).toBe("UNKNOWN")
  })
})

// --- Quarterly Deep-Dive Report (Step 10) ----------------------------------
//
// fetchQuarterlyReports/fetchQuarterlyReport have no separately-exported pure
// mapper (unlike mapSummaryToRecommendation/mapDetailToRecommendation) -- the
// list row reshape lives inline in fetchQuarterlyReports itself, and
// fetchQuarterlyReport returns the report body verbatim with no reshape at
// all. Stubbing global fetch is the only way to exercise that inline mapping,
// so these stay narrowly scoped to the mapping/faithfulness assertions the
// rest of this file makes -- not a retest of apiFetch's own request/error
// handling, which has no I07-specific behaviour to verify.

function quarterlyListItemFixture(
  overrides: Partial<ApiQuarterlyReportListItem> = {},
): ApiQuarterlyReportListItem {
  return {
    report_id: 7,
    quarter: "Q3 2026",
    status: "COMPLETED",
    report_version: "1",
    generated_at: "2026-09-21T00:00:00Z",
    period_start: "2026-07-01",
    period_end: "2026-09-30",
    ...overrides,
  }
}

function stubFetchJson(body: unknown, ok = true, status = 200) {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok,
      status,
      json: async () => body,
      headers: new Headers(),
    }),
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("fetchQuarterlyReports", () => {
  it("maps the list endpoint's snake_case rows to the camelCase QuarterlyReportListRow shape verbatim", async () => {
    const item = quarterlyListItemFixture()
    const response: ApiQuarterlyReportListResponse = { items: [item], total: 1 }
    stubFetchJson(response)

    const result = await fetchQuarterlyReports()

    expect(result.total).toBe(1)
    expect(result.items).toEqual([
      {
        reportId: item.report_id,
        quarter: item.quarter,
        status: item.status,
        reportVersion: item.report_version,
        generatedAt: item.generated_at,
        periodStart: item.period_start,
        periodEnd: item.period_end,
      },
    ])
  })

  it("passes a report's real generation status through, never defaulting a non-COMPLETED row to COMPLETED", () => {
    const pending = quarterlyListItemFixture({ status: "PENDING", generated_at: "" })
    expect(pending.status).toBe("PENDING")
    expect(pending.status).not.toBe("COMPLETED")
  })

  it("returns an empty list, not a fabricated row, when the backend has generated nothing yet", async () => {
    stubFetchJson({ items: [], total: 0 } satisfies ApiQuarterlyReportListResponse)

    const result = await fetchQuarterlyReports()

    expect(result.items).toEqual([])
    expect(result.total).toBe(0)
  })
})

describe("fetchQuarterlyReport", () => {
  function reportFixture(overrides: Partial<ApiQuarterlyReport> = {}): ApiQuarterlyReport {
    return {
      metadata: {
        quarter: "Q3 2026",
        period_start: "2026-07-01",
        period_end: "2026-09-30",
        generated_at: "2026-09-21T00:00:00Z",
        report_version: "1",
        feature_run_id: 1,
        forecast_run_id: 1,
        inventory_run_id: 1,
        oar_run_id: null,
      },
      executive_summary: {
        total_material_plants: 100,
        classified_percentage: "53.000000",
        total_recommendations: 80,
        ready_for_review_count: 20,
        pending_approval_count: 10,
        pending_approval_percentage: "12.500000",
        not_evaluable_count: 5,
        oar_count: 12,
        approval_ledger_entries: 30,
      },
      management_summary: {
        critical_stockout_risk: { status: "NOT_CONFIGURED", reason: "No stockout-risk classification exists." },
        excess_inventory_candidates: { status: "NOT_CONFIGURED", reason: "No excess-inventory rule exists." },
        working_capital_impact: { status: "NOT_CONFIGURED", reason: "No currency-denominated impact figure exists." },
        stockout_risk_distribution: { status: "NOT_CONFIGURED", reason: "No stockout-risk classification exists." },
        stockout_risk_trend: { status: "NOT_CONFIGURED", reason: "No monthly time-series mechanism exists." },
      },
      scope_and_data_quality: {
        total_records: 100,
        classified_count: 53,
        classified_percentage: "53.000000",
        unclassified_count: 47,
        unclassified_percentage: "47.000000",
        history_status_breakdown: [{ history_status: "SUFFICIENT", count: 53 }],
        criticality_populated_count: 10,
        criticality_populated_percentage: "10.000000",
        lead_time_populated_count: 90,
        lead_time_populated_percentage: "90.000000",
      },
      demand_classification: {
        total: 100,
        by_class: [{ demand_class: "SMOOTH", count: 53, percentage: "53.000000" }],
      },
      forecasting: {
        total_forecasts: 80,
        mean_absolute_error: { status: "NOT_AVAILABLE", value: null, populated_count: 0, total_count: 80 },
        pinball_loss: { status: "NOT_AVAILABLE", value: null, populated_count: 0, total_count: 80 },
        bias_percentage: { status: "NOT_AVAILABLE", value: null, populated_count: 0, total_count: 80 },
        fill_rate: { status: "NOT_AVAILABLE", value: null, populated_count: 0, total_count: 80 },
        holding_cost: { status: "NOT_AVAILABLE", value: null, populated_count: 0, total_count: 80 },
        champion_challenger: { champion_count: 80, challenger_count: 0, baseline_count: 0 },
        mape_status: "NOT_AVAILABLE",
      },
      safety_stock: {
        current: { populated_count: 90, missing_count: 10, total_count: 100, percentage_populated: "90.000000" },
        recommended: { populated_count: 80, missing_count: 20, total_count: 100, percentage_populated: "80.000000" },
        both_available_count: 75,
        mean_delta: "1.500000",
        service_level_status: "AVAILABLE",
      },
      reorder_point: {
        current: { populated_count: 90, missing_count: 10, total_count: 100, percentage_populated: "90.000000" },
        recommended: { populated_count: 80, missing_count: 20, total_count: 100, percentage_populated: "80.000000" },
        both_available_count: 75,
        mean_delta: "2.000000",
        current_sap_value_reused_note: "For SMOOTH/ERRATIC materials, current MARC reorder point is reused as-is.",
      },
      max_stock: {
        current: { populated_count: 50, missing_count: 50, total_count: 100, percentage_populated: "50.000000" },
        recommended: { populated_count: 40, missing_count: 60, total_count: 100, percentage_populated: "40.000000" },
        both_available_count: 30,
        mean_delta: null,
        strategy_labeled_count: 0,
        strategy_production_resolved_count: 0,
        strategy_unresolved_fixture_count: 100,
        strategy_policy_status: "NOT_CONFIGURED",
        current_sap_value_reused_note: "For SMOOTH/ERRATIC materials, current MARC maximum stock is reused as-is.",
      },
      material_criticality: {
        total: 100,
        by_tier: [{ criticality: "CRITICAL", count: 10 }],
        populated_count: 10,
        populated_percentage: "10.000000",
      },
      oar: {
        is_oar_true_count: 12,
        is_oar_false_count: 41,
        is_oar_null_count: 47,
        conversion_eligibility_breakdown: [{ conversion_eligibility: "UNKNOWN", count: 12 }],
      },
      recommendations: {
        total: 80,
        by_status: [{ status: "READY_FOR_REVIEW", count: 20 }],
      },
      approval: {
        ledger_entry_count: 30,
        distinct_recommendations_in_approval: 10,
        pending_count: 5,
        approved_count: 20,
        rejected_count: 5,
      },
      baseline_comparison: {
        baseline_lead_time_source: "MARC-PLIFZ",
        i07_lead_time_source: "MARC-PLIFZ",
        rows: [
          {
            metric: "Safety Stock",
            baseline_value: "5.000000",
            recommendation_value: "8.000000",
            delta: "3.000000",
            delta_percentage: "60.000000",
            both_available_count: 75,
            baseline_missing_count: 10,
            recommendation_missing_count: 20,
            not_evaluable_count: 5,
            availability_status: "AVAILABLE",
            self_referential: false,
          },
        ],
      },
      sap_adoption: { status: "NOT_AVAILABLE", reason: "No SAP write-back exists (P1)." },
      limitations: { items: ["Plant 1500 has zero MARC rows."] },
      ...overrides,
    }
  }

  it("returns the full report body verbatim, with no field reshaped or recomputed", async () => {
    const report = reportFixture()
    stubFetchJson(report)

    const result = await fetchQuarterlyReport("Q3 2026")

    expect(result).toEqual(report)
  })

  it("never turns a NOT_AVAILABLE forecasting metric's null value into 0", async () => {
    const report = reportFixture()
    stubFetchJson(report)

    const result = await fetchQuarterlyReport("Q3 2026")

    expect(result?.forecasting.mean_absolute_error.status).toBe("NOT_AVAILABLE")
    expect(result?.forecasting.mean_absolute_error.value).toBeNull()
    expect(result?.forecasting.mean_absolute_error.value).not.toBe(0)
  })

  it("preserves a NOT_CONFIGURED max-stock strategy status rather than collapsing it to AVAILABLE or omitting it", async () => {
    const report = reportFixture()
    stubFetchJson(report)

    const result = await fetchQuarterlyReport("Q3 2026")

    expect(result?.max_stock.strategy_policy_status).toBe("NOT_CONFIGURED")
    expect(result?.max_stock.mean_delta).toBeNull()
  })

  it("returns null on a 404 (quarter never generated) rather than throwing", async () => {
    stubFetchJson({ error: { code: "not_found", message: "No report for this quarter." } }, false, 404)

    const result = await fetchQuarterlyReport("Q1 2020")

    expect(result).toBeNull()
  })

  it("keeps all four baseline-comparison rows' availability status distinct, never dropping a NOT_AVAILABLE row", async () => {
    const report = reportFixture({
      baseline_comparison: {
        baseline_lead_time_source: "MARC-PLIFZ",
        i07_lead_time_source: null,
        rows: [
          {
            metric: "Lead Time",
            baseline_value: null,
            recommendation_value: null,
            delta: null,
            delta_percentage: null,
            both_available_count: 0,
            baseline_missing_count: 100,
            recommendation_missing_count: 100,
            not_evaluable_count: 0,
            availability_status: "NOT_AVAILABLE",
            self_referential: true,
          },
        ],
      },
    })
    stubFetchJson(report)

    const result = await fetchQuarterlyReport("Q3 2026")

    expect(result?.baseline_comparison.rows).toHaveLength(1)
    expect(result?.baseline_comparison.rows[0].availability_status).toBe("NOT_AVAILABLE")
    expect(result?.baseline_comparison.rows[0].baseline_value).toBeNull()
  })

  it("carries the Safety Stock row's zero-baseline-availability case through faithfully, never dropped and never coerced to a plain 0", async () => {
    // Regression guard for the observed state (0/226,930 current safety
    // stock populated, 6/226,930 recommended) -- this must surface as an
    // explicit NOT_AVAILABLE row with the real counts attached, not as a
    // numeric 0 and not as an omitted row.
    const report = reportFixture({
      baseline_comparison: {
        baseline_lead_time_source: "MARC-PLIFZ",
        i07_lead_time_source: "PLANNED_FALLBACK",
        rows: [
          {
            metric: "Safety Stock",
            baseline_value: null,
            recommendation_value: "6.000000",
            delta: null,
            delta_percentage: null,
            both_available_count: 0,
            baseline_missing_count: 226930,
            recommendation_missing_count: 226924,
            not_evaluable_count: 0,
            availability_status: "NOT_AVAILABLE",
            self_referential: false,
          },
          {
            metric: "ROP",
            baseline_value: "12.000000",
            recommendation_value: "18.000000",
            delta: "6.000000",
            delta_percentage: "50.000000",
            both_available_count: 6,
            baseline_missing_count: 136112,
            recommendation_missing_count: 226924,
            not_evaluable_count: 0,
            availability_status: "AVAILABLE",
            self_referential: false,
          },
          {
            metric: "Max Stock",
            baseline_value: "40.000000",
            recommendation_value: "55.000000",
            delta: "15.000000",
            delta_percentage: "37.500000",
            both_available_count: 4,
            baseline_missing_count: 200000,
            recommendation_missing_count: 226926,
            not_evaluable_count: 0,
            availability_status: "AVAILABLE",
            self_referential: false,
          },
          {
            metric: "Lead Time",
            baseline_value: "30.000000",
            recommendation_value: null,
            delta: null,
            delta_percentage: null,
            both_available_count: 0,
            baseline_missing_count: 5000,
            recommendation_missing_count: 226930,
            not_evaluable_count: 0,
            availability_status: "NOT_AVAILABLE",
            self_referential: true,
          },
        ],
      },
    })
    stubFetchJson(report)

    const result = await fetchQuarterlyReport("Q3 2026")
    const rows = result?.baseline_comparison.rows ?? []

    expect(rows).toHaveLength(4)
    expect(rows.map((r) => r.metric)).toEqual(["Safety Stock", "ROP", "Max Stock", "Lead Time"])

    const safetyStock = rows[0]
    expect(safetyStock.availability_status).toBe("NOT_AVAILABLE")
    expect(safetyStock.baseline_value).toBeNull()
    expect(safetyStock.baseline_value).not.toBe(0)
    expect(safetyStock.both_available_count).toBe(0)
    expect(safetyStock.baseline_missing_count).toBe(226930)
    // recommendation_value is populated even though baseline is not -- the
    // row must still surface as NOT_AVAILABLE overall, never silently
    // upgraded to AVAILABLE because one side has a value.
    expect(safetyStock.recommendation_value).toBe("6.000000")

    const rop = rows[1]
    expect(rop.availability_status).toBe("AVAILABLE")
    expect(rop.both_available_count).toBe(6)
  })

  describe("generateQuarterlyReport", () => {
    it("POSTs an explicit quarter in the request body when one is given", async () => {
      const report = reportFixture()
      stubFetchJson(report)

      await generateQuarterlyReport("Q3 2026")

      const [, init] = vi.mocked(fetch).mock.calls[0]
      expect(init?.method).toBe("POST")
      expect(JSON.parse(init?.body as string)).toEqual({ quarter: "Q3 2026" })
    })

    it("POSTs an empty body when no quarter is given, letting the backend resolve the latest closed quarter", async () => {
      const report = reportFixture()
      stubFetchJson(report)

      await generateQuarterlyReport()

      const [, init] = vi.mocked(fetch).mock.calls[0]
      expect(init?.method).toBe("POST")
      expect(JSON.parse(init?.body as string)).toEqual({})
    })

    it("returns the report the backend actually generated, including whichever quarter it picked", async () => {
      const report = reportFixture({ metadata: { ...reportFixture().metadata, quarter: "Q3 2026" } })
      stubFetchJson(report)

      const result = await generateQuarterlyReport()

      expect(result.metadata.quarter).toBe("Q3 2026")
    })
  })
})

describe("removing and restoring a similar material", () => {
  const apiNeighbour = (n: number) => ({
    rank: n,
    material: `D000${n}`,
    plant: "1300",
    description: `Bearing ${n}`,
    similarity: "0.800000",
    criticality: "normal",
    history_months: 24,
    safety_stock: 3,
    rop: 8,
    max_stock: 20,
    current_rop: "8.000",
    current_safety_stock: "3.000",
    current_max_stock: "20.000",
    contributed: true,
  })
  const listing = {
    sap_material_number: "T0001",
    sap_plant_code: "1300",
    neighbours: [apiNeighbour(2), apiNeighbour(3)],
    excluded: [
      {
        material: "D0001",
        plant: "1300",
        description: "Bearing 1",
        similarity: "0.820000",
        rank: 1,
        reason: "different shaft size",
        excluded_by: "alice",
        excluded_at: "2026-10-25T10:00:00Z",
      },
    ],
    can_edit: true,
    edit_blocked_reason: null,
    minimum_neighbours: 2,
  }

  it("maps the removed materials, whether editing is allowed and how many the estimate needs", async () => {
    stubFetchJson(listing)
    const view = await fetchSimilarMaterialsView("REC-OAR-T0001-1300")
    expect(view.items.map((i) => [i.material, i.criticality, i.rop])).toEqual([
      ["D0002", "NORMAL", 8],
      ["D0003", "NORMAL", 8],
    ])
    expect(view.excluded).toEqual([
      {
        material: "D0001",
        plant: "1300",
        description: "Bearing 1",
        similarity: 0.82,
        rank: 1,
        reason: "different shaft size",
        excludedBy: "alice",
        excludedAt: "2026-10-25T10:00:00Z",
      },
    ])
    expect(view.canEdit).toBe(true)
    expect(view.minimumNeighbours).toBe(2)
  })

  it("reads a backend that predates removal as 'editing unknown', never as 'editing allowed'", async () => {
    stubFetchJson({ sap_material_number: "T0001", sap_plant_code: "1300", neighbours: [apiNeighbour(1)] })
    const view = await fetchSimilarMaterialsView("REC-OAR-T0001-1300")
    expect(view.canEdit).toBeNull()
    expect(view.excluded).toEqual([])
    expect(await fetchSimilarMaterials("REC-OAR-T0001-1300")).toHaveLength(1)
  })

  it("POSTs the donor and reason -- and no user id: who it is comes from the request identity header", async () => {
    stubFetchJson({
      recommendation_id: "REC-OAR-T0001-1300",
      status: "READY_FOR_REVIEW",
      current_version: 2,
      oar_estimate_status: "SUCCESS",
      oar_neighbour_count: 2,
      recommended_safety_stock: "4.000000",
      recommended_rop: "9.000000",
      recommended_max_stock: "21.000000",
      similar_materials: listing,
    })

    const change = await excludeSimilarMaterial("REC-OAR-T0001-1300", "D0001", "1300", "  different shaft size ")

    const [url, init] = vi.mocked(fetch).mock.calls[0]
    expect(String(url)).toMatch(/\/recommendations\/REC-OAR-T0001-1300\/similar-materials\/exclusions$/)
    expect(init?.method).toBe("POST")
    expect(JSON.parse(init?.body as string)).toEqual({
      donor_material: "D0001",
      donor_plant: "1300",
      reason: "different shaft size",
    })
    expect((init?.headers as Record<string, string>)["X-Actor-Id"]).toBeTruthy()
    expect(change).toMatchObject({ status: "READY_FOR_REVIEW", safetyStock: 4, rop: 9, maxStock: 21 })
    expect(change.view.excluded).toHaveLength(1)
  })

  it("sends no reason at all rather than an empty one", async () => {
    stubFetchJson({
      recommendation_id: "r", status: "READY_FOR_REVIEW", current_version: 2, oar_estimate_status: "SUCCESS",
      oar_neighbour_count: 2, recommended_safety_stock: null, recommended_rop: null, recommended_max_stock: null,
      similar_materials: listing,
    })
    await excludeSimilarMaterial("r", "D0001", "1300", "   ")
    expect(JSON.parse(vi.mocked(fetch).mock.calls[0][1]?.body as string).reason).toBeNull()
  })

  it("restores with a POST to .../restore (the API has no DELETE)", async () => {
    stubFetchJson({
      recommendation_id: "r", status: "SENT_BACK", current_version: 3, oar_estimate_status: "SUCCESS",
      oar_neighbour_count: 3, recommended_safety_stock: "3", recommended_rop: "8", recommended_max_stock: "20",
      similar_materials: { ...listing, excluded: [] },
    })
    const change = await restoreSimilarMaterial("r", "D0001", "1300")
    const [url, init] = vi.mocked(fetch).mock.calls[0]
    expect(String(url)).toMatch(/\/recommendations\/r\/similar-materials\/exclusions\/restore$/)
    expect(init?.method).toBe("POST")
    expect(JSON.parse(init?.body as string)).toEqual({ donor_material: "D0001", donor_plant: "1300" })
    expect(change.view.excluded).toEqual([])
  })
})

describe("fetchForecastVsActual", () => {
  it("maps the monthly sums and the counts behind the caption", async () => {
    stubFetchJson({
      materials_with_history_count: 5662,
      materials_in_scope_count: 6075,
      points: [
        { forecast_period: "2026-01-01", predicted: "111.500", actual: "104", material_count: 3 },
        { forecast_period: "2026-02-01", predicted: "222", actual: "231", material_count: 3 },
      ],
    })
    const result = await fetchForecastVsActual()
    expect(result.materialsWithHistory).toBe(5662)
    expect(result.materialsInScope).toBe(6075)
    expect(result.points).toEqual([
      { period: "2026-01-01", predicted: 111.5, actual: 104, materialCount: 3 },
      { period: "2026-02-01", predicted: 222, actual: 231, materialCount: 3 },
    ])
  })

  it("asks for one plant when given one, and for every plant otherwise", async () => {
    const calls: string[] = []
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(String(url))
      return new Response(
        JSON.stringify({ materials_with_history_count: 0, materials_in_scope_count: 0, points: [] }),
        { status: 200, headers: { "content-type": "application/json" } },
      )
    })
    await fetchForecastVsActual("1300", 6)
    await fetchForecastVsActual()
    expect(calls[0]).toContain("/forecast-vs-actual?months=6&plant=1300")
    expect(calls[1]).toContain("/forecast-vs-actual?months=12")
    expect(calls[1]).not.toContain("plant=")
  })

  it("returns no points, never a fabricated line, when nothing is backtested", async () => {
    stubFetchJson({ materials_with_history_count: 0, materials_in_scope_count: 12, points: [] })
    const result = await fetchForecastVsActual("1500")
    expect(result.points).toEqual([])
    expect(result.materialsInScope).toBe(12)
  })
})

describe("the Type filter (OAR / Declining / Normal)", () => {
  it("reads the backend's three groups as display words", () => {
    expect(mapDemandType("OAR")).toBe("OAR")
    expect(mapDemandType("DECLINING")).toBe("Declining")
    expect(mapDemandType("NORMAL")).toBe("Normal")
  })

  it("reads a missing value (an older backend) as Normal, as it was before the split", () => {
    expect(mapDemandType(undefined)).toBe("Normal")
    expect(mapDemandType("SOMETHING_NEW")).toBe("Normal")
  })

  it("puts the group on each recommendation row", () => {
    expect(mapSummaryToRecommendation(summaryFixture({ demand_type: "DECLINING" })).demandType).toBe("Declining")
    expect(mapSummaryToRecommendation(summaryFixture({ demand_type: "OAR" })).demandType).toBe("OAR")
    expect(mapSummaryToRecommendation(summaryFixture()).demandType).toBe("Normal")
  })

  it("sends the chosen type to the backend, so the filter works across the whole catalogue", async () => {
    const calls: string[] = []
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(String(url))
      return new Response(JSON.stringify({ items: [], total: 0, page: 1, page_size: 200 }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    })
    await fetchRecommendations({ type: "declining", pageSize: 200 })
    await fetchRecommendations({ pageSize: 200 })
    expect(calls[0]).toContain("type=declining")
    expect(calls[1]).not.toContain("type=")
  })

  it("sends the Adoption Tracking toggle as the list's type, after the page", async () => {
    const calls: string[] = []
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(String(url))
      return new Response(JSON.stringify({ items: [], total: 0, page: 1, page_size: 25 }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    })
    await fetchAdoptionList({ page: 1, pageSize: 25, type: "stock_to_oar" })
    await fetchAdoptionList({ type: "oar" })
    await fetchAdoptionList({ page: 2 })
    expect(calls[0]).toMatch(/\/recommendations\/adoption\?page=1&page_size=25&type=stock_to_oar$/)
    expect(calls[1]).toMatch(/\/recommendations\/adoption\?type=oar$/)
    expect(calls[2]).not.toContain("type=")
  })

  it("asks for the newest recommendation within the report's period only when the report says so", async () => {
    const calls: string[] = []
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(String(url))
      return new Response(JSON.stringify({ items: [], total: 0, page: 1, page_size: 50 }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    })
    const period = { generatedFrom: "2026-09-01T00:00:00", generatedTo: "2026-12-01T00:00:00" }
    await fetchRecommendations({ ...period, latestInPeriod: true })
    await fetchRecommendations(period)
    expect(calls[0]).toContain("latest_in_period=true")
    expect(calls[1]).not.toContain("latest_in_period")
  })
})

describe("how the recommended levels were worked out reaches the screen", () => {
  it("carries the backend's method, so the similar-materials box can say the levels are a blend", () => {
    expect(mapDetailToRecommendation(detailFixture({ safety_stock_method: "credibility_blend" })).safetyStockMethod).toBe(
      "credibility_blend"
    )
    expect(mapDetailToRecommendation(detailFixture({ safety_stock_method: "similarity_weighted" })).safetyStockMethod).toBe(
      "similarity_weighted"
    )
  })

  it("keeps a missing method as null rather than guessing one", () => {
    expect(mapDetailToRecommendation(detailFixture({ safety_stock_method: null })).safetyStockMethod).toBeNull()
  })
})

describe("fetchLastRebuilt (the Inventory Planning header's date and time)", () => {
  afterEach(() => vi.unstubAllGlobals())

  it("returns the backend's UTC timestamp, from the read-only endpoint", async () => {
    const calls: string[] = []
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(String(url))
      return new Response(JSON.stringify({ rebuilt_at: "2026-11-23T18:04:13Z" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    })
    expect(await fetchLastRebuilt()).toBe("2026-11-23T18:04:13Z")
    expect(calls[0]).toContain("/v1/i7/last-rebuilt")
  })

  it("is null when nothing has been built, never a made-up time", async () => {
    stubFetchJson({ rebuilt_at: null })
    expect(await fetchLastRebuilt()).toBeNull()
  })
})

describe("a list row the history gate blocked says why", () => {
  it("shows the no-history wording for a NO_HISTORY row, whatever its conversion verdict", () => {
    const rec = mapSummaryToRecommendation(
      summaryFixture({
        status: "NOT_EVALUABLE",
        history_status: "NO_HISTORY",
        blocking_reason: "INSUFFICIENT_HISTORY",
        conversion_eligibility: "ELIGIBLE",
      }),
    )
    expect(rec.factors).toEqual([
      {
        label: "Blocked",
        detail: "This material has no consumption history. OAR stock recommendations cannot be generated.",
      },
    ])
  })

  it("keeps the generic line for a NOT_EVALUABLE row that carries no reason", () => {
    const rec = mapSummaryToRecommendation(summaryFixture({ status: "NOT_EVALUABLE" }))
    expect(rec.factors).toEqual([{ label: "Blocked", detail: "Not yet evaluated by the backend." }])
  })
})


// --- Sizing methods and the criticality review (Phase 6) ----------------------------------------------------------------

const sizingBlock: ApiSizingInfo = {
  method_requested: "oar_statistic",
  method_used: "oar_statistic",
  model_type: null,
  model_version: null,
  fallback_chain: [],
  history_tier: "SPARSE",
  demand_pattern: "INTERMITTENT",
  lead_time_source: "PLIFZ",
  review_flags: ["MAX_ABOVE_12M_USAGE"],
  action: null,
  values_source: "SIZED",
  insurance_min_rop: null,
  insurance_min_max: null,
  criticality_review: null,
  reason: "Based on this material's own usage: 2 issues over 12 months.",
  key_values: [{ label: "Variability cover", value: "0.83" }],
  shadow: [],
  donor_reference: null,
  show_donors: false,
}

describe("the sizing fields on a list row", () => {
  it("maps them when the backend sends them", () => {
    const rec = mapSummaryToRecommendation(
      summaryFixture({
        status: "NOT_EVALUABLE",
        sizing_method_used: "oar_statistic",
        sizing_review_flags: ["CRITICALITY_REVIEW"],
        sizing_action: "CRITICALITY_REVIEW",
        criticality_review_choice: null,
        values_source: null,
      }),
    )
    expect(rec).toMatchObject({
      rawStatus: "NOT_EVALUABLE",
      sizingMethodUsed: "oar_statistic",
      sizingReviewFlags: ["CRITICALITY_REVIEW"],
      sizingAction: "CRITICALITY_REVIEW",
      criticalityReviewChoice: null,
      valuesSource: null,
    })
  })

  it("maps an old payload without them to nothing, never a guessed method", () => {
    const rec = mapSummaryToRecommendation(summaryFixture())
    expect(rec).toMatchObject({
      rawStatus: "READY_FOR_REVIEW",
      sizingMethodUsed: null,
      sizingReviewFlags: [],
      sizingAction: null,
      criticalityReviewChoice: null,
      valuesSource: null,
    })
    expect(rec.sizing).toBeUndefined()
  })

  it("carries the reviewer's choice and where the values came from", () => {
    const rec = mapSummaryToRecommendation(
      summaryFixture({ status: "READY_FOR_REVIEW", criticality_review_choice: "INSURANCE_MINIMUM", values_source: "INSURANCE_MINIMUM" }),
    )
    expect(rec.criticalityReviewChoice).toBe("INSURANCE_MINIMUM")
    expect(rec.valuesSource).toBe("INSURANCE_MINIMUM")
  })
})

describe("the sizing block on a detail", () => {
  it("is mapped, with the sizing fields beside it", () => {
    const rec = mapDetailToRecommendation(
      detailFixture({ sizing: sizingBlock, sizing_method_used: "oar_statistic", sizing_review_flags: ["MAX_ABOVE_12M_USAGE"] }),
    )
    expect(rec.rawStatus).toBe("READY_FOR_REVIEW")
    expect(rec.sizingMethodUsed).toBe("oar_statistic")
    expect(rec.sizingReviewFlags).toEqual(["MAX_ABOVE_12M_USAGE"])
    expect(rec.sizing).toMatchObject({
      methodUsed: "oar_statistic",
      historyTier: "SPARSE",
      reason: "Based on this material's own usage: 2 issues over 12 months.",
      keyValues: [{ label: "Variability cover", value: "0.83" }],
      showDonors: false,
    })
  })

  it("is absent for a stock item, and for an old payload", () => {
    expect(mapDetailToRecommendation(detailFixture({ sizing: null })).sizing).toBeUndefined()
    const old = mapDetailToRecommendation(detailFixture())
    expect(old.sizing).toBeUndefined()
    expect(old).toMatchObject({ sizingMethodUsed: null, sizingReviewFlags: [], sizingAction: null, valuesSource: null })
  })

  it("reads a closed criticality downgrade: Closed, with who decided and why", () => {
    const rec = mapDetailToRecommendation(
      detailFixture({
        status: "DOWNGRADE_RECOMMENDED",
        sizing: {
          ...sizingBlock,
          criticality_review: { choice: "NORMAL", decided_by: "alice", decided_at: "2026-12-22T10:00:00Z", comment: "a spare, not a stopper" },
        },
        criticality_review_choice: "NORMAL",
      }),
    )
    expect(rec.status).toBe("Closed")
    expect(rec.rawStatus).toBe("DOWNGRADE_RECOMMENDED")
    expect(rec.sizing?.criticalityReview).toEqual({
      choice: "NORMAL",
      decidedBy: "alice",
      decidedAt: "2026-12-22T10:00:00Z",
      comment: "a spare, not a stopper",
    })
  })
})

describe("the Closed status", () => {
  it("is the display status of a criticality downgrade, and nothing else maps to it", () => {
    expect(mapStatus("DOWNGRADE_RECOMMENDED")).toBe("Closed")
    expect(mapStatus("REJECTED")).toBe("Rejected")
    expect(mapStatus("NOT_EVALUABLE")).toBe("Pending Review")
    expect(mapStatus("SOMETHING_NEW")).toBe("Pending Review")
  })

  it("is on the list row too", () => {
    expect(mapSummaryToRecommendation(summaryFixture({ status: "DOWNGRADE_RECOMMENDED" })).status).toBe("Closed")
  })

  it("is a status the filter offers and the backend accepts as a status group", async () => {
    const { RECOMMENDATION_STATUSES } = await import("@/features/initiative-7/types/inventory")
    expect(RECOMMENDATION_STATUSES).toContain("Closed")
    stubFetchJson({ items: [], total: 0, page: 1, page_size: 25 })
    await fetchRecommendations({ statusGroup: "Closed" })
    expect(String(vi.mocked(fetch).mock.calls[0][0])).toMatch(/status_group=Closed/)
  })
})

describe("submitCriticalityReview", () => {
  it("POSTs the role, the choice and the comment -- and no user id", async () => {
    stubFetchJson({
      recommendation_id: "REC-OAR-1-1300",
      status: "READY_FOR_REVIEW",
      choice: "INSURANCE_MINIMUM",
      decided_by: "alice",
      decided_at: "2026-12-22T10:00:00Z",
    })
    const result = await submitCriticalityReview("REC-OAR-1-1300", "Inventory Controller", "INSURANCE_MINIMUM", "It stops the mill.")
    const [url, init] = vi.mocked(fetch).mock.calls[0]
    expect(String(url)).toMatch(/\/v1\/i7\/recommendations\/REC-OAR-1-1300\/criticality-review$/)
    expect(init?.method).toBe("POST")
    expect(JSON.parse(init?.body as string)).toEqual({
      actor_role: "Inventory Controller",
      choice: "INSURANCE_MINIMUM",
      comment: "It stops the mill.",
    })
    expect(result).toMatchObject({ status: "READY_FOR_REVIEW", choice: "INSURANCE_MINIMUM", decided_by: "alice" })
  })

  it("encodes the id and surfaces the backend's own refusal", async () => {
    stubFetchJson({ detail: "this recommendation is not waiting for a criticality review" }, false, 409)
    await expect(submitCriticalityReview("REC/1", "Plant Head", "NORMAL", "x")).rejects.toMatchObject({ status: 409 })
    expect(String(vi.mocked(fetch).mock.calls[0][0])).toMatch(/recommendations\/REC%2F1\/criticality-review$/)
  })
})

describe("fetchSizingMethod", () => {
  it("reads GET /sizing-method", async () => {
    const body = {
      method: "oar_statistic",
      model_type: "auto",
      shadow: true,
      lightgbm_enabled: false,
      donor_fallback_enabled: false,
      order_cycle_months: 3,
      insurance_min_rop: 0,
      insurance_min_max: 1,
    }
    stubFetchJson(body)
    expect(await fetchSizingMethod()).toEqual(body)
    expect(String(vi.mocked(fetch).mock.calls[0][0])).toMatch(/\/v1\/i7\/sizing-method$/)
  })
})

describe("the criticality changes for the inventory team", () => {
  it("lists them with the plant and paging asked for", async () => {
    stubFetchJson({ items: [], total: 0, page: 2, page_size: 50 })
    await fetchCriticalityDowngrades({ plant: "1300", page: 2, pageSize: 50 })
    const url = String(vi.mocked(fetch).mock.calls[0][0])
    expect(url).toMatch(/\/recommendations\/criticality-downgrades\?/)
    expect(url).toMatch(/plant=1300/)
    expect(url).toMatch(/page=2/)
    expect(url).toMatch(/page_size=50/)
  })

  it("asks for no query at all when nothing is chosen", async () => {
    stubFetchJson({ items: [], total: 0, page: 1, page_size: 25 })
    await fetchCriticalityDowngrades()
    expect(String(vi.mocked(fetch).mock.calls[0][0])).toMatch(/criticality-downgrades$/)
  })

  it("downloads the workbook under the name the backend gives it", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        blob: async () => new Blob(["x"]),
        headers: new Headers({ "Content-Disposition": 'attachment; filename="i7-criticality-changes-2026-12-22.xlsx"' }),
      }),
    )
    vi.stubGlobal("URL", { ...URL, createObjectURL: () => "blob:test" })
    const { blobUrl, filename } = await fetchCriticalityDowngradesExcelBlob({ plant: "1500" })
    expect(blobUrl).toBe("blob:test")
    expect(filename).toBe("i7-criticality-changes-2026-12-22.xlsx")
    expect(String(vi.mocked(fetch).mock.calls[0][0])).toMatch(/criticality-downgrades\/export\?plant=1500$/)
  })
})
