/**
 * Typed client for the Initiative 13 backend — `/api/i13/*`.
 *
 * Moved here from `features/initiative-13/api/client.ts` so it sits beside
 * `lib/api/i8.ts` and `lib/api/assistant.ts`: one place per backend prefix, none
 * of them inside a feature folder. The old location already imported
 * `lib/api/assistant`, and an I08 route already imports an I13 component, so the
 * feature-folder boundary was not holding in either direction.
 *
 * ## Three things to know before wiring a screen to this
 *
 * **1. This API is snake_case; `/api/i8` and `/api/assistant` are not.** Most of
 * `/api/i13/*` serves `stock_on_hand`, not `stockOnHand` — so every field is
 * mapped by hand below. The two WS7 routes under this prefix
 * (`/consumption-plans`, `/quantity-suggestion/compute`) are the exception: they
 * use pydantic's camel alias generator, so they are read straight through. Do
 * not add a mapper for those.
 *
 * **2. A status the backend adds must not break a table.** Every union is read
 * through `oneOf(value, ALLOWED, fallback)`. These fields feed
 * `Record<Union, Tone>` lookups in the components, and an unguarded cast puts an
 * unrecognised string straight into one.
 *
 * **3. Unknown is not zero.** `toNumber` keeps `undefined` as `undefined`;
 * `toCount` defaults to 0 and is only for counts. On an acquired-vs-plan
 * variance the difference decides whether a row reads "nothing was received" or
 * "nobody recorded what was received", and those are different findings.
 *
 * Base URL comes from `NEXT_PUBLIC_API_BASE_URL` — see `client.ts`.
 */

import { listJustifications } from "@/lib/api/assistant"
import { apiFetch, apiFetchList, apiPost, apiPostForm, type ApiList } from "@/lib/api/client"
import { oneOf, toCount, toNumber } from "@/lib/api/format"
import {
  ACQUIRED_VS_PLAN_STATUSES,
  ACT_EXCEPTION_STATUSES,
  ACT_EXCEPTION_TYPES,
  AGING_BANDS,
  ATTRIBUTION_STATUSES,
  ISSUE_MATCHES,
  LEDGER_UTILISATION_STATUSES,
  LINKAGE_STATUSES,
  MATERIAL_SCOPES,
  PLAN_VS_ISSUED_SOURCES,
  PLAN_VS_ISSUED_STATUSES,
  PROCUREMENT_STATUSES,
  ROUTING_STATUSES,
  OWNER_SOURCES,
  type ActException,
  type ActExceptionDetail,
  type ActExceptionEvent,
  type ActExceptionFeedEvent,
  type ActExceptionType,
  type ConsumptionAttribution,
  type ConsumptionPlan,
  type CrossPlantStock,
  type GrniEntry,
  type I13SnapshotStatus,
  type I13Exception,
  type I13Summary,
  type JustificationEntry,
  type PlanVsIssuedCounts,
  type PlanVsIssuedRow,
  type QuantitySuggestion,
  type ReclassificationCandidate,
  type ReservationAssessment,
  type ReservationLedgerRow,
  type UsagePattern,
  type RequesterConfirmation,
  type UtilisationLedgerEntry,
  type Gr30DayValidation,
  type ValidationResult,
  type WatchMetric,
  type Zmm065Source,
  type Zmm065Upload,
  type Zmm065UploadResult,
  type Zmm065Validation,
  GRNI_AGE_BANDS,
} from "@/lib/api/i13-types"
import {
  mergeJustifications,
  type UnifiedJustification,
} from "@/lib/assistant/justifications"

export * from "@/lib/api/i13-types"

type RawRecord = Record<string, unknown>

function buildQuery(
  params: Record<string, string | number | boolean | undefined>
): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") search.set(key, String(value))
  }
  const query = search.toString()
  return query ? `?${query}` : ""
}

/** A nullable string field, as `string | null`. Never `undefined` on the wire type. */
function str(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null
}

// --- Adapters -------------------------------------------------------------

function toLedgerEntry(raw: RawRecord): UtilisationLedgerEntry {
  return {
    ledgerId: String(raw.ledger_id ?? ""),
    material: String(raw.material ?? ""),
    materialDescription: str(raw.material_description),
    plant: String(raw.plant ?? ""),
    mrpType: str(raw.mrp_type),
    unit: str(raw.unit),
    reservationNumber: str(raw.reservation_number),
    reservationItem: str(raw.reservation_item),
    prNumber: str(raw.pr_number),
    prItem: str(raw.pr_item),
    prCreatedOn: str(raw.pr_created_on),
    reservationCreatedOn: str(raw.reservation_created_on),
    prCreatedBy: str(raw.pr_created_by),
    prCreatedByName: str(raw.pr_created_by_name),
    poNumber: str(raw.po_number),
    poItem: str(raw.po_item),
    poCreatedOn: str(raw.po_created_on),
    poCreatedBy: str(raw.po_created_by),
    poCreatedByName: str(raw.po_created_by_name),
    // Quantities, not counts: a null received quantity means no receipt was
    // recorded, which is not the same statement as "zero units arrived".
    receivedQuantity: toNumber(raw.received_quantity as string) ?? null,
    issuedQuantity: toNumber(raw.issued_quantity as string) ?? null,
    openQuantity: toNumber(raw.open_quantity as string) ?? null,
    orderedQuantity: toNumber(raw.ordered_quantity as string) ?? null,
    firstGrDate: str(raw.first_gr_date),
    latestGrDate: str(raw.latest_gr_date),
    expectedDeliveryDate: str(raw.expected_delivery_date),
    firstGiDate: str(raw.first_gi_date),
    latestGiDate: str(raw.latest_gi_date),
    procurementStatus: oneOf(
      raw.procurement_status as string,
      PROCUREMENT_STATUSES,
      "OPEN"
    ),
    procurementReason: str(raw.procurement_reason),
    poDocType: str(raw.po_doc_type),
    utilisationStatus: oneOf(
      raw.utilisation_status as string,
      LEDGER_UTILISATION_STATUSES,
      "NOT_ISSUED"
    ),
    linkageStatus: oneOf(raw.linkage_status as string, LINKAGE_STATUSES, "UNMATCHED"),
    dataSource: String(raw.data_source ?? ""),
    attributionStatus: raw.attribution_status
      ? oneOf(raw.attribution_status as string, ATTRIBUTION_STATUSES, "UNATTRIBUTED")
      : null,
    attributionEvidence: str(raw.attribution_evidence),
    issueMatch: raw.issue_match ? oneOf(raw.issue_match as string, ISSUE_MATCHES, "OLDEST_DELIVERY_FIRST") : null,
    deliveryCount: toCount(raw.delivery_count as number),
    nextPlannedIssueDate: str(raw.next_planned_issue_date),
    nextPlannedIssueQuantity: toNumber(raw.next_planned_issue_quantity as string) ?? null,
  }
}

function toWatchMetric(raw: RawRecord): WatchMetric {
  return {
    material: String(raw.material ?? ""),
    materialDescription: str(raw.material_description),
    plant: String(raw.plant ?? ""),
    unit: str(raw.unit),
    mrpType: str(raw.mrp_type),
    materialScope: raw.material_scope
      ? oneOf(raw.material_scope as string, MATERIAL_SCOPES, "EXCLUDED")
      : null,

    stockOnHand: toNumber(raw.stock_on_hand as string) ?? null,
    openPoQuantity: toNumber(raw.open_po_quantity as string) ?? null,
    averageMonthlyConsumption: toNumber(raw.average_monthly_consumption as string) ?? null,

    monthsOfCover: toNumber(raw.months_of_cover as string) ?? null,
    projectedMonthsOfCover: toNumber(raw.projected_months_of_cover as string) ?? null,
    monthsOfCoverReason: str(raw.months_of_cover_reason),

    lastMovementDate: str(raw.last_movement_date),
    daysSinceLastMovement: toNumber(raw.days_since_last_movement as number) ?? null,
    lastIssueDate: str(raw.last_issue_date),
    daysSinceLastIssue: toNumber(raw.days_since_last_issue as number) ?? null,
    // A count: "consumed 0 times in 12 months" is exactly what the backend
    // means when it sends 0, and it is the non-mover signal.
    consumptionCount12m: toCount(raw.consumption_count_12m as number),
    consumedQty12m: toNumber(raw.consumed_qty_12m as string) ?? null,
    inventoryTurns: toNumber(raw.inventory_turns as string) ?? null,
    inventoryTurnsReason: str(raw.inventory_turns_reason),
    agingBand: oneOf(raw.aging_band as string, AGING_BANDS, "NON_MOVING"),

    grNotIssuedFlag: Boolean(raw.gr_not_issued_flag),
    grNotIssuedDaysSinceGr: toNumber(raw.gr_not_issued_days_since_gr as number) ?? null,
    grNotIssuedRelevantGrDate: str(raw.gr_not_issued_relevant_gr_date),
    grNotIssuedThresholdDays: toCount(raw.gr_not_issued_threshold_days as number),
    grNotIssuedReceivedQuantity: toNumber(raw.gr_not_issued_received_quantity as string) ?? null,
    grNotIssuedIssuedQuantity: toNumber(raw.gr_not_issued_issued_quantity as string) ?? null,
    grNotIssuedOutstandingQuantity:
      toNumber(raw.gr_not_issued_outstanding_quantity as string) ?? null,

    acquiredVsPlanStatus: oneOf(
      raw.acquired_vs_plan_status as string,
      ACQUIRED_VS_PLAN_STATUSES,
      "NO_PLAN"
    ),
    plannedQuantity: toNumber(raw.planned_quantity as string) ?? null,
    receivedQuantity: toNumber(raw.received_quantity as string) ?? null,
    issuedQuantity: toNumber(raw.issued_quantity as string) ?? null,
    acquiredVsPlanVarianceQuantity:
      toNumber(raw.acquired_vs_plan_variance_quantity as string) ?? null,
    acquiredVsPlanVariancePercentage:
      toNumber(raw.acquired_vs_plan_variance_percentage as string) ?? null,

    calculatedAt: str(raw.calculated_at),
  }
}

function toActException(raw: RawRecord): ActException {
  return {
    exceptionId: String(raw.exception_id ?? ""),
    exceptionType: oneOf(raw.exception_type as string, ACT_EXCEPTION_TYPES, "NO_PLAN"),
    status: oneOf(raw.status as string, ACT_EXCEPTION_STATUSES, "OPEN"),

    material: String(raw.material ?? ""),
    materialDescription: str(raw.material_description),
    plant: String(raw.plant ?? ""),
    mrpType: str(raw.mrp_type),

    reservationNumber: str(raw.reservation_number),
    reservationItem: str(raw.reservation_item),
    sessionId: str(raw.session_id),
    ledgerEntryId: str(raw.ledger_entry_id),

    ownerRequesterId: str(raw.owner_requester_id),
    ownerSource: raw.owner_source ? oneOf(raw.owner_source as string, OWNER_SOURCES, "NONE") : null,
    ownerName: str(raw.owner_name),
    ownerReachable: typeof raw.owner_reachable === "boolean" ? raw.owner_reachable : null,

    detectedAt: String(raw.detected_at ?? ""),
    requesterDueAt: str(raw.requester_due_at),
    escalatedAt: str(raw.escalated_at),
    resolvedAt: str(raw.resolved_at),

    currentAssigneeType:
      raw.current_assignee_type === "REQUESTER" || raw.current_assignee_type === "HOD"
        ? raw.current_assignee_type
        : null,
    currentAssigneeId: str(raw.current_assignee_id),
    routingStatus: raw.routing_status
      ? oneOf(raw.routing_status as string, ROUTING_STATUSES, "ROUTING_PENDING")
      : null,

    reason: String(raw.reason ?? ""),
    evidence: (raw.evidence as Record<string, string>) ?? {},

    createdAt: str(raw.created_at),
    updatedAt: str(raw.updated_at),
  }
}

function toRequesterConfirmation(raw: RawRecord): RequesterConfirmation {
  return {
    exceptionId: String(raw.exception_id ?? ""),
    reasonCategory: String(raw.reason_category ?? ""),
    freeText: String(raw.free_text ?? ""),
    actorId: String(raw.actor_id ?? ""),
    submittedAt: String(raw.submitted_at ?? ""),
  }
}

function toActExceptionEvent(raw: RawRecord): ActExceptionEvent {
  return {
    eventId: str(raw.event_id),
    eventType: String(raw.event_type ?? ""),
    fromStatus: raw.from_status
      ? oneOf(raw.from_status as string, ACT_EXCEPTION_STATUSES, "OPEN")
      : null,
    toStatus: raw.to_status
      ? oneOf(raw.to_status as string, ACT_EXCEPTION_STATUSES, "OPEN")
      : null,
    actorId: str(raw.actor_id),
    actorType: String(raw.actor_type ?? ""),
    timestamp: String(raw.timestamp ?? ""),
    metadata: (raw.metadata as Record<string, string>) ?? {},
  }
}

function toCrossPlantStock(raw: RawRecord): CrossPlantStock {
  return {
    material: String(raw.material ?? ""),
    plant: String(raw.plant ?? ""),
    stockOnHand: toNumber(raw.stock_on_hand as string) ?? null,
  }
}

function toActExceptionDetail(raw: RawRecord): ActExceptionDetail {
  const crossPlantStock = (raw.cross_plant_stock as RawRecord[] | undefined) ?? []
  const confirmation = raw.confirmation as RawRecord | null | undefined
  return {
    ...toActException(raw),
    crossPlantStock: crossPlantStock.map(toCrossPlantStock),
    confirmation: confirmation ? toRequesterConfirmation(confirmation) : null,
  }
}

function toException(raw: RawRecord): I13Exception {
  return {
    id: String(raw.id ?? ""),
    type: oneOf(
      raw.type as string,
      ["PLAN_BREACH", "NO_PLAN", "GR_NOT_ISSUED_30_DAY"] as const,
      "NO_PLAN"
    ),
    status: oneOf(
      raw.status as string,
      ["OPEN", "ACKNOWLEDGED", "RESOLVED"] as const,
      "OPEN"
    ),
    material: String(raw.material ?? ""),
    plant: String(raw.plant ?? ""),
    reservationNumber: str(raw.reservation_number),
    prNumber: str(raw.pr_number),
    poNumber: str(raw.po_number),
    ownerId: str(raw.owner_id),
    ownerName: str(raw.owner_name),
    createdAt: String(raw.created_at ?? ""),
    dueAt: str(raw.due_at),
    daysOverdue: toNumber(raw.days_overdue as number) ?? null,
    reason: String(raw.reason ?? ""),
    evidence: String(raw.evidence ?? ""),
  }
}

function toReclassificationCandidate(raw: RawRecord): ReclassificationCandidate {
  return {
    material: String(raw.material ?? ""),
    plant: String(raw.plant ?? ""),
    consumptionCount12m: toCount(raw.consumption_count_12m as number),
    consumedMoreThanThreshold: Boolean(raw.consumed_more_than_threshold),
    // Tri-state on purpose. Two of the three SOP indicators have no source, so
    // null means "cannot be determined" and must not collapse into false —
    // see FRS §8 and the status doc's FR-8 row.
    criticalImpactIndicator: (raw.critical_impact_indicator as boolean | null) ?? null,
    hodJustifiedRequestIndicator:
      (raw.hod_justified_request_indicator as boolean | null) ?? null,
    dataAvailable: Boolean(raw.data_available),
    candidateFlag: Boolean(raw.candidate_flag),
    candidateReasons: (raw.candidate_reasons as string[] | null) ?? [],
  }
}

function toConsumptionAttribution(raw: RawRecord): ConsumptionAttribution {
  return {
    ledgerId: String(raw.ledger_id ?? ""),
    material: String(raw.material ?? ""),
    plant: String(raw.plant ?? ""),
    reservationNumber: String(raw.reservation_number ?? ""),
    reservationItem: String(raw.reservation_item ?? ""),
    requesterId: str(raw.requester_id),
    orderNumber: str(raw.order_number),
    costCentre: str(raw.cost_centre),
    status: String(raw.status ?? ""),
    source: String(raw.source ?? ""),
    evidence: String(raw.evidence ?? ""),
    costCentreAttributionEnabled: Boolean(raw.cost_centre_attribution_enabled),
    attributedAt: String(raw.attributed_at ?? ""),
  }
}

function toValidationResult(raw: RawRecord): ValidationResult {
  const results = (raw.results as RawRecord[] | undefined) ?? []
  return {
    tolerancePct: toCount(raw.tolerance_pct as number),
    results: results.map((r) => ({
      sourceName: String(r.source_name ?? ""),
      computedCount: toCount(r.computed_count as number),
      referenceCount: toNumber(r.reference_count as number) ?? null,
      absoluteDifference: toNumber(r.absolute_difference as number) ?? null,
      percentageDifference: toNumber(r.percentage_difference as number) ?? null,
      withinTolerance: (r.within_tolerance as boolean | null) ?? null,
      status: String(r.status ?? ""),
    })),
    zmm065: raw.zmm065 ? toZmm065Validation(raw.zmm065 as RawRecord) : null,
    gr30Day: raw.gr_30_day ? toGr30DayValidation(raw.gr_30_day as RawRecord) : null,
    zmm065ReportMonth: (raw.zmm065_report_month as string | null) ?? null,
    zmm065Sources: ((raw.zmm065_sources as RawRecord[] | undefined) ?? []).map(toZmm065Source),
  }
}

function toZmm065Source(raw: RawRecord): Zmm065Source {
  return {
    plant: String(raw.plant ?? ""),
    source: raw.source === "UPLOAD" ? "UPLOAD" : "SEED",
    rowCount: toCount(raw.row_count as number),
    uploadId: toNumber(raw.upload_id as number) ?? null,
    reportMonth: (raw.report_month as string | null) ?? null,
    reportDate: (raw.report_date as string | null) ?? null,
    fileName: (raw.file_name as string | null) ?? null,
    uploadedBy: (raw.uploaded_by as string | null) ?? null,
    uploadedAt: (raw.uploaded_at as string | null) ?? null,
  }
}

function toZmm065Upload(raw: RawRecord): Zmm065Upload {
  return {
    id: toCount(raw.id as number),
    plant: String(raw.plant ?? ""),
    reportMonth: String(raw.report_month ?? ""),
    reportDate: (raw.report_date as string | null) ?? null,
    fileName: String(raw.file_name ?? ""),
    sheetName: String(raw.sheet_name ?? ""),
    rowCount: toCount(raw.row_count as number),
    uploadedBy: String(raw.uploaded_by ?? ""),
    uploadedAt: String(raw.uploaded_at ?? ""),
    isCurrent: Boolean(raw.is_current),
  }
}

function toCountMap(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {}
  for (const [key, value] of Object.entries((raw as Record<string, unknown> | null) ?? {})) {
    out[key] = toCount(value as number)
  }
  return out
}

function toZmm065Validation(raw: RawRecord): Zmm065Validation {
  const mismatches = (raw.mismatches as RawRecord[] | undefined) ?? []
  return {
    reportDate: (raw.report_date as string | null) ?? null,
    rowsInReport: toCount(raw.rows_in_report as number),
    compared: toCount(raw.compared as number),
    agreed: toCount(raw.agreed as number),
    agreementPct: toNumber(raw.agreement_pct as number) ?? null,
    excludedNonAging: toCountMap(raw.excluded_non_aging),
    mismatchReasons: toCountMap(raw.mismatch_reasons),
    mismatches: mismatches.map((m) => ({
      material: String(m.material ?? ""),
      plant: String(m.plant ?? ""),
      reportBand: String(m.report_band ?? ""),
      platformBand: String(m.platform_band ?? ""),
      reportLastIssueDate: (m.report_last_issue_date as string | null) ?? null,
      platformLastIssueDate: (m.platform_last_issue_date as string | null) ?? null,
      reason: String(m.reason ?? ""),
    })),
  }
}

function toGr30DayValidation(raw: RawRecord): Gr30DayValidation {
  const unconfirmed = (raw.unconfirmed as RawRecord[] | undefined) ?? []
  return {
    reportDate: (raw.report_date as string | null) ?? null,
    windowStart: (raw.window_start as string | null) ?? null,
    rowsInReport: toCount(raw.rows_in_report as number),
    confirmed: toCount(raw.confirmed as number),
    plants: toCountMap(raw.plants),
    platformReceiptsInWindow: toCount(raw.platform_receipts_in_window as number),
    unconfirmed: unconfirmed.map((c) => ({
      postDate: String(c.post_date ?? ""),
      material: String(c.material ?? ""),
      poNumber: String(c.po_number ?? ""),
      poItem: String(c.po_item ?? ""),
      status: String(c.status ?? ""),
      plant: (c.plant as string | null) ?? null,
    })),
  }
}

function toSummary(raw: RawRecord): I13Summary {
  return {
    totalOarPositions: toCount(raw.total_oar_positions as number),
    uniqueOarMaterials:
      raw.unique_oar_materials == null ? null : toCount(raw.unique_oar_materials as number),
    fastMovingCount: toCount(raw.fast_moving_count as number),
    slowMovingCount: toCount(raw.slow_moving_count as number),
    nonMovingCount: toCount(raw.non_moving_count as number),
    grNotIssued30DayCount: toCount(raw.gr_not_issued_30_day_count as number),
    planBreachCount: toCount(raw.plan_breach_count as number),
    noPlanCount: toCount(raw.no_plan_count as number),
    reclassificationCandidateCount: toCount(raw.reclassification_candidate_count as number),
    valuationIsMocked: Boolean(raw.valuation_is_mocked),
    referencePlanCount:
      raw.reference_plan_count == null ? null : toCount(raw.reference_plan_count as number),
  }
}

// --- Endpoints ------------------------------------------------------------

/**
 * `GET /i13/summary`. With a plant and/or material, every count is narrowed to
 * that scope; without, it is both in-scope plants combined.
 */
export function getI13Summary(params?: { plant?: string; material?: string }): Promise<I13Summary> {
  const query = buildQuery({ plant: params?.plant, material: params?.material })
  return apiFetch<RawRecord>(`/i13/summary${query}`).then(toSummary)
}

/**
 * `GET /i13/ledger`.
 *
 * **Always send `limit`.** The route defaults it to 100 and caps at 1,000, so a
 * caller that omits it silently receives the first hundred rows and no
 * indication that there were more — which is what this client used to do, and
 * why the ledger screen had been showing at most 100 entries with no
 * disclosure anywhere.
 */
export function getI13Ledger(params?: {
  plant?: string
  material?: string
  limit?: number
  offset?: number
}): Promise<UtilisationLedgerEntry[]> {
  const query = buildQuery({
    plant: params?.plant,
    material: params?.material,
    limit: params?.limit ?? 1000,
    offset: params?.offset,
  })
  return apiFetch<RawRecord[]>(`/i13/ledger${query}`).then((rows) => rows.map(toLedgerEntry))
}

/** What the procurement view narrows by, all applied by the backend over every line. */
export type LedgerListFilters = {
  plant?: string
  material?: string
  procurementStatus?: string
  utilisationStatus?: string
  /** `DELIVERED`, `PARTIAL`, `NOT_DELIVERED` or `NO_PO` — see `utils/delivery-status.ts`. */
  deliveryStatus?: string
  /** A PR or PO number: that PR's or PO's lines (exact number, leading zeros optional). */
  document?: string
  /** `true`: lines a reservation raised (RESB-BANFN); `false`: stock refills. */
  hasReservation?: boolean
  /** PR created at, on or after / on or before (`YYYY-MM-DD`, inclusive): the PR's date (EBAN-BADAT). */
  createdFrom?: string
  createdTo?: string
  /** PO created at, the same way: the PO's date (EKKO-AEDAT). Its own range since 24 Dec 2026. */
  poCreatedFrom?: string
  poCreatedTo?: string
}

function ledgerFilterQuery(params?: LedgerListFilters) {
  return {
    plant: params?.plant,
    material: params?.material,
    procurement_status: params?.procurementStatus,
    utilisation_status: params?.utilisationStatus,
    delivery_status: params?.deliveryStatus,
    document: params?.document,
    has_reservation: params?.hasReservation === undefined ? undefined : String(params.hasReservation),
    created_from: params?.createdFrom,
    created_to: params?.createdTo,
    po_created_from: params?.poCreatedFrom,
    po_created_to: params?.poCreatedTo,
  }
}

/**
 * `GET /i13/ledger` with the population total from `X-Total-Count`. Newest
 * first (PR date, else first goods receipt) on the stored snapshot.
 */
export function getI13LedgerList(
  params?: LedgerListFilters & { limit?: number; offset?: number }
): Promise<ApiList<UtilisationLedgerEntry>> {
  const query = buildQuery({
    ...ledgerFilterQuery(params),
    limit: params?.limit ?? 1000,
    offset: params?.offset,
  })
  return apiFetchList<RawRecord>(`/i13/ledger${query}`).then((list) => ({
    ...list,
    items: list.items.map(toLedgerEntry),
  }))
}

export type LedgerCounts = {
  total: number
  /** Lines per linkage status (`FULL_CHAIN`, `PR_ONLY`, `UNMATCHED`, ...). */
  byLinkageStatus: Record<string, number>
}

/** `GET /i13/ledger/counts` — the procurement view's header, over every matching line. */
export function getI13LedgerCounts(params?: LedgerListFilters): Promise<LedgerCounts> {
  return apiFetch<RawRecord>(`/i13/ledger/counts${buildQuery(ledgerFilterQuery(params))}`).then((raw) => ({
    total: countValue(raw.total),
    byLinkageStatus: countsOf(raw.by_linkage_status),
  }))
}

function countsOf(value: unknown): Record<string, number> {
  const out: Record<string, number> = {}
  if (value && typeof value === "object") {
    for (const [key, n] of Object.entries(value as Record<string, unknown>)) out[key] = countValue(n)
  }
  return out
}

/** A count from a JSON body: a number (or numeric string), else 0. */
function countValue(value: unknown): number {
  return toCount(typeof value === "number" || typeof value === "string" ? value : undefined)
}

export function getI13LedgerEntry(ledgerId: string): Promise<UtilisationLedgerEntry> {
  return apiFetch<RawRecord>(`/i13/ledger/${encodeURIComponent(ledgerId)}`).then(
    toLedgerEntry
  )
}

export function getI13Watch(params?: {
  plant?: string
  material?: string
  agingBand?: string
}): Promise<WatchMetric[]> {
  const query = buildQuery({
    plant: params?.plant,
    material: params?.material,
    aging_band: params?.agingBand,
  })
  return apiFetch<RawRecord[]>(`/i13/watch${query}`).then((rows) => rows.map(toWatchMetric))
}

/**
 * `GET /i13/exceptions` — **W6.3's older, ephemeral exception queue.**
 *
 * Recomputed per request, no owner, no state machine, no audit trail, no
 * session reference. FR-9's real queue is `getI13ActExceptions` below, and the
 * Exceptions screen reads that one now. Kept here because nothing has confirmed
 * this route can be retired yet; do not wire a new screen to it.
 */
export function getI13Exceptions(params?: {
  plant?: string
  material?: string
  exceptionType?: string
  status?: string
}): Promise<I13Exception[]> {
  const query = buildQuery({
    plant: params?.plant,
    material: params?.material,
    exception_type: params?.exceptionType,
    status: params?.status,
  })
  return apiFetch<RawRecord[]>(`/i13/exceptions${query}`).then((rows) => rows.map(toException))
}

export function getI13Reclassification(params?: {
  plant?: string
  material?: string
}): Promise<ReclassificationCandidate[]> {
  const query = buildQuery({ plant: params?.plant, material: params?.material })
  return apiFetch<RawRecord[]>(`/i13/reclassification${query}`).then((rows) =>
    rows.map(toReclassificationCandidate)
  )
}

/**
 * `GET /i13/reclassification` with a bound and the total. `candidatesOnly`
 * asks for the positions that meet the SOP threshold — a few hundred of the
 * ~44k OAR positions, which is the list a reviewer actually works through.
 */
export function getI13ReclassificationList(params?: {
  plant?: string
  material?: string
  candidatesOnly?: boolean
  limit?: number
  offset?: number
}): Promise<ApiList<ReclassificationCandidate>> {
  const query = buildQuery({
    plant: params?.plant,
    material: params?.material,
    candidates_only: params?.candidatesOnly ? "true" : undefined,
    limit: params?.limit,
    offset: params?.offset,
  })
  return apiFetchList<RawRecord>(`/i13/reclassification${query}`).then((list) => ({
    ...list,
    items: list.items.map(toReclassificationCandidate),
  }))
}

/**
 * `GET /i13/validation` — FR-6 reconciliation. The backend reads ZMM065 and the
 * 30-Day GR Report from its own database. `reportMonth` (`YYYY-MM`) narrows
 * ZMM065 to that month's uploads; without it each plant's latest upload is
 * used, falling back to the seeded report.
 */
export function getI13Validation(params?: { reportMonth?: string }): Promise<ValidationResult> {
  const query = buildQuery({ report_month: params?.reportMonth })
  return apiFetch<RawRecord>(`/i13/validation${query}`).then(toValidationResult)
}

/** `GET /i13/validation/zmm065/uploads` — every monthly upload, newest month first. */
export function getI13Zmm065Uploads(): Promise<Zmm065Upload[]> {
  return apiFetch<RawRecord[]>("/i13/validation/zmm065/uploads").then((rows) => rows.map(toZmm065Upload))
}

/**
 * `POST /i13/validation/zmm065/uploads` — one site's monthly ZMM065 report.
 * `form` carries `file`, `report_month` (`YYYY-MM`) and optionally `replace`.
 * 409 when that plant and month is already uploaded; 422 for an unusable file.
 */
export function uploadI13Zmm065(form: FormData): Promise<Zmm065UploadResult> {
  return apiPostForm<RawRecord>("/i13/validation/zmm065/uploads", form).then((raw) => ({
    upload: toZmm065Upload(raw.upload as RawRecord),
    skippedOutOfScope: toCount(raw.skipped_out_of_scope as number),
    skippedBlank: toCount(raw.skipped_blank as number),
    replacedEarlier: Boolean(raw.replaced_earlier),
  }))
}

// --- W6.4 consumption attribution -----------------------------------------

/**
 * `GET /i13/consumption-attribution` — who owns the consumption on a
 * reservation line, and where that was resolved from.
 *
 * FRS acceptance criterion 3 asks for unmatched records to be *reported rather
 * than inferred*, and this is the endpoint that reports them: an AMBIGUOUS
 * status carries the conflicting candidates in `evidence` instead of picking
 * one. It is also the source ACT now routes exceptions from.
 */
export function getI13ConsumptionAttribution(params?: {
  material?: string
  plant?: string
  reservationNumber?: string
  limit?: number
}): Promise<ConsumptionAttribution[]> {
  const query = buildQuery({
    material: params?.material,
    plant: params?.plant,
    reservation_number: params?.reservationNumber,
    limit: params?.limit,
  })
  return apiFetch<RawRecord[]>(`/i13/consumption-attribution${query}`).then((rows) =>
    rows.map(toConsumptionAttribution)
  )
}

// --- WS7: the assistant's own I13 records ---------------------------------
//
// These two routes serve camelCase (pydantic's alias generator), unlike the
// rest of this prefix — so they are read straight through with no mapper. See
// the module note at the top.

/**
 * `GET /i13/consumption-plans` — the plans this platform actually captured.
 *
 * Deliberately **not** merged with the fabricated rows in
 * `consumption_plans.csv` (read only where I13_REFERENCE_PLANS_ENABLED is on). Everything returned here was stated by a person in a
 * conversation, which is the single most important thing to be able to say
 * before anybody demos the exception queue.
 */
export function getI13ConsumptionPlans(params?: {
  sessionId?: string
  material?: string
  plant?: string
  limit?: number
}): Promise<ConsumptionPlan[]> {
  const query = buildQuery({
    session_id: params?.sessionId,
    material: params?.material,
    plant: params?.plant,
    limit: params?.limit,
  })
  return apiFetch<ConsumptionPlan[]>(`/i13/consumption-plans${query}`)
}

/** `GET /i13/consumption-plans`, one page, newest first, with the total from `X-Total-Count`. */
export function getI13ConsumptionPlansList(params?: {
  material?: string
  plant?: string
  limit?: number
  offset?: number
}): Promise<ApiList<ConsumptionPlan>> {
  const query = buildQuery({
    material: params?.material,
    plant: params?.plant,
    limit: params?.limit,
    offset: params?.offset,
  })
  return apiFetchList<ConsumptionPlan>(`/i13/consumption-plans${query}`)
}

/**
 * `GET /i13/quantity-suggestion/compute` — FR-3, without a conversation.
 *
 * Named `/compute` because `/i13/quantity-suggestion` belongs to the W7.4
 * *store*, which lists suggestions that were recorded. This one computes a
 * fresh one and stores nothing. Read `available` before `suggestedQuantity`: a
 * null suggestion means none could be made, never zero.
 */
export function computeI13QuantitySuggestion(params: {
  material: string
  plant: string
  quantity: string
}): Promise<QuantitySuggestion> {
  const query = buildQuery({
    material: params.material,
    plant: params.plant,
    quantity: params.quantity,
  })
  return apiFetch<QuantitySuggestion>(`/i13/quantity-suggestion/compute${query}`)
}

// --- W6.6 ACT -------------------------------------------------------------
//
// `getI13ActUtilisation` prefers the persisted W6.3 mart over the
// live-computed `/i13/watch` above (richer filters: `grni`,
// `acquiredVsPlanStatus`). Both return the same `WatchMetricResponse` shape.

export function getI13ActUtilisation(params?: {
  plant?: string
  material?: string
  agingBand?: string
  grni?: boolean
  acquiredVsPlanStatus?: string
  limit?: number
  offset?: number
}): Promise<WatchMetric[]> {
  const query = buildQuery({
    plant: params?.plant,
    material: params?.material,
    aging_band: params?.agingBand,
    grni: params?.grni === undefined ? undefined : String(params.grni),
    acquired_vs_plan_status: params?.acquiredVsPlanStatus,
    limit: params?.limit,
    offset: params?.offset,
  })
  return apiFetch<RawRecord[]>(`/i13/act/utilisation${query}`).then((rows) =>
    rows.map(toWatchMetric)
  )
}

/**
 * `GET /i13/act/utilisation` with the population total from `X-Total-Count`.
 * Most recent activity (last goods movement) first unless `sort: "material"`.
 */
export function getI13ActUtilisationList(
  params?: Parameters<typeof getI13ActUtilisation>[0] & { sort?: "recent" | "material" }
): Promise<ApiList<WatchMetric>> {
  const query = buildQuery({
    plant: params?.plant,
    material: params?.material,
    aging_band: params?.agingBand,
    grni: params?.grni === undefined ? undefined : String(params.grni),
    acquired_vs_plan_status: params?.acquiredVsPlanStatus,
    sort: params?.sort,
    limit: params?.limit,
    offset: params?.offset,
  })
  return apiFetchList<RawRecord>(`/i13/act/utilisation${query}`).then((list) => ({
    ...list,
    items: list.items.map(toWatchMetric),
  }))
}

export type WatchCounts = {
  total: number
  byAcquiredVsPlanStatus: Record<string, number>
  byAgingBand: Record<string, number>
}

/**
 * `GET /i13/act/utilisation/counts` — OAR WATCH rows in total, by
 * acquired-vs-plan status and by aging band, over every row the filters match.
 * What the dashboard's bars and tab badges read instead of loading rows.
 */
export function getI13ActUtilisationCounts(params?: {
  plant?: string
  material?: string
  agingBand?: string
  acquiredVsPlanStatus?: string
}): Promise<WatchCounts> {
  const query = buildQuery({
    plant: params?.plant,
    material: params?.material,
    aging_band: params?.agingBand,
    acquired_vs_plan_status: params?.acquiredVsPlanStatus,
  })
  return apiFetch<RawRecord>(`/i13/act/utilisation/counts${query}`).then((raw) => ({
    total: countValue(raw.total),
    byAcquiredVsPlanStatus: countsOf(raw.by_acquired_vs_plan_status),
    byAgingBand: countsOf(raw.by_aging_band),
  }))
}

function toPlanVsIssuedRow(raw: RawRecord): PlanVsIssuedRow {
  return {
    rowId: String(raw.row_id ?? ""),
    source: oneOf(raw.source as string, PLAN_VS_ISSUED_SOURCES, "SAP"),
    material: String(raw.material ?? ""),
    materialDescription: str(raw.material_description),
    plant: String(raw.plant ?? ""),
    mrpType: str(raw.mrp_type),
    unit: str(raw.unit),
    reservations: Array.isArray(raw.reservations) ? raw.reservations.map(String) : [],
    sessionId: str(raw.session_id),
    planId: str(raw.plan_id),
    // Quantities stay the strings the backend sent, as on the plans table.
    plannedQuantity: String(raw.planned_quantity ?? "0"),
    issuedQuantity: String(raw.issued_quantity ?? "0"),
    status: oneOf(raw.status as string, PLAN_VS_ISSUED_STATUSES, "NOT_ISSUED"),
    varianceQuantity: str(raw.variance_quantity),
    variancePercentage: toNumber(raw.variance_percentage as string) ?? null,
    dueDate: str(raw.due_date),
    windowStart: str(raw.window_start),
    overdue: raw.overdue === true,
  }
}

export type PlanVsIssuedParams = {
  source?: string
  status?: string
  plant?: string
  material?: string
  reservation?: string
  /** Only below-plan rows whose date has passed. */
  overdue?: boolean
}

/**
 * `GET /i13/acquired-vs-plan` — the acquired-vs-plan tab: captured plans and
 * OAR reservations raised directly in SAP, latest due date first, with the
 * total from `X-Total-Count`.
 */
export function getI13PlanVsIssuedList(
  params?: PlanVsIssuedParams & { limit?: number; offset?: number }
): Promise<ApiList<PlanVsIssuedRow>> {
  const query = buildQuery({
    source: params?.source,
    status: params?.status,
    plant: params?.plant,
    material: params?.material,
    reservation: params?.reservation,
    overdue: params?.overdue ? "true" : undefined,
    limit: params?.limit,
    offset: params?.offset,
  })
  return apiFetchList<RawRecord>(`/i13/acquired-vs-plan${query}`).then((list) => ({
    ...list,
    items: list.items.map(toPlanVsIssuedRow),
  }))
}

/**
 * `GET /i13/acquired-vs-plan/counts` — the tab badge and the filters' counts.
 * `bySource` ignores the source filter, `byStatus` the status one.
 */
export function getI13PlanVsIssuedCounts(params?: PlanVsIssuedParams): Promise<PlanVsIssuedCounts> {
  const query = buildQuery({
    source: params?.source,
    status: params?.status,
    plant: params?.plant,
    material: params?.material,
    reservation: params?.reservation,
    overdue: params?.overdue ? "true" : undefined,
  })
  return apiFetch<RawRecord>(`/i13/acquired-vs-plan/counts${query}`).then((raw) => ({
    total: countValue(raw.total),
    bySource: countsOf(raw.by_source),
    byStatus: countsOf(raw.by_status),
    overdue: countValue(raw.overdue),
  }))
}

export function getI13ActExceptions(params?: {
  plant?: string
  material?: string
  type?: string
  status?: string
  ownerRequesterId?: string
  /** Leave out closed (RESOLVED) exceptions; a `status` wins over it. */
  openOnly?: boolean
  limit?: number
  offset?: number
}): Promise<ActException[]> {
  const query = buildQuery({
    plant: params?.plant,
    material: params?.material,
    type: params?.type,
    status: params?.status,
    owner_requester_id: params?.ownerRequesterId,
    limit: params?.limit,
    offset: params?.offset,
  })
  return apiFetch<RawRecord[]>(`/i13/act/exceptions${query}`).then((rows) =>
    rows.map(toActException)
  )
}

/** `GET /i13/act/exceptions`, paged in SQL, with the total from `X-Total-Count`. */
export function getI13ActExceptionsList(
  params?: Parameters<typeof getI13ActExceptions>[0]
): Promise<ApiList<ActException>> {
  const query = buildQuery({
    plant: params?.plant,
    material: params?.material,
    type: params?.type,
    status: params?.status,
    owner_requester_id: params?.ownerRequesterId,
    open_only: params?.openOnly ? "true" : undefined,
    limit: params?.limit,
    offset: params?.offset,
  })
  return apiFetchList<RawRecord>(`/i13/act/exceptions${query}`).then((list) => ({
    ...list,
    items: list.items.map(toActException),
  }))
}

export type ActExceptionCounts = {
  total: number
  byStatus: Record<string, number>
  /** Exceptions with a requester to route to; the rest reach nobody. */
  withRequester: number
}

/** `GET /i13/act/exceptions/counts` — the whole queue by status, for the dashboard's bar. */
export function getI13ActExceptionCounts(params?: {
  plant?: string
  material?: string
  type?: string
}): Promise<ActExceptionCounts> {
  const query = buildQuery({ plant: params?.plant, material: params?.material, type: params?.type })
  return apiFetch<RawRecord>(`/i13/act/exceptions/counts${query}`).then((raw) => ({
    total: countValue(raw.total),
    byStatus: countsOf(raw.by_status),
    withRequester: countValue(raw.with_requester),
  }))
}

export function getI13ActExceptionDetail(exceptionId: string): Promise<ActExceptionDetail> {
  return apiFetch<RawRecord>(
    `/i13/act/exceptions/${encodeURIComponent(exceptionId)}`
  ).then(toActExceptionDetail)
}

/**
 * `GET /i13/act/exceptions/{id}/history` — every state change, with actor and
 * timestamp.
 *
 * FRS acceptance criterion 6 ends "every state change is logged". This is the
 * log, and until now nothing rendered it.
 */
export function getI13ActExceptionHistory(
  exceptionId: string
): Promise<ActExceptionEvent[]> {
  return apiFetch<RawRecord[]>(
    `/i13/act/exceptions/${encodeURIComponent(exceptionId)}/history`
  ).then((rows) => rows.map(toActExceptionEvent))
}

/**
 * `POST /i13/act/exceptions/{id}/confirmation` — the requester's structured
 * answer (FR-7, FR-9).
 *
 * **A real state transition**, validated by the backend's state machine and
 * appended to an audit trail that cannot be edited. It replaces the local
 * `useState` the Exceptions board used to advance a status with, which recorded
 * nothing anywhere.
 *
 * No retry on failure. The exception may have moved before the response was
 * lost, and a second POST against an append-only table is a second confirmation
 * against one decision. A 422 means the transition is not legal from the
 * exception's current status — for example confirming one that is still `OPEN`
 * because it was never routed to anybody.
 */
export function submitI13ActConfirmation(
  exceptionId: string,
  body: { reasonCategory: string; freeText: string }
): Promise<ActException> {
  return apiPost<RawRecord>(
    `/i13/act/exceptions/${encodeURIComponent(exceptionId)}/confirmation`,
    { reason_category: body.reasonCategory, free_text: body.freeText }
  ).then(toActException)
}

/**
 * `POST /i13/act/run/detect` — re-run detection.
 *
 * The only thing that moves any number on these screens. There is no scheduler
 * (FRS FR-6 asks for a daily refresh; the status doc records its absence), so
 * this is how a refresh happens today. It writes: it creates, reuses, resolves
 * and routes exceptions across the whole OAR population unless narrowed.
 */
export function runI13Detection(params?: {
  material?: string
  plant?: string
}): Promise<{ asOfTime: string; created: number; reused: number; resolved: number; routed: number }> {
  return apiPost<RawRecord>("/i13/act/run/detect", {
    material: params?.material,
    plant: params?.plant,
  }).then((raw) => ({
    asOfTime: String(raw.as_of_time ?? ""),
    created: toCount(raw.created as number),
    reused: toCount(raw.reused as number),
    resolved: toCount(raw.resolved as number),
    routed: toCount(raw.routed as number),
  }))
}

// --- Justifications -------------------------------------------------------
//
// `GET /i13/act/confirmations` lists every requester confirmation together with
// the exception it answers, in one query. It replaces the list-then-detail
// fan-out this used to do (two exception lists, then up to thirty detail
// fetches, capped because each confirmation was only visible on a detail).

export async function getI13Justifications(params?: {
  plant?: string
  material?: string
  limit?: number
}): Promise<JustificationEntry[]> {
  const query = buildQuery({
    plant: params?.plant,
    material: params?.material,
    limit: params?.limit ?? 200,
  })
  const rows = await apiFetch<{ confirmation: RawRecord; exception: RawRecord }[]>(
    `/i13/act/confirmations${query}`
  )
  return rows.map((row) => {
    const exception = toActException(row.exception)
    const confirmation = toRequesterConfirmation(row.confirmation)
    return {
      exceptionId: exception.exceptionId,
      exceptionType: exception.exceptionType,
      material: exception.material,
      materialDescription: exception.materialDescription,
      plant: exception.plant,
      ownerRequesterId: exception.ownerRequesterId,
      reasonCategory: confirmation.reasonCategory,
      freeText: confirmation.freeText,
      actorId: confirmation.actorId,
      submittedAt: confirmation.submittedAt,
    }
  })
}

/**
 * Every justification for this plant and material, from BOTH tables.
 *
 * The ACT half above is only one of the two places a reason is recorded. The
 * other is the shared `justification` table, written by the assistant at
 * reservation time — `NEW_ACQUISITION` and `QUANTITY_OVERRIDE`, the records I08
 * FR-7 and I13 FR-7 ask for by name.
 *
 * The two are disjoint: only `app/api/assistant/router.py` and
 * `app/assistant/turns.py` write the shared table, and the ACT confirmation
 * route writes nowhere near it. So they concatenate without dedupe.
 *
 * ## Only I13's kinds
 *
 * The shared table also holds I08's `NEW_ACQUISITION` (repairable spares)
 * records, which do not belong on the OAR screens. The route filters on one
 * `kind` at a time, so this asks once per I13 kind rather than fetching
 * everything and dropping rows afterwards: with a 200-row limit, I08 rows
 * could otherwise crowd I13's out of the page entirely.
 */
export const I13_JUSTIFICATION_KINDS = ["QUANTITY_OVERRIDE", "PLAN_BREACH", "NO_PLAN"] as const

export async function getI13AllJustifications(params?: {
  plant?: string
  material?: string
}): Promise<UnifiedJustification[]> {
  const [act, ...platform] = await Promise.all([
    getI13Justifications(params),
    ...I13_JUSTIFICATION_KINDS.map((kind) =>
      listJustifications({
        kind,
        plant: params?.plant || undefined,
        material: params?.material || undefined,
        limit: 200,
      })
    ),
  ])
  return mergeJustifications(
    platform.flatMap((list) => list.items),
    act
  )
}

/** Pure, unit-testable half of `getI13Justifications` — no network. */
export function selectConfirmedExceptions(
  details: ActExceptionDetail[]
): JustificationEntry[] {
  return details
    .filter((d) => d.confirmation !== null)
    .map((d) => ({
      exceptionId: d.exceptionId,
      exceptionType: d.exceptionType,
      material: d.material,
      plant: d.plant,
      ownerRequesterId: d.ownerRequesterId,
      reasonCategory: d.confirmation!.reasonCategory,
      freeText: d.confirmation!.freeText,
      actorId: d.confirmation!.actorId,
      submittedAt: d.confirmation!.submittedAt,
    }))
}

export type { ActExceptionType }

// --- GRNI, usage patterns, snapshot ---------------------------------------

function toGrniEntry(raw: RawRecord): GrniEntry {
  return {
    ledgerId: String(raw.ledger_id ?? ""),
    material: String(raw.material ?? ""),
    materialDescription: str(raw.material_description),
    plant: String(raw.plant ?? ""),
    mrpType: str(raw.mrp_type),
    unit: str(raw.unit),
    materialScope: oneOf(raw.material_scope as string, MATERIAL_SCOPES, "EXCLUDED"),
    prNumber: str(raw.pr_number),
    prItem: str(raw.pr_item),
    poNumber: String(raw.po_number ?? ""),
    poItem: String(raw.po_item ?? ""),
    reservationNumber: str(raw.reservation_number),
    reservationItem: str(raw.reservation_item),
    receivedQuantity: toNumber(raw.received_quantity as string) ?? 0,
    issuedQuantity: toNumber(raw.issued_quantity as string) ?? 0,
    outstandingQuantity: toNumber(raw.outstanding_quantity as string) ?? 0,
    orderedQuantity: toNumber(raw.ordered_quantity as string) ?? null,
    poCreatedOn: str(raw.po_created_on),
    deliveryCount: toCount(raw.delivery_count as number),
    firstGrDate: str(raw.first_gr_date),
    lastGrDate: String(raw.last_gr_date ?? ""),
    daysSinceGr: toCount(raw.days_since_gr as number),
    thresholdDays: toCount(raw.threshold_days as number),
    firstIssueDate: str(raw.first_issue_date),
    lastIssueDate: str(raw.last_issue_date),
    issueMatch: raw.issue_match ? oneOf(raw.issue_match as string, ISSUE_MATCHES, "OLDEST_DELIVERY_FIRST") : null,
    nextPlannedIssueDate: str(raw.next_planned_issue_date),
    nextPlannedIssueQuantity: toNumber(raw.next_planned_issue_quantity as string) ?? null,
    utilisationStatus: oneOf(raw.utilisation_status as string, LEDGER_UTILISATION_STATUSES, "NOT_ISSUED"),
    ageBand: GRNI_AGE_BANDS.find((band) => band === raw.age_band) ?? null,
    dueDate: str(raw.due_date),
    outstanding: typeof raw.outstanding === "boolean" ? raw.outstanding : null,
  }
}

/**
 * `GET /i13/grni` — goods received and not issued for 30+ days, per PO line,
 * oldest receipt first. Served from the I13 snapshot.
 */
export function getI13Grni(params?: {
  plant?: string
  material?: string
  minDays?: number
  /** Months since the last goods receipt (user review, Dec 2026). */
  ageBand?: string
  /** True: only lines past their due date. */
  outstanding?: boolean
  limit?: number
  offset?: number
}): Promise<ApiList<GrniEntry>> {
  const query = buildQuery({
    plant: params?.plant,
    material: params?.material,
    min_days: params?.minDays,
    age_band: params?.ageBand,
    outstanding: params?.outstanding,
    limit: params?.limit ?? 500,
    offset: params?.offset,
  })
  return apiFetchList<RawRecord>(`/i13/grni${query}`).then((list) => ({
    ...list,
    items: list.items.map(toGrniEntry),
  }))
}

function toUsagePattern(raw: RawRecord): UsagePattern {
  const months = Array.isArray(raw.months) ? (raw.months as RawRecord[]) : []
  return {
    material: String(raw.material ?? ""),
    materialDescription: str(raw.material_description),
    plant: String(raw.plant ?? ""),
    unit: str(raw.unit),
    mrpType: str(raw.mrp_type),
    materialScope: oneOf(raw.material_scope as string, MATERIAL_SCOPES, "EXCLUDED"),
    agingBand: raw.aging_band ? oneOf(raw.aging_band as string, AGING_BANDS, "NON_MOVING") : null,
    stockOnHand: toNumber(raw.stock_on_hand as string) ?? null,
    averageMonthlyConsumption: toNumber(raw.average_monthly_consumption as string) ?? null,
    monthsOfCover: toNumber(raw.months_of_cover as string) ?? null,
    inventoryTurns: toNumber(raw.inventory_turns as string) ?? null,
    daysSinceLastMovement: typeof raw.days_since_last_movement === "number" ? raw.days_since_last_movement : null,
    issuedQuantityTotal: toNumber(raw.issued_quantity_total as string) ?? 0,
    issueCountTotal: toCount(raw.issue_count_total as number),
    activeMonths: toCount(raw.active_months as number),
    lastIssueMonth: str(raw.last_issue_month),
    months: months.map((m) => ({
      month: String(m.month ?? ""),
      issuedQuantity: toNumber(m.issued_quantity as string) ?? 0,
      issueCount: toCount(m.issue_count as number),
      receivedQuantity: toNumber(m.received_quantity as string) ?? 0,
    })),
  }
}

/**
 * `GET /i13/usage-patterns` — month-by-month goods issues per material and
 * plant, most issued first. `historyMonths` is the span the delivered movement
 * history covers (from `X-I13-History-Months`), e.g. `2025-08..2026-08`.
 */
export function getI13UsagePatterns(params?: {
  plant?: string
  material?: string
  agingBand?: string
  limit?: number
  offset?: number
}): Promise<ApiList<UsagePattern> & { historyMonths: string | null }> {
  const query = buildQuery({
    plant: params?.plant,
    material: params?.material,
    aging_band: params?.agingBand,
    limit: params?.limit ?? 100,
    offset: params?.offset,
  })
  return apiFetchList<RawRecord>(`/i13/usage-patterns${query}`).then((list) => ({
    ...list,
    items: list.items.map(toUsagePattern),
    historyMonths: list.headers.get("X-I13-History-Months"),
  }))
}

/** `GET /i13/snapshot` — when the OAR data was built and as of which date. */
export function getI13SnapshotStatus(): Promise<I13SnapshotStatus> {
  return apiFetch<RawRecord>("/i13/snapshot").then((raw) => ({
    status: String(raw.status ?? "idle"),
    enabled: Boolean(raw.enabled),
    version: typeof raw.version === "number" ? raw.version : null,
    referenceDate: str(raw.reference_date),
    builtAt: str(raw.built_at),
    buildSeconds: typeof raw.build_seconds === "number" ? raw.build_seconds : null,
    buildingSince: str(raw.building_since),
    rebuilding: Boolean(raw.rebuilding),
    lastError: str(raw.last_error),
  }))
}

function toReservationLedgerRow(raw: RawRecord): ReservationLedgerRow {
  return {
    ledgerId: String(raw.ledger_id ?? ""),
    reservationNumber: String(raw.reservation_number ?? ""),
    reservationItem: String(raw.reservation_item ?? ""),
    material: String(raw.material ?? ""),
    materialDescription: str(raw.material_description),
    plant: String(raw.plant ?? ""),
    mrpType: str(raw.mrp_type),
    unit: str(raw.unit),
    createdBy: str(raw.created_by),
    createdByName: str(raw.created_by_name),
    goodsRecipient: str(raw.goods_recipient),
    createdByUser: str(raw.created_by_user),
    createdByUserEmail: str(raw.created_by_user_email),
    reservationQuantity: toNumber(raw.reservation_quantity as string) ?? null,
    requirementDate: str(raw.requirement_date),
    prNumber: str(raw.pr_number),
    poNumber: str(raw.po_number),
    poItem: str(raw.po_item),
    orderedQuantity: toNumber(raw.ordered_quantity as string) ?? null,
    receivedQuantity: toNumber(raw.received_quantity as string) ?? null,
    issuedQuantity: toNumber(raw.issued_quantity as string) ?? null,
    firstGrDate: str(raw.first_gr_date),
    lastGrDate: str(raw.last_gr_date),
    expectedDeliveryDate: str(raw.expected_delivery_date),
    lastIssueDate: str(raw.last_issue_date),
    lifecycleStatus: String(raw.lifecycle_status ?? ""),
    sessionId: str(raw.session_id),
    // Older backends send no reference; the session ID is still a correct name for it.
    sessionReference: str(raw.session_reference) ?? str(raw.session_id),
    requesterName: str(raw.requester_name),
    sgtxt: str(raw.sgtxt),
    uatSimulated: Boolean(raw.uat_simulated),
    issuedBeforeHistory: Boolean(raw.issued_before_history),
    movementHistoryStart: str(raw.movement_history_start),
    createdDate: str(raw.created_date),
    planRecorded: Boolean(raw.plan_recorded),
    plannedStart: str(raw.planned_start),
    plannedEnd: str(raw.planned_end),
    sourceEnvironment: str(raw.source_environment),
    assessment: toAssessment(raw.assessment),
    unavailableFields: Array.isArray(raw.unavailable_fields)
      ? raw.unavailable_fields.filter((f: unknown): f is string => typeof f === "string")
      : [],
  }
}

function toAssessment(value: unknown): ReservationAssessment | null {
  if (!value || typeof value !== "object") return null
  const raw = value as RawRecord
  const number = (v: unknown) => {
    if (v === null || v === undefined || v === "") return null
    const n = Number(v)
    return Number.isFinite(n) ? n : null
  }
  return {
    kind: raw.kind === "ai" ? "ai" : "non_ai",
    verdict: String(raw.verdict ?? ""),
    verdictClass: String(raw.verdict_class ?? ""),
    note: String(raw.note ?? ""),
    reason: String(raw.reason ?? ""),
    savingUnits: number(raw.saving_units),
    savingValue: number(raw.saving_value),
    unitPrice: number(raw.unit_price),
    workings: Array.isArray(raw.workings)
      ? (raw.workings as RawRecord[]).map((w) => ({ label: String(w.label ?? ""), value: String(w.value ?? "") }))
      : [],
    formula: Array.isArray(raw.formula) ? raw.formula.map(String) : [],
    assistantReason: str(raw.assistant_reason),
  }
}

/** `GET /i13/utilisation-ledger` — the reservation-anchored ledger, with the session each item text names. */
export function getI13ReservationLedgerList(params?: {
  plant?: string
  material?: string
  sessionId?: string
  /** Exact match on the reservation number, as the backend stores it. */
  reservationNumber?: string
  /** One lifecycle value, or several comma-separated: any of them matches. */
  lifecycleStatus?: string
  /** true: made through the assistant only; false: Non-AI only (8 Dec 2026). */
  ai?: boolean
  /** Created (RESB-CRDAT) on or after / on or before, `YYYY-MM-DD`, inclusive. */
  createdFrom?: string
  createdTo?: string
  /** Required (RESB-BDTER) on or after / on or before, inclusive. Not on the imported copy (`source`). */
  requiredFrom?: string
  requiredTo?: string
  /** With `source` only: one verdict bucket (`disagree`, `covered`, `no-concern`, `ai`, `not-judged`). */
  verdict?: string
  /** `prod`: the imported copy of that environment's ledger, with verdicts (Reservations tab only). */
  source?: string
  limit?: number
  offset?: number
}): Promise<ApiList<ReservationLedgerRow>> {
  const query = buildQuery({
    plant: params?.plant,
    material: params?.material,
    session_id: params?.sessionId,
    reservation_number: params?.reservationNumber,
    lifecycle_status: params?.lifecycleStatus,
    ai: params?.ai,
    created_from: params?.createdFrom,
    created_to: params?.createdTo,
    // The imported copy keeps no requirement date: the backend refuses the range there.
    required_from: params?.source ? undefined : params?.requiredFrom,
    required_to: params?.source ? undefined : params?.requiredTo,
    verdict: params?.source ? params?.verdict : undefined,
    source: params?.source,
    limit: params?.limit ?? 1000,
    offset: params?.offset,
  })
  return apiFetchList<RawRecord>(`/i13/utilisation-ledger${query}`).then((list) => ({
    ...list,
    items: list.items.map(toReservationLedgerRow),
  }))
}

/**
 * `GET /i13/act/events` -- every ACT event across all exceptions, newest first,
 * with the size of the whole filtered population in `total`. `fromTs` is
 * inclusive and `toTs` exclusive (ISO 8601). Paging and the bounds are applied
 * in SQL.
 */
export function getI13ActEvents(params?: {
  limit?: number
  offset?: number
  fromTs?: string
  toTs?: string
}): Promise<ApiList<ActExceptionFeedEvent>> {
  const query = buildQuery({
    limit: params?.limit,
    offset: params?.offset,
    from_ts: params?.fromTs,
    to_ts: params?.toTs,
  })
  return apiFetchList<RawRecord>(`/i13/act/events${query}`).then((list) => ({
    ...list,
    items: list.items.map((raw) => ({
      ...toActExceptionEvent(raw),
      exceptionId: String(raw.exception_id ?? ""),
    })),
  }))
}
