// How an OAR recommendation's reorder point and max stock were sized.
//
// Pure helpers (no React, no network) so the wording and the wire mapping are tested in one place. Everything here only
// presents what the backend decided: nothing re-derives a method, a flag or a verdict.

import type { ApiSizingInfo, ApiSizingMethodInfo } from "@/features/initiative-7/types/api"
import type { Recommendation, SizingInfo } from "@/features/initiative-7/types/inventory"

/** The backend's sizing block as the app's type. `undefined` when there is none (a stock item, or a backend that
 * predates it); every list in it defaults to empty so a partial payload still reads. */
export function mapSizingInfo(api: ApiSizingInfo | null | undefined): SizingInfo | undefined {
  if (!api) return undefined
  return {
    methodRequested: api.method_requested,
    methodUsed: api.method_used,
    modelType: api.model_type ?? null,
    modelVersion: api.model_version ?? null,
    fallbackChain: api.fallback_chain ?? [],
    historyTier: api.history_tier ?? null,
    demandPattern: api.demand_pattern ?? null,
    leadTimeSource: api.lead_time_source ?? null,
    reviewFlags: api.review_flags ?? [],
    reason: api.reason ?? null,
    keyValues: api.key_values ?? [],
    showDonors: api.show_donors ?? false,
  }
}

// --- Words -------------------------------------------------------------------------------------------------------

const METHOD_LABEL: Record<string, string> = {
  similarity: "Similar materials",
  oar_statistic: "Own usage (statistic)",
  oar_model: "Own usage (model)",
}

/** The method in words. An unknown name is shown as the backend wrote it. A row with no method (stored before the
 * methods existed) was made from similar materials. */
export function sizingMethodLabel(method: string | null | undefined): string {
  if (!method) return METHOD_LABEL.similarity
  return METHOD_LABEL[method] ?? method
}

/** The method with its model when a model answered: "Own usage (model) · SES". */
export function sizingMethodWithModel(method: string | null | undefined, modelType: string | null | undefined): string {
  const label = sizingMethodLabel(method)
  return modelType ? `${label} · ${modelType.toUpperCase()}` : label
}

// --- What the review panel shows ---------------------------------------------------------------------------------

/** Whether the similar-materials list belongs on this row. The backend says so for a row with a sizing block
 * (`showDonors`, true for the similarity method only); a row with none keeps the list as it always had. */
export function showSimilarMaterials(rec: Pick<Recommendation, "sizing">): boolean {
  return rec.sizing ? rec.sizing.showDonors : true
}

// --- The calculation, for the "i" button ----------------------------------------------------------------------

/** What the calculation panel says, in words. Everything numeric comes from the backend's `keyValues`; this only adds the rule. */
export interface SizingCalculation {
  method: string
  formula: string
  maxRule: string
  safetyNote: string
}

const CALCULATION_FORMULA: Record<string, string> = {
  NORMAL_APPROXIMATION:
    "Reorder point = the demand expected over the lead time + a cover for variability. The cover is z × the usual spread of demand over the lead time (including the lead time's own spread), where z comes from the service level. The result is rounded up.",
  COMPOUND_POISSON:
    "For irregular demand: reorder point = the demand expected over the lead time (demands expected × average demand size) + a cover. The cover is z × the spread of the total demand over the lead time, built from how often demand comes and how big it is. The result is rounded up.",
  COMPOUND_POISSON_EXACT_TAIL:
    "Fewer than one demand is expected in the lead time, so the usual cover formula is not reliable. The reorder point is the smallest quantity that covers the lead-time demand at the service level, worked out from the exact chance of 0, 1, 2 … demands and their sizes. It is never below 1.",
  MODEL_FORECAST:
    "Reorder point = the forecast monthly demand × the lead time + a cover. The cover is z × the usual forecast error over the lead time (including the lead time's own spread). The result is rounded up.",
  LIGHTGBM_QUANTILE:
    "A model trained across many materials predicts the demand over the lead time that is covered at the service level. That quantity is the reorder point (never below 1).",
}
const DEFAULT_FORMULA = "Reorder point = the demand expected over the lead time + a cover for variability, rounded up."

/** The explanation behind the "i" button, or `null` for a row sized from similar materials (its own wording stays) or with no sizing block. */
export function sizingCalculation(sizing: SizingInfo | undefined): SizingCalculation | null {
  if (!sizing || sizing.methodUsed === "similarity") return null
  const path = sizing.keyValues.find((item) => item.label === "Calculation")?.value ?? ""
  return {
    method: sizingMethodWithModel(sizing.methodUsed, sizing.modelType),
    formula: CALCULATION_FORMULA[path] ?? DEFAULT_FORMULA,
    maxRule:
      "Maximum stock = the reorder point + the larger of (monthly usage × the order-cycle months) and the usual issue size. It is never below the reorder point.",
    safetyNote: "Safety stock is 0: the cover for variability is already inside the reorder point.",
  }
}

/** The fallback chain as one line ("LightGBM not available, then ..."): the codes, in words, in order. */
export function fallbackChainText(chain: readonly string[]): string | null {
  if (chain.length === 0) return null
  return chain.map((step) => step.replace(/_/g, " ").toLowerCase()).join(", then ")
}

// --- Admin: the active method ------------------------------------------------------------------------------------

/** The one read-only line an Admin sees: "Sizing method: oar_statistic (shadow on)". */
export function sizingMethodAdminLine(info: Pick<ApiSizingMethodInfo, "method" | "model_type" | "shadow">): string {
  const method = info.method === "oar_model" ? `${info.method} / ${info.model_type}` : info.method
  return `Sizing method: ${method} (shadow ${info.shadow ? "on" : "off"})`
}
