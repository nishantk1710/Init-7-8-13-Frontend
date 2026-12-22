// How an OAR recommendation's reorder point and max stock were sized.
//
// Pure helpers (no React, no network) so the wording and the wire mapping are tested in one place. Everything here only
// presents what the backend decided: nothing re-derives a method, a flag or a verdict.

import type { ApiDecimal, ApiSizingInfo, ApiSizingMethodInfo, ApiSizingShadow } from "@/features/initiative-7/types/api"
import type { Recommendation, SizingInfo, SizingShadow } from "@/features/initiative-7/types/inventory"

function num(value: ApiDecimal | undefined): number | null {
  if (value === null || value === undefined) return null
  const parsed = typeof value === "number" ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

// --- Wire mapping ------------------------------------------------------------------------------------------------

function mapShadow(row: ApiSizingShadow): SizingShadow {
  return { method: row.method, status: row.status ?? null, rop: num(row.rop), maxStock: num(row.max_stock), note: row.note ?? null }
}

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
    shadow: (api.shadow ?? []).map(mapShadow),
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

export interface SizingFlagInfo {
  label: string
  description: string
  tone: "warning" | "default"
}

const FLAGS: Record<string, SizingFlagInfo> = {
  MAX_ABOVE_12M_USAGE: {
    label: "Max above 12 months of use",
    description: "Max is above 12 months of this material's own usage; flagged, not capped.",
    tone: "warning",
  },
  MODEL_DIVERGES_FROM_STATISTIC: {
    label: "Model differs from statistic",
    description: "The model's reorder point is far from the statistical one; flagged, not overridden.",
    tone: "warning",
  },
}

/** Label and description of a review flag. An unknown flag is shown in words, never dropped. */
export function sizingFlagInfo(flag: string): SizingFlagInfo {
  return (
    FLAGS[flag] ?? {
      label: flag.replace(/_/g, " ").toLowerCase().replace(/^./, (c) => c.toUpperCase()),
      description: flag,
      tone: "default",
    }
  )
}

/** The flags to show, in the order the backend sent them, with nothing repeated. */
export function sizingFlagsOf(flags: readonly string[] | undefined): string[] {
  return [...new Set(flags ?? [])]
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
