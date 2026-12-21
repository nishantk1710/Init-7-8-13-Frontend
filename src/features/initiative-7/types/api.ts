// Part 21 — I07 frontend/backend integration.
//
// Types mirroring the real FastAPI response shapes verbatim (see the backend's
// app/schemas/i7/recommendations.py and app/schemas/i7/approvals.py). Every
// field here is read as-is from the wire, never recomputed -- these exist so
// the mapper in `services/i7-api.ts` has an exact, typed contract to convert
// from, not so the frontend has a second copy of the backend's own types.
//
// Decimal-typed backend fields (Pydantic `Decimal`) arrive as JSON STRINGS,
// not numbers -- confirmed against the live API ("0.000000", not 0). This is
// standard FastAPI/Pydantic Decimal-to-JSON behaviour (JSON has no exact
// decimal type, so Pydantic serializes as a string rather than a possibly
// lossy float). `ApiDecimal` documents this at every call site; the mapper
// in services/i7-api.ts converts via `toNumber()` for display only -- no
// arithmetic beyond formatting is performed on the result (see PART 21's
// architecture rule: the frontend must not recompute a business value).
export type ApiDecimal = string | number | null

export interface ApiStockParameters {
  safety_stock: ApiDecimal
  rop: ApiDecimal
  max_stock: ApiDecimal
}

export interface ApiConsumptionHistoryEntry {
  period: string
  quantity: ApiDecimal
}

export interface ApiDemandInfo {
  demand_class: string | null
  history_status: string | null
  model: string | null
  forecast_rate: ApiDecimal
  consumption_history: ApiConsumptionHistoryEntry[]
}

export interface ApiLeadTimeInfo {
  method: string | null
  days: ApiDecimal
  variance_days: ApiDecimal
}

export interface ApiCriticalityInfo {
  value: string | null
}

export interface ApiServiceLevelInfo {
  service_level: ApiDecimal
  z_factor: ApiDecimal
}

export interface ApiOarInfo {
  is_oar: boolean | null
  similarity_status: string | null
  estimate_status: string | null
  neighbour_count: number | null
  best_similarity: ApiDecimal
  confidence: string | null
  conversion_eligibility: string | null
  conversion_trigger: string | null
  conversion_detail: string | null
  demand_class: string | null
  consumption_count_12m: number | null
  /** The months `consumption_count_12m` was counted over (the field's name is historical). Optional
   * so an older backend that does not send it still works; absent or null means "not recorded". */
  consumption_count_months?: number | null
  consumption_count_threshold: number | null
  production_impact: boolean | null
  i13_hod_approved: boolean | null
}

export interface ApiRationaleInfo {
  text: string | null
  source: "AI_GENERATED" | "DETERMINISTIC_FALLBACK" | null
}

export interface ApiImpactInfo {
  status: string
  safety_stock_delta: ApiDecimal
  rop_delta: ApiDecimal
  max_stock_delta: ApiDecimal
}

export interface ApiGovernanceInfo {
  policy_id: string
  policy_version: number
  formula_version: string
  feature_run_id: number | null
  forecast_run_id: number | null
  inventory_run_id: number | null
  oar_run_id: number | null
}

/** How an OAR recommendation's reorder point and max stock were sized. `similarity` is the donor-material estimate;
 * `oar_statistic` and `oar_model` size from the material's own usage. */
export type ApiSizingMethod = "similarity" | "oar_statistic" | "oar_model"

export type ApiCriticalityChoice = "NORMAL" | "INSURANCE_MINIMUM"

/** `INSURANCE_MINIMUM` when the values came from a reviewer's choice rather than from sizing. */
export type ApiValuesSource = "SIZED" | "INSURANCE_MINIMUM"

/** The sizing columns every recommendation list row and detail carries (OAR rows; null or empty otherwise).
 * All optional on the wire: a backend that predates them sends none. */
export interface ApiSizingSummaryFields {
  sizing_method_used?: string | null
  /** MAX_ABOVE_12M_USAGE, MODEL_DIVERGES_FROM_STATISTIC, CRITICALITY_REVIEW. */
  sizing_review_flags?: string[]
  /** CRITICALITY_REVIEW when a reviewer has to decide about the material's criticality. */
  sizing_action?: string | null
  criticality_review_choice?: ApiCriticalityChoice | null
  values_source?: ApiValuesSource | null
}

export interface ApiCriticalityReviewDecision {
  choice: ApiCriticalityChoice
  decided_by: string
  /** ISO timestamp. */
  decided_at: string
  comment: string | null
}

export interface ApiSizingShadow {
  method: ApiSizingMethod
  status: string | null
  rop: ApiDecimal | null
  max_stock: ApiDecimal | null
  note: string | null
}

export interface ApiSizingInfo {
  method_requested: string
  method_used: string
  model_type: string | null
  model_version: string | null
  /** Every step down the fallback chain, in order. */
  fallback_chain: string[]
  history_tier: string | null
  demand_pattern: string | null
  lead_time_source: string | null
  review_flags: string[]
  action: string | null
  values_source: ApiValuesSource | null
  insurance_min_rop: number | null
  insurance_min_max: number | null
  criticality_review: ApiCriticalityReviewDecision | null
  /** The plain-language reason the backend wrote for this method; shown as it is. */
  reason: string | null
  key_values: { label: string; value: string }[]
  shadow: ApiSizingShadow[]
  /** Donor values shown only as a labelled reference, never as recommended values. */
  donor_reference: { rop: ApiDecimal | null; max_stock: ApiDecimal | null; label: string } | null
  /** True only for a `similarity` row: the similar-materials list belongs to it alone. */
  show_donors: boolean
  /** The approval roles that may answer a criticality review (a backend policy setting). Optional: older payloads omit it. */
  review_roles?: string[]
}

/** One row of GET /recommendations -- see RecommendationSummary.
 * `current`/`recommended`/`impact` were added so the list's Value/ROP change
 * columns can render a real delta without a per-row detail fetch -- the list
 * endpoint's own query already loads the full recommendation row, so these
 * add no extra backend cost. */
export interface ApiRecommendationSummary extends ApiSizingSummaryFields {
  recommendation_id: string
  material: string
  /** MAKT material description, joined server-side from i7_staged_material.
   * Null when MAKT has no row for the material. */
  description: string | null
  plant: string
  status: string
  is_oar: boolean | null
  /** OAR, DECLINING or NORMAL -- three groups that never overlap. */
  demand_type?: string
  demand_class: string | null
  criticality: string | null
  confidence: string | null
  /** ELIGIBLE / NOT_ELIGIBLE / UNKNOWN for an OAR row; absent from a backend that predates it. */
  conversion_eligibility?: string | null
  /** Phase 3 SUFFICIENT / COLD_START / NO_HISTORY; independent of the conversion verdict and of whether a
   * recommendation was made. Absent from a backend that predates it. */
  history_status?: string | null
  /** Why a NOT_EVALUABLE row has no recommended values (e.g. INSUFFICIENT_HISTORY); null when not blocked. */
  blocking_reason?: string | null
  generated_at: string
  updated_at: string
  chain_index: number
  route: string[]
  current: ApiStockParameters
  recommended: ApiStockParameters
  impact: ApiImpactInfo
  unit_price: ApiDecimal
  /** Value change: unit_price * (current_rop - recommended_rop), worked out by the backend. null: could not be
   * calculated (blocked, no price, no reorder point); absent: a backend that predates the field. Never 0 for those. */
  working_capital_impact?: ApiDecimal | null
  /** ISO code unit_price is in (SAP MBEW WAERS); null when SAP supplied none. */
  currency?: string | null
  /** "ZAR" when working_capital_impact is stated in ZAR (a ZAR price, or NAD at 1:1); null otherwise. */
  working_capital_currency?: string | null
  /** A user asked to convert this NOT_ELIGIBLE OAR material to Min-Max ordering. conversion_eligibility
   * still holds the rule's verdict. Absent from a backend that predates the field. */
  manually_converted?: boolean
  requested_by?: string | null
  requested_at?: string | null
  /** The comment of the newest REJECT in the approval ledger, on a REJECTED row. */
  rejection_reason?: string | null
}

export interface ApiRecommendationListResponse {
  items: ApiRecommendationSummary[]
  total: number
  page: number
  page_size: number
}

/** GET /recommendations/summary -- see RecommendationSummaryStats. Every
 * count/sum here is a portfolio-wide SQL aggregate, never paginated and
 * never recomputed client-side. */
export interface ApiStatusCount {
  status: string
  count: number
}

export interface ApiCriticalityCount {
  criticality: string | null
  count: number
}

export interface ApiCircuitCount {
  circuit: string | null
  count: number
}

export interface ApiRiskCount {
  risk: string
  count: number
}

export interface ApiPlantCount {
  plant: string
  count: number
}

/** GET /last-rebuilt: when the results the app shows were last rebuilt (UTC), or null when nothing is built. */
export interface ApiLastRebuilt {
  rebuilt_at: string | null
}

export interface ApiRecommendationSummaryStats {
  total: number
  by_status: ApiStatusCount[]
  by_criticality: ApiCriticalityCount[]
  by_circuit: ApiCircuitCount[]
  by_risk: ApiRiskCount[]
  by_plant: ApiPlantCount[]
  oar_count: number
  normal_count: number
  awaiting_approval_count: number
  ready_for_review_count: number
  /** The part of `ready_for_review_count` that proposes a change in SAP; absent on an older backend. */
  ready_for_review_actionable_count?: number
  not_evaluable_count: number
  /** Currency of every money figure here, when all priced materials share one. */
  currency?: string | null
  net_safety_stock_value_impact: ApiDecimal
  /** SUM(unit_price * (current_rop - recommended_rop)) -- the Overview's Working Capital Impact. */
  net_rop_value_impact?: ApiDecimal
  /** The currency `net_rop_value_impact` is stated in (ZAR: MBEW's price, ZAR and NAD at 1:1 only). */
  working_capital_currency?: string | null
  /** Material-plants the working-capital figure is over, and the ones of the same population left out. */
  working_capital_included_count?: number
  working_capital_excluded_count?: number
  /** Release Up (Overlap) only: material-plants counted twice in the amount. */
  working_capital_overlap_count?: number
  critical_stockout_risk_count: number
  /** Fast / Slow material-plants that could be judged -- the denominator of the stockout share. */
  stockout_risk_evaluated_count?: number
  /** Fast / Slow material-plants with no lead time or no stock on hand (Insufficient Data). */
  stockout_risk_insufficient_data_count?: number
  /** ISO date the consumption and bands were read as of; null when the usage has not been built. */
  stockout_risk_as_of?: string | null
  excess_inventory_candidates_count: number
  excess_inventory_opportunity: ApiDecimal
}

/** GET /recommendations/{id} -- see RecommendationDetail. */
export interface ApiRecommendationDetail extends ApiSizingSummaryFields {
  recommendation_id: string
  material: string
  /** MAKT material description -- see ApiRecommendationSummary.description. */
  description: string | null
  plant: string
  circuit: string | null
  unit_price: ApiDecimal
  working_capital_impact?: ApiDecimal | null
  currency?: string | null
  /** "ZAR" when working_capital_impact is stated in ZAR (a ZAR price, or NAD at 1:1); null otherwise. */
  working_capital_currency?: string | null
  /** A user asked to convert this NOT_ELIGIBLE OAR material to Min-Max ordering. conversion_eligibility
   * still holds the rule's verdict. Absent from a backend that predates the field. */
  manually_converted?: boolean
  requested_by?: string | null
  requested_at?: string | null
  /** The comment of the newest REJECT in the approval ledger, on a REJECTED row. */
  rejection_reason?: string | null
  current: ApiStockParameters
  recommended: ApiStockParameters
  demand: ApiDemandInfo
  lead_time: ApiLeadTimeInfo
  criticality: ApiCriticalityInfo
  service_level: ApiServiceLevelInfo
  oar: ApiOarInfo
  impact: ApiImpactInfo
  rationale: ApiRationaleInfo
  governance: ApiGovernanceInfo
  status: string
  blocking_reason: string | null
  /** How the recommended values were sized; present for an OAR row, null for a stock item, absent from a backend that
   * predates it. */
  sizing?: ApiSizingInfo | null
  safety_stock_method: string | null
  max_stock_strategy: string | null
  chain_index: number
  adjustment_count: number
  current_version: number
  generated_at: string
  updated_at: string
}

/** GET /recommendations/{id}/trace -- see RecommendationTrace. */
export interface ApiRecommendationTrace {
  recommendation_id: string
  status: string
  blocking_reason: string | null
  factors: string[]
  entries: { label: string; value: string }[]
}

/** GET /recommendations/{id}/forecast-history -- the champion model's real
 * rolling-origin predicted/actual pairs (i7_forecast_backtest_path, added
 * 2026-09-22). points is empty when no forecast run since the table shipped
 * has produced paths for this material-plant -- never fabricated. */
export interface ApiForecastHistoryPoint {
  forecast_period: string
  predicted: ApiDecimal
  actual: ApiDecimal
}

/** GET /v1/i7/forecast-vs-actual -- per month, the SUM of the champion models'
 * one-step-ahead predictions and of actual demand, across the material-plants
 * with a persisted backtest in the latest succeeded forecast run. */
export interface ApiForecastVsActualPoint {
  forecast_period: string
  predicted: ApiDecimal
  actual: ApiDecimal
  material_count: number
}

export interface ApiForecastVsActualResponse {
  materials_with_history_count: number
  materials_in_scope_count: number
  points: ApiForecastVsActualPoint[]
}

export interface ApiForecastHistoryResponse {
  sap_material_number: string
  sap_plant_code: string
  model_name: string | null
  points: ApiForecastHistoryPoint[]
}

export interface ApiSimilarMaterial {
  rank: number
  material: string
  plant: string
  description: string | null
  similarity: ApiDecimal | null
  criticality: string | null
  history_months: number | null
  /** I07's own calculation for the neighbour (what fed the estimate). */
  safety_stock: number | null
  rop: number | null
  max_stock: number | null
  /** What SAP holds for the neighbour now (MARC). Absent from a backend that predates it. */
  current_rop?: ApiDecimal
  current_safety_stock?: ApiDecimal
  current_max_stock?: ApiDecimal
  contributed: boolean
}

/** A similar material a user removed for this material (app/schemas/i7/recommendations.py). */
export interface ApiExcludedSimilarMaterial {
  material: string
  plant: string
  description: string | null
  /** The score it had when it was removed. */
  similarity: ApiDecimal | null
  rank: number | null
  reason: string | null
  excluded_by: string
  excluded_at: string | null
}

export interface ApiSimilarMaterialsResponse {
  sap_material_number: string
  sap_plant_code: string
  neighbours: ApiSimilarMaterial[]
  /** Absent from a backend that predates removing similar materials. */
  excluded?: ApiExcludedSimilarMaterial[]
  can_edit?: boolean
  edit_blocked_reason?: string | null
  minimum_neighbours?: number | null
}

/** POST .../similar-materials/exclusions (and /restore): the recommendation after the change. */
export interface ApiSimilarMaterialsChangeResponse {
  recommendation_id: string
  status: string
  current_version: number
  oar_estimate_status: string | null
  oar_neighbour_count: number | null
  recommended_safety_stock: ApiDecimal | null
  recommended_rop: ApiDecimal | null
  recommended_max_stock: ApiDecimal | null
  similar_materials: ApiSimilarMaterialsResponse
}

// --- Approvals --------------------------------------------------------

/** Matches app.initiatives.i7.recommendations.types.ApprovalRole exactly --
 * a raw string value the backend enum serializes to. Kept as a plain string
 * union (not re-deriving business meaning) since the frontend never decides
 * which role applies -- it only submits the role the acting user picked. */
export type ApiApprovalRole =
  | "End User"
  | "Engineering Manager"
  | "Commercial Manager"
  | "Warehouse Supervisor"
  | "Inventory Controller"
  | "Commercial Head"
  | "Engineering Head"
  | "Plant Head"

export type ApiApprovalAction =
  | "APPROVE"
  | "REJECT"
  | "SEND_BACK"
  | "ADJUST"
  | "HOLD"
  | "RELEASE_HOLD"

/** What an ADJUST puts in place of the recommended values: whole numbers. The reorder point and the maximum
 * are always sent and must satisfy ROP <= max. `new_safety_stock` is sent only when the recommendation carries a
 * safety stock (then safety stock <= ROP <= max); left out, the backend keeps the recommended safety stock as it is
 * and never writes 0. The backend checks them again and refuses a bad set (HTTP 409). */
export interface ApiAdjustedValues {
  new_rop: number
  new_safety_stock?: number
  new_max_stock: number
}

export interface ApiWorkflowStateResponse {
  recommendation_id: string
  status: string
  pending_role: string | null
  route: string[]
  chain_index: number
  adjustment_count: number
  current_version: number
}

/** POST /recommendations/{id}/criticality-review. The comment is required. */
export interface ApiCriticalityReviewRequest {
  actor_role: ApiApprovalRole
  choice: ApiCriticalityChoice
  comment: string
}

export interface ApiCriticalityReviewResponse {
  recommendation_id: string
  status: string
  choice: ApiCriticalityChoice
  decided_by: string
  decided_at: string
}

/** GET /sizing-method (Admin only): the sizing configuration in force. */
export interface ApiSizingMethodInfo {
  method: ApiSizingMethod
  model_type: string
  shadow: boolean
  lightgbm_enabled: boolean
  donor_fallback_enabled: boolean
  order_cycle_months: number
  insurance_min_rop: number
  insurance_min_max: number
}

/** One material-plant whose reviewer said "not a production stopper": its criticality is to be changed to Normal in
 * SAP by the inventory team. */
export interface ApiCriticalityDowngradeItem {
  recommendation_id: string
  material: string
  plant: string
  description: string | null
  current_criticality: string | null
  recommended_criticality: "NORMAL"
  decided_by: string
  decided_at: string
  comment: string | null
  history_tier: string | null
  window_months: number | null
  issue_events: number | null
}

export interface ApiCriticalityDowngradeList {
  /** When the last pipeline run rebuilt the results behind this list (ISO). The list is what that run saw, not live SAP. */
  as_of?: string | null
  items: ApiCriticalityDowngradeItem[]
  total: number
  page: number
  page_size: number
}

export interface ApiApprovalHistoryEntry {
  recommendation_id: string
  recommendation_version: number
  actor_id: string
  /** The actor's display name from the backend's user directory; null until that person has signed in. */
  actor_name?: string | null
  actor_role: string
  action: string
  previous_status: string
  new_status: string
  comment: string | null
  timestamp: string
}

export interface ApiApprovalHistoryResponse {
  recommendation_id: string
  items: ApiApprovalHistoryEntry[]
}

// --- Adoption tracking (FR-9) --------------------------------------------
//
// GET /v1/i7/recommendations/adoption -- portfolio-wide, and GET
// /v1/i7/recommendations/{id}/adoption -- one recommendation. Both read the
// same read-only SAP change-document reconciliation (see
// app/api/i7/adoption.py); status is exactly ADOPTED / PARTIALLY_ADOPTED /
// NOT_ADOPTED / UNKNOWN, never collapsed the way mapStatus() collapses it
// elsewhere in this file -- adoption tracking is the one place those three
// distinct backend values are shown as themselves.

/** One field an adoption check looked at: what was approved, what SAP held
 * before and holds now, and when it changed. */
export interface ApiAdoptionFieldRow {
  key: string
  label: string
  expected: string | null
  before: string | null
  now: string | null
  /** ISO date (YYYY-MM-DD) of the latest change. */
  changed_on: string | null
  /** HH:MM, null when the extract carried no usable time. */
  changed_time: string | null
  /** Whole days from approval (else the recommendation date) to the change. */
  days_after: number | null
  /** null when SAP recorded nothing about this field. */
  matched: boolean | null
  /** Not the approved value, but moved from `before` in the recommended direction (partial). Absent from an older
   * backend. */
  toward?: boolean | null
  /** "up" / "down": which way the recommendation asked the field to move; null for no move asked. */
  direction?: "up" | "down" | null
}

/** A reorder point and max stock, each with its Value change: unit_price * (SAP at generation - value). Positive
 * releases working capital, negative ties more up; null means it could not be worked out, never 0. */
export interface ApiAdoptionValueSet {
  rop: ApiDecimal | null
  max_stock: ApiDecimal | null
  rop_value_change: ApiDecimal | null
  max_stock_value_change: ApiDecimal | null
}

/** The values behind an adoption check. system_recommended and sap_now are kept apart on purpose. */
export interface ApiAdoptionValues {
  unit_price: ApiDecimal | null
  /** "ZAR" when the value changes are stated in ZAR; null otherwise. */
  currency: string | null
  /** SAP when the recommendation was generated -- what every value change is measured from. */
  before: ApiAdoptionValueSet
  /** What the pipeline generated, before any approver adjustment. */
  system_recommended: ApiAdoptionValueSet
  /** What was handed to SAP: the adoption target. Differs from system_recommended only when adjusted. */
  approved: ApiAdoptionValueSet
  adjusted: boolean
  /** SAP's MARC now; null before the hand-over or with no MARC row. */
  sap_now: ApiAdoptionValueSet | null
}

export interface ApiAdoptionListItem {
  recommendation_id: string
  sap_material_number: string
  sap_plant_code: string
  /** The material's short text (MAKT); null when staging has none. */
  description?: string | null
  /** STOCK_ITEM, OAR_TO_STOCK or STOCK_TO_OAR; absent from an older backend. */
  recommendation_type?: string
  status: string
  is_conversion_adoption: boolean
  detail: string
  check_type?: string
  fields?: ApiAdoptionFieldRow[]
  approved_on?: string | null
  window_ends_on?: string | null
  window_open?: boolean
  /** UNKNOWN while the tracking window is still open -- waiting for SAP. */
  pending?: boolean
  first_partial_on?: string | null
  adopted_on?: string | null
  already_satisfied?: boolean
  /** Recommended and SAP-adopted values with their Value change; absent from an older backend. */
  values?: ApiAdoptionValues | null
}

export interface ApiAdoptionListResponse {
  items: ApiAdoptionListItem[]
  total: number
  page: number
  page_size: number
}

export interface ApiAdoptionStatusCount {
  status: string
  count: number
}

/** GET /v1/i7/recommendations/adoption/summary -- real COUNT/GROUP BY over
 * i7_sap_adoption, the persisted recommendation ledger, not a live
 * re-evaluation. Only reflects recommendations someone has actually viewed
 * through the adoption endpoints so far -- grows as more of the portfolio
 * is evaluated, never a claim about the whole portfolio on day one. */
export interface ApiAdoptionSummary {
  total_evaluated: number
  by_status: ApiAdoptionStatusCount[]
  adopted_count: number
  partially_adopted_count: number
  not_adopted_count: number
  /** Pending: approved by every role and handed to SAP, with no SAP result yet. */
  unknown_count: number
  /** Not reviewed: nobody has reviewed it yet (Pending Review). Absent from an older backend. */
  not_reviewed_count?: number
  adoption_rate_percentage: number | null
  /** What the Adopted card counts: `adopted_count` unless the Calculation page changed it. Absent from a
   * backend that predates editable calculations. */
  counted_as_adopted?: number | null
}

export interface ApiAdoptionResponse {
  recommendation_id: string
  status: string
  expected: Record<string, string>
  observed: Record<string, string>
  matched_fields: string[]
  mismatched_fields: string[]
  detail: string
  check_type?: string
  fields?: ApiAdoptionFieldRow[]
  approved_on?: string | null
  window_ends_on?: string | null
  window_open?: boolean
  pending?: boolean
  is_conversion_adoption: boolean
}

export interface ApiErrorBody {
  error: {
    code: string
    message: string
    details: Record<string, unknown>
  }
}

// --- Quarterly Deep-Dive Report (Step 9) ---------------------------------
//
// Mirrors app/schemas/i7/reports.py verbatim. `AvailabilityStatus` is the
// one recurring discipline across every section below: a metric that can be
// genuinely unavailable always carries an explicit status string alongside
// its value -- never a bare 0/false/null with no accompanying explanation.
// The frontend must render each status distinctly (see AvailabilityValue).

export type ApiGenerationStatus = "PENDING" | "RUNNING" | "COMPLETED" | "FAILED"

export type ApiAvailabilityStatus =
  | "AVAILABLE"
  | "NOT_AVAILABLE"
  | "NOT_CONFIGURED"
  | "UNKNOWN"
  | "NOT_EVALUABLE"

export interface ApiQuarterlyReportListItem {
  report_id: number
  quarter: string
  status: ApiGenerationStatus
  report_version: string
  generated_at: string
  period_start: string
  period_end: string
}

export interface ApiQuarterlyReportListResponse {
  items: ApiQuarterlyReportListItem[]
  total: number
}

/** One report quarter, as GET /reports/quarterly/periods returns it (app/schemas/i7/reports.py QuarterPeriod). */
export interface ApiQuarterPeriod {
  quarter: string
  period_start: string
  period_end: string
  closed: boolean
}

/** GET /reports/quarterly/periods: the quarters on the backend's pipeline cycle (built from its quarterly run
 * settings), newest first. The UI never computes a quarter itself. */
export interface ApiQuarterPeriodsResponse {
  current: string
  latest_closed: string
  items: ApiQuarterPeriod[]
}

export interface ApiGenerationStatusResponse {
  quarter: string
  status: ApiGenerationStatus
  report_id: number | null
  generated_at: string | null
  error: string | null
}

export interface ApiReportMetadata {
  quarter: string
  period_start: string
  period_end: string
  generated_at: string
  report_version: string
  feature_run_id: number | null
  forecast_run_id: number | null
  inventory_run_id: number | null
  oar_run_id: number | null
}

export interface ApiExecutiveSummary {
  total_material_plants: number
  classified_percentage: ApiDecimal
  total_recommendations: number
  ready_for_review_count: number
  pending_approval_count: number
  pending_approval_percentage: ApiDecimal
  not_evaluable_count: number
  oar_count: number
  approval_ledger_entries: number
}

/** One mockup-facing KPI (stockout-risk severity, excess-inventory
 * candidates, working-capital impact, a stockout-risk trend) that has no
 * defined business rule or computation anywhere in I07 today -- confirmed by
 * a full backend source-tree audit, not merely unimplemented on this page.
 * `status` is always `NOT_CONFIGURED`; `reason` explains the gap factually
 * so a reader sees why, never a fabricated number standing in for it. */
export interface ApiUndefinedManagementMetric {
  status: ApiAvailabilityStatus
  reason: string
}

export interface ApiManagementSummary {
  critical_stockout_risk: ApiUndefinedManagementMetric
  excess_inventory_candidates: ApiUndefinedManagementMetric
  working_capital_impact: ApiUndefinedManagementMetric
  stockout_risk_distribution: ApiUndefinedManagementMetric
  stockout_risk_trend: ApiUndefinedManagementMetric
}

export interface ApiHistoryStatusCount {
  history_status: string
  count: number
}

export interface ApiScopeAndDataQuality {
  total_records: number
  classified_count: number
  classified_percentage: ApiDecimal
  unclassified_count: number
  unclassified_percentage: ApiDecimal
  history_status_breakdown: ApiHistoryStatusCount[]
  criticality_populated_count: number
  criticality_populated_percentage: ApiDecimal
  lead_time_populated_count: number
  lead_time_populated_percentage: ApiDecimal
}

export interface ApiDemandClassCount {
  demand_class: string
  count: number
  percentage: ApiDecimal
}

export interface ApiDemandClassification {
  total: number
  by_class: ApiDemandClassCount[]
}

export interface ApiForecastAccuracyMetric {
  status: ApiAvailabilityStatus
  value: ApiDecimal
  populated_count: number
  total_count: number
}

export interface ApiChampionChallengerCounts {
  champion_count: number
  challenger_count: number
  baseline_count: number
}

export interface ApiForecastingSection {
  total_forecasts: number
  mean_absolute_error: ApiForecastAccuracyMetric
  pinball_loss: ApiForecastAccuracyMetric
  bias_percentage: ApiForecastAccuracyMetric
  fill_rate: ApiForecastAccuracyMetric
  holding_cost: ApiForecastAccuracyMetric
  champion_challenger: ApiChampionChallengerCounts
  mape_status: ApiAvailabilityStatus
}

export interface ApiPopulationCount {
  populated_count: number
  missing_count: number
  total_count: number
  percentage_populated: ApiDecimal
}

export interface ApiSafetyStockSection {
  current: ApiPopulationCount
  recommended: ApiPopulationCount
  both_available_count: number
  mean_delta: ApiDecimal
  service_level_status: ApiAvailabilityStatus
}

export interface ApiReorderPointSection {
  current: ApiPopulationCount
  recommended: ApiPopulationCount
  both_available_count: number
  mean_delta: ApiDecimal
  /** Disclosure, not a computed metric: for SMOOTH/ERRATIC materials I07
   * reuses the current MARC value as-is rather than calculating a new one
   * (a 2026-09-22 product decision), so "Recommended" equals "Current" by
   * construction for that subset -- Mean Delta above is not independent
   * validation for those rows. */
  current_sap_value_reused_note: string
}

export interface ApiMaxStockSection {
  current: ApiPopulationCount
  recommended: ApiPopulationCount
  both_available_count: number
  mean_delta: ApiDecimal
  strategy_labeled_count: number
  strategy_production_resolved_count: number
  strategy_unresolved_fixture_count: number
  strategy_policy_status: ApiAvailabilityStatus
  /** Same disclosure as ApiReorderPointSection.current_sap_value_reused_note. */
  current_sap_value_reused_note: string
}

export interface ApiConversionEligibilityCount {
  conversion_eligibility: string | null
  count: number
}

export interface ApiOarSection {
  is_oar_true_count: number
  is_oar_false_count: number
  is_oar_null_count: number
  conversion_eligibility_breakdown: ApiConversionEligibilityCount[]
}

/** One ZMM065 tier's count -- the exact tier string verbatim (CRITICAL/
 * IMPACT/INSURANCE/NORMAL/OBSOLETE), never collapsed into an invented A/B/C
 * bucket (no such grouping exists in policy or code). `null` groups rows
 * where `criticality` itself is NULL -- the large majority on this extract. */
export interface ApiCriticalityTierCount {
  criticality: string | null
  count: number
}

/** Real distribution of `i7_recommendation.criticality` for rows generated
 * in this quarter -- the same quarter-scoped row set every other section in
 * this report reads, not the portfolio-wide (all-time) `/recommendations/
 * summary` distribution. */
export interface ApiMaterialCriticalitySection {
  total: number
  by_tier: ApiCriticalityTierCount[]
  populated_count: number
  populated_percentage: ApiDecimal
}

export interface ApiRecommendationStatusCount {
  status: string
  count: number
}

export interface ApiRecommendationsSection {
  total: number
  by_status: ApiRecommendationStatusCount[]
}

export interface ApiApprovalSection {
  ledger_entry_count: number
  distinct_recommendations_in_approval: number
  pending_count: number
  approved_count: number
  rejected_count: number
}

/** One row of Section 12 -- "Current/I11 Baseline vs I07 Recommendation".
 * Per the 2026-09-21 product correction, the baseline is I07's own
 * already-persisted current-state columns (current_safety_stock/current_rop/
 * current_max_stock) and MARC-PLIFZ lead time, standing in for I11 because no
 * separate I11 dataset or working I11LeadTimeProvider exists yet. Always
 * exactly 4 rows (Safety Stock, ROP, Max Stock, Lead Time), even when a row's
 * availability_status is NOT_AVAILABLE -- never dropped. */
export interface ApiBaselineComparisonRow {
  metric: string
  baseline_value: ApiDecimal
  recommendation_value: ApiDecimal
  delta: ApiDecimal
  delta_percentage: ApiDecimal
  both_available_count: number
  baseline_missing_count: number
  recommendation_missing_count: number
  not_evaluable_count: number
  availability_status: ApiAvailabilityStatus
  /** `true` only for the Lead Time row: baseline and I07-recommendation are
   * the SAME persisted column (MARC-PLIFZ), because I07 has no separately-
   * calculated lead time to compare against. A `true` row's delta/delta_
   * percentage are non-informative by construction -- agreement with itself,
   * not independent validation -- and must be disclosed as such. */
  self_referential: boolean
}

export interface ApiBaselineComparisonSection {
  baseline_lead_time_source: string
  i07_lead_time_source: string | null
  rows: ApiBaselineComparisonRow[]
}

export interface ApiSapAdoptionSection {
  status: ApiAvailabilityStatus
  reason: string
}

export interface ApiLimitationsSection {
  items: string[]
}

/** Why a calendar month of source data can or cannot be reported
 * (app/schemas/i7/reports.py::SourceMonthStatus). */
export type ApiSourceMonthStatus = "AVAILABLE" | "NO_ACTIVITY" | "NOT_COVERED" | "NO_SOURCE_DATA"

/** One calendar month of the report's period, read from the staged SAP consumption. The counts are
 * `null` -- never 0 -- unless the month is AVAILABLE or a confirmed NO_ACTIVITY (0). */
export interface ApiSourceActivityMonth {
  month: string
  status: ApiSourceMonthStatus
  material_plants_with_movements: number | null
  material_plants_with_demand: number | null
  materials_with_movements: number | null
  issue_transactions: number | null
  reversal_transactions: number | null
}

export interface ApiSourceActivityTotals {
  material_plants_with_movements: number
  material_plants_with_demand_in_any_month: number
  materials_with_movements: number
  issue_transactions: number
  reversal_transactions: number
  months_available: number
  months_no_activity: number
  months_not_covered: number
}

/** Consumption by the month it happened in, independent of when I07 generated its outputs
 * (report version 1.1). Absent on a report stored before then. */
export interface ApiSourceActivitySection {
  months: ApiSourceActivityMonth[]
  totals: ApiSourceActivityTotals
  staged_data_first_month: string | null
  staged_data_last_month: string | null
  quantity_status: ApiAvailabilityStatus
  quantity_note: string
  latest_recommendation_generated_at: string | null
  recommendations_generated_in_period: number
  output_note: string
}

// --- Quarter management view (report version 1.2) -------------------------------------------------
//
// Mirrors app/schemas/i7/reports.py::QuarterManagement. Everything on the management page -- the cards, the
// monthly activity table, the Overview's charts, the data coverage -- is read from here, so the page, the PDF
// and the Excel export show one set of figures. Decimals arrive as strings; `null` is "not available", never 0.

/** What kind of figure a number is. They are never mixed under one label. */
export type ApiMetricKind = "EVENT" | "STATUS_AS_OF" | "MEASUREMENT" | "AGGREGATE"

export interface ApiPeriodMonth {
  /** First day of the month, ISO. */
  month: string
  label: string
  state: "ended" | "in_progress" | "not_started"
  has_consumption_data: boolean
  usable: boolean
}

export interface ApiPeriodInfo {
  status: "COMPLETE" | "IN_PROGRESS"
  cutoff: string
  months: ApiPeriodMonth[]
  note: string
}

export interface ApiActivityRow {
  key: string
  label: string
  unit: string
  kind: ApiMetricKind
  /** One per month of the period. `null` = not available for that month (not started, not covered, not tracked). */
  months: (number | string | null)[]
  quarter_total: number | string | null
  status: ApiAvailabilityStatus
  /** Whether the months add up to the same figure counted over the whole period in one query. */
  reconciles: boolean | null
  note: string | null
}

export interface ApiMonthlyActivity {
  months: ApiPeriodMonth[]
  rows: ApiActivityRow[]
}

export interface ApiKpiCard {
  key: string
  title: string
  unit: string
  value: ApiDecimal
  status: ApiAvailabilityStatus
  explanation: string
  kind: ApiMetricKind
  measured_on: string | null
  period_label: string
  denominator: number | null
  denominator_label: string | null
  /** `current_calculation` (worked out when the report was generated) or `snapshot` (a saved month-end). */
  basis: string
  unavailable_reason: string | null
  note: string | null
}

export interface ApiStockoutPosition {
  at_risk: number
  evaluated: number
  insufficient_data: number
  as_of: string | null
  /** Built too long before the period to speak for it: kept for the record, not shown as the period's position. */
  stale: boolean
  stale_note: string | null
}

export interface ApiPositionFigures {
  population: number
  stockout: ApiStockoutPosition
  excess_count: number
  excess_opportunity: ApiDecimal
  net_rop_value_impact: ApiDecimal
  /** Material-plants the working-capital impact includes. */
  priced_count: number
  currency: string | null
  /** Currency of `net_rop_value_impact` (ZAR); absent in snapshots saved before it existed. */
  working_capital_currency?: string | null
  /** Material-plants of the population left out of `net_rop_value_impact`. */
  working_capital_excluded_count?: number
  // Stock held, in ZAR, over the same population. Absent (or null) on a report or snapshot made before they existed;
  // null is "not measured", never 0.
  inventory_value?: ApiDecimal
  inventory_priced_count?: number
  safety_stock_value?: ApiDecimal
  safety_stock_priced_count?: number
  below_reorder_count?: number | null
  /** How many material-plants `below_reorder_count` is out of. */
  below_reorder_judged?: number
  /** When the stock on hand behind the three figures above was loaded. */
  inventory_stock_as_of?: string | null
  /** Why those figures are null: no stock load, or one too far from the cutoff. */
  inventory_unavailable_reason?: string | null
  /** The newest recommendation in the population: the date of the SAP values stored on the recommendations. */
  recommendation_reference_date?: string | null
}

export interface ApiPlantPosition {
  /** One SAP plant code; `null` is every plant. */
  plant: string | null
  figures: ApiPositionFigures
}

export interface ApiStatusCount {
  status: string
  count: number
  percentage: ApiDecimal
}

export interface ApiStatusDistribution {
  kind: ApiMetricKind
  basis: string
  measured_on: string
  total: number
  rows: ApiStatusCount[]
}

export interface ApiForecastActualMonth {
  month: string
  forecast: ApiDecimal
  actual: ApiDecimal
  material_count: number
}

export interface ApiForecastActualSection {
  status: ApiAvailabilityStatus
  months: ApiForecastActualMonth[]
  forecast_total: ApiDecimal
  actual_total: ApiDecimal
  accuracy: { observations: number; mean_absolute_error: ApiDecimal; bias_percentage: ApiDecimal } | null
  forecast_run_id: number | null
  note: string
}

export interface ApiAdoptionQuarter {
  status: ApiAvailabilityStatus
  confirmed_adoptions: number | null
  pending_approvals: number
  reason: string
  /** Recommendations with a change to adopt; the four counts below add up to it. Absent on an older backend. */
  tracked?: number | null
  adopted?: number | null
  partially_adopted?: number | null
  not_adopted?: number | null
  /** No SAP change evidence yet, whether or not the recommendation was approved. Not "awaiting approval". */
  pending?: number | null
  /** A share between 0 and 1 by the Overview's adoption-rate formula; null until some recommendation has SAP evidence. */
  adoption_rate?: ApiDecimal
  /** Where the period's recommendations stand in the approval chain; separate from SAP adoption. */
  stages?: ApiWorkflowStages | null
}

export interface ApiWorkflowStages {
  total: number
  not_submitted: number
  awaiting_approval: number
  adjusted_in_chain: number
  approved_awaiting_sap: number
  implemented_in_sap: number
  rejected_or_sent_back: number
  other: number
}

export interface ApiMonthCoverage {
  month: string
  label: string
  consumption_status: ApiSourceMonthStatus
  recommendations_generated: number
}

/** One source the figures rest on, with a plain status and the reason when it is not Available. */
export interface ApiCoverageItem {
  key: string
  label: string
  value: string | null
  /** `Available`, `Stale`, `Not available`, `Not covered` or `Insufficient history`. */
  status: string
  detail: string | null
}

export interface ApiDataCoverage {
  latest_consumption_date: string | null
  latest_consumption_month: string | null
  latest_stock_loaded_at: string | null
  stockout_usage_as_of: string | null
  months: ApiMonthCoverage[]
  eligible_recommendations: number
  eligible_material_plants: number
  /** `current_calculation` or `snapshot`. */
  basis: string
  warnings: string[]
  /** Each source with a status and why, worked out by the backend. Absent on a report made before they existed. */
  items?: ApiCoverageItem[]
}

/** One month of the trend, from its saved snapshot. `null` is "not measured", never 0. */
export interface ApiTrendMonth {
  month: string
  label: string
  /** `MISSING` (no snapshot was captured), `OPEN` (a rolling reading of a month still running) or `FINAL`. */
  state: "MISSING" | "OPEN" | "FINAL"
  measured_on: string | null
  month_end_valid: boolean
  /** The stockout reading is current enough for this month; when false the stockout fields are null. */
  stockout_valid: boolean
  population: number | null
  stockout_at_risk: number | null
  stockout_evaluated: number | null
  stockout_insufficient: number | null
  excess_count: number | null
  excess_opportunity: ApiDecimal
  /** The estimated working-capital impact on the measurement date -- an estimate, not a realised saving. */
  net_rop_value_impact: ApiDecimal
  /** How that estimate moved since the previous month; null unless both months have one, made the same way. */
  net_rop_change_from_previous: ApiDecimal
  currency: string | null
  /** Stock held in ZAR as measured with that snapshot; null for a snapshot taken before it was captured. */
  inventory_value?: ApiDecimal
  safety_stock_value?: ApiDecimal
  below_reorder_count?: number | null
  revision: number | null
  calc_version: string | null
  note: string | null
}

export interface ApiStockLevelMean {
  key: string
  label: string
  /** How the figure is aggregated: `mean` over the records that have both values. */
  aggregation: string
  records: number
  current: ApiDecimal
  recommended: ApiDecimal
}

/** The quarter-end position: the last month's snapshot, only when valid -- never an earlier month relabelled. */
export interface ApiQuarterEnd {
  status: ApiAvailabilityStatus
  month: string
  label: string
  snapshot_state: string
  measured_on: string | null
  reason: string | null
  population: number | null
  stock_levels: ApiStockLevelMean[]
  latest_available_month: string | null
  latest_available_label: string | null
  latest_available_measured_on: string | null
}

export interface ApiQuarterTrends {
  months: ApiTrendMonth[]
  quarter_end: ApiQuarterEnd
  notes: string[]
}

/** One month of the performance trends. `null` is "no figure for this month", never 0. */
export interface ApiPerformanceMonth {
  month: string
  label: string
  /** `ended`, `in_progress` or `not_started`. */
  state: string
  /** Recommendation records generated in the month (runs, not materials). */
  records_generated: number | null
  /** Distinct material-plants with a recommendation generated in the month. */
  material_plants_generated: number | null
  /** Approval events from the dated approval history, counted in the month they happened. */
  submitted: number | null
  approved: number | null
  rejected: number | null
  sent_back: number | null
  /** `MONTH_END` (a final snapshot valid for the month's end), `ROLLING` (kept out of the trend) or `MISSING`. */
  excess_state: "MONTH_END" | "ROLLING" | "MISSING"
  excess_count: number | null
  excess_opportunity: ApiDecimal
  currency: string | null
}

export interface ApiPerformanceTrends {
  months: ApiPerformanceMonth[]
  recommendation_history_from: string | null
  approval_history_from: string | null
  notes: string[]
}

export interface ApiQuarterManagement {
  period: ApiPeriodInfo
  monthly_activity: ApiMonthlyActivity
  kpis: ApiKpiCard[]
  position: ApiPositionFigures
  plant_positions: ApiPlantPosition[]
  status_distribution: ApiStatusDistribution
  forecast_actual: ApiForecastActualSection
  adoption: ApiAdoptionQuarter
  data_coverage: ApiDataCoverage
  /** Monthly figures from saved snapshots and the quarter-end position. Absent on a report made before snapshots. */
  trends?: ApiQuarterTrends | null
  /** `snapshot` when `position` / `plant_positions` are the valid quarter-end snapshot's, else `current_calculation`. */
  position_basis?: string
  /** The last months' recommendation, approval and excess trends. Absent on a report made before they existed. */
  performance?: ApiPerformanceTrends | null
  definitions: string[]
}

/** GET /v1/i7/reports/quarterly/{quarter} -- the full 14-section report body,
 * mirroring app/schemas/i7/reports.py::QuarterlyReport field-for-field. */
export interface ApiQuarterlyReport {
  metadata: ApiReportMetadata
  executive_summary: ApiExecutiveSummary
  management_summary: ApiManagementSummary
  scope_and_data_quality: ApiScopeAndDataQuality
  demand_classification: ApiDemandClassification
  forecasting: ApiForecastingSection
  safety_stock: ApiSafetyStockSection
  reorder_point: ApiReorderPointSection
  max_stock: ApiMaxStockSection
  material_criticality: ApiMaterialCriticalitySection
  oar: ApiOarSection
  recommendations: ApiRecommendationsSection
  approval: ApiApprovalSection
  baseline_comparison: ApiBaselineComparisonSection
  sap_adoption: ApiSapAdoptionSection
  limitations: ApiLimitationsSection
  /** Report version 1.1 and later; absent on an older stored report. */
  source_activity?: ApiSourceActivitySection | null
  /** Report version 1.2 and later; absent on an older stored report, which the page offers to regenerate. */
  management?: ApiQuarterManagement | null
}

/** GET /v1/i7/approval-events -- the approval ledger across every
 *  recommendation, newest first (app/api/i7/approval_events.py). */
export interface ApiApprovalEventsResponse {
  items: ApiApprovalHistoryEntry[]
  /** The whole filtered population, not the length of `items`. */
  total: number
  limit: number
  offset: number
}
