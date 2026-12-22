// How an OAR recommendation's reorder point and max stock were sized.
//
// Pure helpers (no React, no network) so the wording and the wire mapping are tested in one place. Everything here only
// presents what the backend decided: nothing re-derives a method, a flag or a verdict.

import type { ApiSizingCalculation, ApiSizingInfo, ApiSizingMethodInfo } from "@/features/initiative-7/types/api"
import type { Recommendation, SizingCalculation, SizingInfo } from "@/features/initiative-7/types/inventory"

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
    calculation: mapCalculation(api.calculation),
    historyMonths: api.history_months ?? null,
    showDonors: api.show_donors ?? false,
  }
}

/** The backend's calculation as the app's type. `null` when there is none or it has no steps (an old backend): then no "i" button. */
function mapCalculation(api: ApiSizingCalculation | null | undefined): SizingCalculation | null {
  if (!api || !Array.isArray(api.steps) || api.steps.length === 0) return null
  return {
    steps: api.steps.map((step) => ({
      title: step.title,
      formula: step.formula ?? null,
      numbers: step.numbers ?? null,
      result: step.result ?? null,
      note: step.note ?? null,
      table: step.table && step.table.rows?.length ? { headers: step.table.headers ?? [], rows: step.table.rows } : null,
    })),
    technical: api.technical ?? [],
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

// --- Confidence -----------------------------------------------------------------------------------------------------

/** Whether the Confidence column and filter belong on a list of OAR rows. Confidence is how sure the similarity engine is,
 * so it means nothing for a row sized from the part's own usage (`oar_statistic`, `oar_model`). Hidden only when there are
 * rows and every one of them was sized that way; an empty list keeps it, so choosing a Confidence value never removes the
 * dropdown it was chosen in (such a list is empty precisely because own-usage rows carry no confidence). */
export function showsSimilarityConfidence(rows: ReadonlyArray<Pick<Recommendation, "sizingMethodUsed">>): boolean {
  if (rows.length === 0) return true
  return rows.some((row) => !row.sizingMethodUsed || row.sizingMethodUsed === "similarity")
}
