// Initiative 7 domain types — ROP / safety-stock / max-stock recommendation
// workspace. Cross-initiative shapes (MaterialReference, GlobalAction,
// AuditEvent, Material360Signal) come from `@/lib/domain/contracts` and are
// never redefined here; this file is purely Initiative 7's own richer model.

import type { MaterialReference } from "@/lib/domain/contracts"
import type { WorkflowStep } from "@/components/shared/workflow-stepper"
import type { RiskLevel } from "@/components/shared/risk-badge"

export type Circuit =
  | "Crushing"
  | "Milling"
  | "Pumping"
  | "Filtration"
  | "Conveying"
  | "Flotation"
  /**
   * No source produces circuit for a real material — see the WS2 gap report
   * (the removed `npm run gap-report`; see backend/docs for the field-source analysis). Rather than defaulting mapped rows into a real
   * circuit and quietly reporting every material as, say, Crushing, they carry
   * this. Deliberately absent from CIRCUITS below, so it is never offered as a
   * filter option — it is a missing value, not a category.
   */
  | "Unassigned"

export const CIRCUITS: Circuit[] = [
  "Crushing",
  "Milling",
  "Pumping",
  "Filtration",
  "Conveying",
  "Flotation",
]

export type Criticality = "Low" | "Medium" | "High" | "Critical" | "Dormant" | "Capital"

export const CRITICALITIES: Criticality[] = ["Low", "Medium", "High", "Critical", "Dormant", "Capital"]

export type DemandPattern =
  | "Smooth"
  | "Erratic"
  | "Lumpy"
  | "Intermittent"
  /** The backend's UNCLASSIFIED: the demand pattern could not be classified (too little demand in the last 24 months),
   * or no demand class was sent at all, or one this app does not know. Not the history status COLD_START. */
  | "Unclassified"

/** How a recommendation was worked out: OAR (sized from similar materials),
 * Declining (demand has been falling, so TSB is used) or Normal. The three
 * never overlap; this is the split the Type filter makes. */
export type RecommendationType = "OAR" | "Declining" | "Normal"

export const DEMAND_PATTERNS: DemandPattern[] = [
  "Smooth",
  "Erratic",
  "Lumpy",
  "Intermittent",
  "Unclassified",
]

export const DEMAND_PATTERN_NOTE: Record<DemandPattern, string> = {
  Smooth: "frequent, low-variability withdrawals — classical (s, S) models fit well",
  Erratic: "frequent withdrawals with high variability in quantity",
  Lumpy: "infrequent withdrawals with high variability in quantity — the hardest pattern to forecast",
  Intermittent: "sporadic, low-volume withdrawals separated by long gaps",
  Unclassified: "demand pattern could not be classified — too little demand in the last 24 months",
}

export type RecommendationStatus =
  | "Pending Review"
  | "In Approval"
  | "Approved"
  | "Rejected"
  | "Returned"
  | "Implemented"
  /** A criticality review ended with "not a production stopper": the material's criticality is to be changed to
   * Normal in SAP and it stays on OAR. Not a rejection, and in no approval queue. */
  | "Closed"

export const RECOMMENDATION_STATUSES: RecommendationStatus[] = [
  "Pending Review",
  "In Approval",
  "Approved",
  "Rejected",
  "Returned",
  "Implemented",
  "Closed",
]

export interface StockParameters {
  rop: number
  /** `null` = no value: SAP holds none, or (for a recommendation) none was recommended. Never read it as 0 -- a
   * real 0 is `0`. A new recommendation carries no safety stock; an older one keeps the one it was made with. */
  safetyStock: number | null
  maxStock: number
}

export interface ModelProfile {
  name: string
  description: string
  accuracyPct: number
}

export interface ChampionChallenger {
  champion: ModelProfile
  challenger: ModelProfile
  selected: "champion" | "challenger"
  rationale: string
}

export interface RecommendationFactor {
  label: string
  detail: string
}

export interface ConsumptionPoint {
  /** Short month label for display ("Aug"). */
  period: string
  qty: number
  /** The calendar month as "YYYY-MM", when the backend gave one. It is what lets a month of real
   * consumption be matched to the same month of a forecast backtest; absent, the point can only be
   * shown, not matched. */
  month?: string
}

export interface OarColdStartGuidance {
  similarMaterials: string[]
  suggestedRop: number
  /** `null` when no safety stock was suggested (the current behaviour); then nothing about it is shown. */
  suggestedSafetyStock: number | null
  confidence: "Low" | "Medium" | "High"
  factors: string[]
  note: string
}

/** OAR-to-Min-Max conversion suggestion (FRS SOP 3.1.1), read verbatim from
 * the backend's OarInfo/conversion.evaluate() result -- never recomputed or
 * re-triggered in the frontend. Only meaningful when `isOar` is true; a
 * non-OAR (Min-Max) recommendation has no conversion decision to show.
 * `demandClass` is FR-2's pattern, carried here purely as supporting/
 * confidence context -- it plays no part in eligibility. The backend's rule is
 * an OR: more than `consumptionCountThreshold` issues in the last
 * `consumptionCountMonths` months, OR a criticality of CRITICAL, IMPACT or INSURANCE; OBSOLETE is never eligible.
 * The trigger says which held: `CONSUMPTION_FREQUENCY` (usage only), `PRODUCTION_IMPACT` (criticality only) or
 * `CONSUMPTION_AND_CRITICALITY` (both). All three are current. */
export interface OarConversionInfo {
  isOar: boolean | null
  conversionEligibility: "ELIGIBLE" | "NOT_ELIGIBLE" | "UNKNOWN" | null
  conversionTrigger:
    | "CONSUMPTION_AND_CRITICALITY"
    | "CONSUMPTION_FREQUENCY"
    | "PRODUCTION_IMPACT"
    | "NONE"
    | "UNKNOWN"
    | null
  conversionDetail: string | null
  demandClass: string | null
  /** Issue transactions over the window below. The name says 12 for historical reasons; label it
   * with `consumptionCountMonths`, never with a fixed period. */
  consumptionCount12m: number | null
  /** How many months `consumptionCount12m` covers, as recorded when the recommendation was made.
   * Null/absent for one made before it was recorded: then no period is claimed. */
  consumptionCountMonths?: number | null
  consumptionCountThreshold: number | null
  /** Whether the criticality condition (CRITICAL/IMPACT) held -- null when it
   * could not be determined. */
  productionImpact: boolean | null
  /** Retired: the HOD trigger is no longer part of the rule, so this is null on
   * every current recommendation. Still read so older rows keep working. */
  i13HodApproved: boolean | null
}

/** AI-generated (or deterministic-fallback) explanation, read verbatim from
 * the backend — never generated or recomputed in the frontend. Present only
 * on recommendations sourced from the live API (see `services/i7-api.ts`);
 * scenario/generated fixtures have no equivalent field. */
export interface RationaleInfo {
  text: string | null
  source: "AI_GENERATED" | "DETERMINISTIC_FALLBACK" | null
}

/** How an OAR recommendation's reorder point and max stock were sized (read verbatim from the backend). */
export type SizingMethod = "similarity" | "oar_statistic" | "oar_model"

export type CriticalityChoice = "NORMAL" | "INSURANCE_MINIMUM"

export interface CriticalityReviewDecision {
  choice: CriticalityChoice
  decidedBy: string
  /** ISO timestamp. */
  decidedAt: string
  comment: string | null
}

export interface SizingShadow {
  method: SizingMethod
  status: string | null
  rop: number | null
  maxStock: number | null
  note: string | null
}

export interface SizingInfo {
  methodRequested: string
  methodUsed: string
  modelType: string | null
  modelVersion: string | null
  /** Every step down the fallback chain, in order; empty when the method asked for answered. */
  fallbackChain: string[]
  historyTier: string | null
  demandPattern: string | null
  leadTimeSource: string | null
  reviewFlags: string[]
  action: string | null
  valuesSource: "SIZED" | "INSURANCE_MINIMUM" | null
  insuranceMinRop: number | null
  insuranceMinMax: number | null
  criticalityReview: CriticalityReviewDecision | null
  /** The plain-language reason the backend wrote for the method; shown as it is. */
  reason: string | null
  keyValues: { label: string; value: string }[]
  shadow: SizingShadow[]
  /** Donor values as a labelled reference only -- never recommended values. */
  donorReference: { rop: number | null; maxStock: number | null; label: string } | null
  /** True only for a `similarity` row: the similar-materials list belongs to it alone. */
  showDonors: boolean
  /** The approval roles that may answer a criticality review (a backend policy setting). */
  reviewRoles: string[]
}

export interface Recommendation {
  id: string
  material: MaterialReference
  plantId: string
  circuit: Circuit
  criticality: Criticality
  /** Live API only: the material's own ZMM065 tier as the backend sent it
   * (CRITICAL / IMPACT / INSURANCE / NORMAL / OBSOLETE), upper-cased. `null` =
   * the material has no recorded tier. `undefined` = scenario fixture, which
   * only has the ordinal `criticality` above. Display this, not `criticality`,
   * wherever the user is asked to read a material's criticality. */
  criticalityTier?: string | null
  demandPattern: DemandPattern
  /** Live API only; absent on the scenario fixtures. */
  demandType?: RecommendationType
  /** Live API only: the backend's own `is_oar` flag -- the reliable OAR / stock-item test. `null` when the backend
   * did not say; absent on the scenario fixtures. Do not infer it from the demand pattern or the conversion block. */
  isOar?: boolean | null
  /** Live list rows only: the backend's verdict on moving this OAR material to Min-Max
   * ordering (see OarConversionInfo). `null` when it has none; absent off the live list. */
  conversionEligibility?: OarConversionInfo["conversionEligibility"]
  /** Live list rows only: the backend's confidence in an OAR recommendation. `null` for a row that has none
   * (only OAR recommendations carry one); absent off the live list. */
  confidence?: "Low" | "Medium" | "High" | null
  risk: RiskLevel
  status: RecommendationStatus
  /** Live API only: the backend's own status word (NOT_EVALUABLE, READY_FOR_REVIEW, DOWNGRADE_RECOMMENDED ...).
   * `status` above is its display reduction; decide anything that depends on the real state from this one. */
  rawStatus?: string
  /** Live API only: which sizing method made the numbers (`similarity` / `oar_statistic` / `oar_model`); null for a
   * stock item or a row stored before the methods existed (which was made by `similarity`). */
  sizingMethodUsed?: string | null
  /** Live API only: MAX_ABOVE_12M_USAGE, MODEL_DIVERGES_FROM_STATISTIC, CRITICALITY_REVIEW. */
  sizingReviewFlags?: string[]
  /** Live API only: CRITICALITY_REVIEW when a reviewer has to decide about the material's criticality. */
  sizingAction?: string | null
  /** Live API only: the reviewer's choice on a criticality review, once made. */
  criticalityReviewChoice?: CriticalityChoice | null
  /** Live API only: INSURANCE_MINIMUM when the recommended values came from a reviewer's choice, not from sizing. */
  valuesSource?: "SIZED" | "INSURANCE_MINIMUM" | null
  /** Live detail only: how the recommended values were sized, with its reason, key values and shadow comparison. */
  sizing?: SizingInfo
  current: StockParameters
  recommended: StockParameters
  /** Which of the stock figures above the backend really sent. `current` and `recommended` turn a missing figure
   * into 0, which a side-by-side comparison must not read as "set to 0 in SAP"; this says which were there. Filled
   * by the list mapper only. */
  present?: { current: Record<keyof StockParameters, boolean>; recommended: Record<keyof StockParameters, boolean> }
  /** mean daily consumption used to derive expected lead-time demand */
  avgDailyConsumption: number
  leadTimeDays: number
  leadTimeVarianceDays: number
  serviceLevelTarget: number
  /** Live-API only: which of the numeric fields below the backend sent no
   * value for. They still hold 0 so existing arithmetic keeps working, but 0
   * is not a real service level, lead time or consumption -- readers must show
   * "Not available", never the 0. */
  unavailable?: Array<"leadTime" | "serviceLevel" | "consumption">
  /** Backend-computed Z-factor for serviceLevelTarget (Phase 5's own
   * inventory.service_level.resolve() result), read verbatim. Only present
   * on live-API recommendations; when absent, callers fall back to the
   * client-side illustrative approximation (see utils/inventory-calc.ts). */
  zFactor?: number | null
  unitPrice: number
  /** ISO code unitPrice and workingCapitalImpact are in, from SAP (MBEW
   * WAERS) on live-API recommendations; `null` when SAP supplied none;
   * absent on the scenario fixtures, which are ZAR. Format with formatMoney. */
  currency?: string | null
  annualConsumption: number
  /** Unit price x (current ROP - recommended ROP), from the backend -- the Working Capital Impact card's rule.
   * Positive releases working capital (reorder point reduced), negative is additional investment. `null` when it
   * could not be calculated (blocked, no price, no reorder point): not 0, which would claim "no change". */
  workingCapitalImpact: number | null
  /** "ZAR" when `workingCapitalImpact` is stated in ZAR (a ZAR price, or NAD at 1:1); null when there is no figure
   * or the price's currency cannot be stated in ZAR. Format the figure with this, falling back to `currency`. */
  workingCapitalCurrency?: string | null
  /** A user asked to convert this NOT_ELIGIBLE OAR material to Min-Max ordering. `conversionEligibility` still
   * holds the rule's verdict: the two together say "the rule said no, and somebody asked anyway". */
  manuallyConverted?: boolean
  requestedBy?: string | null
  requestedAt?: string | null
  /** Why it was rejected: the comment of the newest REJECT in the approval ledger. Live rows with status Rejected. */
  rejectionReason?: string | null
  consumptionHistory: ConsumptionPoint[]
  factors: RecommendationFactor[]
  championChallenger: ChampionChallenger
  workflow: WorkflowStep[]
  oarColdStart?: OarColdStartGuidance
  /** Only present on live-API recommendations (see mapDetailToRecommendation
   * in services/i7-api.ts) -- absent for scenario/generated fixtures. */
  oarConversion?: OarConversionInfo
  /** How the recommended levels were worked out, as the backend names it (`credibility_blend`, `similarity_weighted`, ...).
   * Only present on live-API recommendations. */
  safetyStockMethod?: string | null
  generatedAt: string
  /** When this recommendation's row last changed (submit/hold/approve/reject
   * all update the existing row in place) -- the correct "waiting since"
   * anchor for pipeline/stuck-detection views. Only present on live-API
   * recommendations; scenario mode derives its own waiting time from
   * workflow-context state instead (see pipeline-workspace.tsx). */
  updatedAt?: string
  scenarioNote?: string
  /** Only present on live-API recommendations. */
  rationale?: RationaleInfo
  /** The approval role whose decision this recommendation is next waiting
   * on, or null once it has left the approval chain (approved/rejected/not
   * yet submitted). Derived server-side from status + chain_index + route
   * (see RecommendationSummary.route's docstring on the backend) -- only
   * present on live-API recommendations. */
  pendingRole?: string | null
  /** Index into `routeLength` of the role above -- "step chainIndex of
   * routeLength" for a pipeline progress indicator. Only present on
   * live-API recommendations. */
  chainIndex?: number
  /** Length of this recommendation's resolved approval route -- varies by
   * criticality tier/OAR routing, so never assume a fixed constant (see
   * RecommendationSummary.route's docstring). Only present on live-API
   * recommendations. */
  routeLength?: number
}
