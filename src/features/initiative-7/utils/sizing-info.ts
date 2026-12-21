// How an OAR recommendation's reorder point and max stock were sized, and what a reviewer can do about it.
//
// Pure helpers (no React, no network) so the wording, the rules for when a button is on, and the wire mapping are
// tested in one place. Everything here only presents what the backend decided: nothing re-derives a method, a flag or a
// verdict.

import type {
  ApiCriticalityChoice,
  ApiDecimal,
  ApiSizingInfo,
  ApiSizingMethodInfo,
  ApiSizingShadow,
} from "@/features/initiative-7/types/api"
import type { CriticalityChoice, Recommendation, SizingInfo, SizingShadow } from "@/features/initiative-7/types/inventory"

export const CRITICALITY_REVIEW_ACTION = "CRITICALITY_REVIEW"

/** The roles the backend allows to answer a criticality review unless its setting says otherwise. Used only when a payload
 * does not carry `sizing.review_roles`; the backend is what enforces it. */
export const DEFAULT_REVIEW_ROLES = ["Inventory Controller", "Engineering Head"] as const
/** The backend status of a criticality review answered "Normal": displayed as "Closed". */
export const DOWNGRADE_RECOMMENDED_STATUS = "DOWNGRADE_RECOMMENDED"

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
    action: api.action ?? null,
    valuesSource: api.values_source ?? null,
    insuranceMinRop: api.insurance_min_rop ?? null,
    insuranceMinMax: api.insurance_min_max ?? null,
    criticalityReview: api.criticality_review
      ? {
          choice: api.criticality_review.choice,
          decidedBy: api.criticality_review.decided_by,
          decidedAt: api.criticality_review.decided_at,
          comment: api.criticality_review.comment ?? null,
        }
      : null,
    reason: api.reason ?? null,
    keyValues: api.key_values ?? [],
    shadow: (api.shadow ?? []).map(mapShadow),
    donorReference: api.donor_reference
      ? { rop: num(api.donor_reference.rop), maxStock: num(api.donor_reference.max_stock), label: api.donor_reference.label }
      : null,
    showDonors: api.show_donors ?? false,
    reviewRoles: api.review_roles && api.review_roles.length > 0 ? api.review_roles : [...DEFAULT_REVIEW_ROLES],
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
  CRITICALITY_REVIEW: {
    label: "Criticality review suggested",
    description:
      "Sized from thin history for a critical material: confirm it really is a production stopper, or lower its criticality.",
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

const LEDGER_ACTION_LABEL: Record<string, string> = {
  CRIT_REVIEW: "Criticality review",
}

/** A ledger action in words for the decision history: the other actions read as before ("send back" for SEND_BACK). */
export function ledgerActionLabel(action: string): string {
  return LEDGER_ACTION_LABEL[action] ?? action.replace(/_/g, " ").toLowerCase()
}

// --- Criticality review ------------------------------------------------------------------------------------------

type ReviewRow = Pick<Recommendation, "sizingAction" | "criticalityReviewChoice" | "rawStatus">

/** A criticality review nobody has answered: the row is flagged for review, has no values (NOT_EVALUABLE) and no choice.
 * A sized row that carries the same flag has values and is not waiting. */
export function isCriticalityReviewPending(rec: ReviewRow): boolean {
  return rec.sizingAction === CRITICALITY_REVIEW_ACTION && !rec.criticalityReviewChoice && rec.rawStatus === "NOT_EVALUABLE"
}

/** Why the submit / "Convert OAR into Min-Max" button is off, or null when nothing holds it back on this account. */
export function submitBlockedByReview(rec: ReviewRow): string | null {
  return isCriticalityReviewPending(rec)
    ? "A criticality review has to be answered first: choose Normal, or the insurance minimum."
    : null
}

/** What the decision panel needs to know about a criticality review, from the recommendation: whether one is waiting and
 * the insurance minimum on offer (from the detail's sizing block). */
export function reviewPanelProps(rec: ReviewRow & Pick<Recommendation, "sizing">): {
  pending: boolean
  insuranceMinRop: number | null
  insuranceMinMax: number | null
  /** The roles that may answer the review (the backend's policy). */
  roles: readonly string[]
} {
  return {
    pending: isCriticalityReviewPending(rec),
    insuranceMinRop: rec.sizing?.insuranceMinRop ?? null,
    insuranceMinMax: rec.sizing?.insuranceMinMax ?? null,
    roles: rec.sizing?.reviewRoles ?? DEFAULT_REVIEW_ROLES,
  }
}

export interface CriticalityChoiceOption {
  choice: CriticalityChoice
  label: string
  description: string
}

/** The two answers, in a fixed order, neither pre-selected. The insurance minimum states the ROP and Max on offer. */
export function criticalityChoiceOptions(insuranceMinRop: number | null, insuranceMinMax: number | null): CriticalityChoiceOption[] {
  const offered =
    insuranceMinRop !== null && insuranceMinMax !== null
      ? ` Reorder point ${insuranceMinRop}, max stock ${insuranceMinMax}.`
      : ""
  return [
    {
      choice: "NORMAL",
      label: "Normal",
      description: "Not a production stopper: change criticality to Normal, stays on OAR.",
    },
    {
      choice: "INSURANCE_MINIMUM",
      label: "Insurance minimum",
      description: `A production stopper: keep a minimum in stock.${offered}`,
    },
  ]
}

export interface CriticalityReviewForm {
  choice: ApiCriticalityChoice | null
  comment: string
  submitting: boolean
}

/** Confirm is on only with a choice made, a comment that is not blank, and nothing in flight. */
export function canConfirmCriticalityReview(form: CriticalityReviewForm): boolean {
  return form.choice !== null && form.comment.trim().length > 0 && !form.submitting
}

// --- Closed (criticality downgrade recommended) -----------------------------------------------------------------

export interface DowngradeSummary {
  title: string
  by: string
  at: string
  comment: string | null
}

/** What a Closed row says: "Criticality downgrade recommended", by whom, when, and why. `null` when it is not one. */
export function downgradeSummary(rec: Pick<Recommendation, "rawStatus" | "sizing">): DowngradeSummary | null {
  if (rec.rawStatus !== DOWNGRADE_RECOMMENDED_STATUS) return null
  const decision = rec.sizing?.criticalityReview
  return {
    title: "Criticality downgrade recommended",
    by: decision?.decidedBy ?? "",
    at: decision?.decidedAt ?? "",
    comment: decision?.comment ?? null,
  }
}

// --- What the review panel shows ---------------------------------------------------------------------------------

/** Whether the similar-materials list belongs on this row. The backend says so for a row with a sizing block
 * (`showDonors`, true for the similarity method only); a row with none keeps the list as it always had. */
export function showSimilarMaterials(rec: Pick<Recommendation, "sizing">): boolean {
  return rec.sizing ? rec.sizing.showDonors : true
}

/** The "Insurance minimum (not sized)" badge: these values were chosen by a reviewer, not worked out. */
export function isInsuranceMinimum(rec: Pick<Recommendation, "valuesSource" | "sizing">): boolean {
  return (rec.valuesSource ?? rec.sizing?.valuesSource) === "INSURANCE_MINIMUM"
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
