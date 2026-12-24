/**
 * Initiative 13 — wire types for `/api/i13/*`, mirroring
 * `Init-7-8-13-Backend/app/schemas/i13.py`, `i13_act.py` and `i13_quantity.py`
 * field-for-field, camelCased.
 *
 * These are **wire-response types only**. Every classification and aggregation
 * — aging bands, plan-vs-actual status, reclassification candidacy, exception
 * detection, reconciliation — is computed by the backend. Nothing here
 * recomputes any of it; this file only names the shapes the backend returns.
 *
 * ## Why these are not the types components render
 *
 * They were, and that was the problem. `features/initiative-13/data/live-*.ts`
 * now adapts them: `null` becomes `undefined`, decimals become numbers that stay
 * `undefined` when unknown, ISO dates become display strings, and a status the
 * backend adds tomorrow renders as a fallback instead of falling through a
 * `Record<Union, Tone>` lookup. See `lib/api/format.ts` for the primitives and
 * Initiative 8's `live-register.ts` for the pattern this follows.
 */

export type AgingBand = "FAST" | "SLOW" | "NON_MOVING"

/**
 * CLOSED and NOT_AN_ORDER: nothing more will arrive on the PO line -- SAP closed
 * it (EKPO-ELIKZ/LOEKZ), or it is a contract or a request for quotation
 * (EKKO-BSART) -- so it is never waiting for a delivery. UAT, 23 Oct 2026.
 */
export type ProcurementStatus = "OPEN" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CLOSED" | "NOT_AN_ORDER"

/**
 * `BEFORE_ISSUE_HISTORY`: the line was delivered before the earliest goods
 * movement the backend holds, so what was issued from it cannot be seen.
 */
/** NOT_TRACKED: a stock refill no reservation raised -- SAP records no delivery on a goods issue. */
export type LedgerUtilisationStatus =
  | "NOT_ISSUED"
  | "PARTIALLY_ISSUED"
  | "FULLY_ISSUED"
  | "BEFORE_ISSUE_HISTORY"
  | "NOT_TRACKED"

/**
 * How a PO line's issued quantity was found: the reservation that raised its PR
 * (exact), or the material's stock issues counted against the oldest delivery
 * first. See `features/initiative-13/utils/issue-match.ts`.
 */
export type IssueMatch = "RESERVATION" | "OLDEST_DELIVERY_FIRST" | "BEFORE_ISSUE_HISTORY"

export type LinkageStatus = "RESERVATION_LINKED" | "PR_ONLY" | "FULL_CHAIN" | "UNMATCHED"

export type AttributionStatus =
  | "RESERVATION_LINK"
  | "ORDER_LINK"
  | "PROCUREMENT_LINK"
  | "UNATTRIBUTED"

export type AcquiredVsPlanStatus = "NO_PLAN" | "NO_RESERVATION" | "BELOW_PLAN" | "ON_PLAN" | "ABOVE_PLAN"

export type I13ExceptionType = "PLAN_BREACH" | "NO_PLAN" | "GR_NOT_ISSUED_30_DAY"

export type I13ExceptionStatus = "OPEN" | "ACKNOWLEDGED" | "RESOLVED"

export type MaterialScope = "OAR" | "MIN_MAX" | "EXCLUDED"

export type ActExceptionType =
  | "PLAN_BREACH"
  | "NO_PLAN"
  | "NO_PLAN_GRNI"
  | "QUANTITY_OVERRIDE"
  | "NOT_ISSUED_30_DAYS"

export type ActExceptionStatus =
  | "OPEN"
  | "AWAITING_REQUESTER"
  | "CONFIRMED"
  | "ESCALATED"
  | "RESOLVED"

export type AssigneeType = "REQUESTER" | "HOD"

export type RoutingStatus =
  | "RESOLVED"
  | "ROUTING_PENDING"
  | "IDENTITY_UNRESOLVED"
  | "NOT_APPLICABLE"

/** The closed sets, as values, for `oneOf()` guards in the adapters. */
export const AGING_BANDS: readonly AgingBand[] = ["FAST", "SLOW", "NON_MOVING"]
export const PROCUREMENT_STATUSES: readonly ProcurementStatus[] = [
  "OPEN",
  "PARTIALLY_RECEIVED",
  "RECEIVED",
  "CLOSED",
  "NOT_AN_ORDER",
]
export const LEDGER_UTILISATION_STATUSES: readonly LedgerUtilisationStatus[] = [
  "NOT_ISSUED",
  "PARTIALLY_ISSUED",
  "FULLY_ISSUED",
  "BEFORE_ISSUE_HISTORY",
  "NOT_TRACKED",
]
export const ISSUE_MATCHES: readonly IssueMatch[] = ["RESERVATION", "OLDEST_DELIVERY_FIRST", "BEFORE_ISSUE_HISTORY"]
export const LINKAGE_STATUSES: readonly LinkageStatus[] = [
  "RESERVATION_LINKED",
  "PR_ONLY",
  "FULL_CHAIN",
  "UNMATCHED",
]
export const ATTRIBUTION_STATUSES: readonly AttributionStatus[] = [
  "RESERVATION_LINK",
  "ORDER_LINK",
  "PROCUREMENT_LINK",
  "UNATTRIBUTED",
]
export const ACQUIRED_VS_PLAN_STATUSES: readonly AcquiredVsPlanStatus[] = [
  "NO_PLAN",
  "NO_RESERVATION",
  "BELOW_PLAN",
  "ON_PLAN",
  "ABOVE_PLAN",
]
// The acquired-vs-plan tab's rows (`GET /i13/acquired-vs-plan`): a captured
// plan, or an OAR reservation raised directly in SAP, read the same way --
// required (asked for: a plan's quantity, a reservation's reserved quantity)
// against issued (used; the goods issue, never a GR). Awaiting reservation (a
// plan nothing is reserved for yet), else not, partially or fully issued.
// Overdue (Planned Consumption Overdue) is a marker on a captured plan only:
// its window has ended and nothing was issued. A SAP row is never overdue.
export type PlanVsIssuedSource = "ASSISTANT" | "SAP"

export type PlanVsIssuedStatus = "NO_RESERVATION" | "NOT_ISSUED" | "PARTIALLY_ISSUED" | "FULLY_ISSUED"

export const PLAN_VS_ISSUED_SOURCES: readonly PlanVsIssuedSource[] = ["ASSISTANT", "SAP"]

export const PLAN_VS_ISSUED_STATUSES: readonly PlanVsIssuedStatus[] = [
  "NO_RESERVATION",
  "NOT_ISSUED",
  "PARTIALLY_ISSUED",
  "FULLY_ISSUED",
]

export type PlanVsIssuedRow = {
  rowId: string
  source: PlanVsIssuedSource
  material: string
  materialDescription: string | null
  plant: string
  /** The MRP type SAP holds on MARC for the material and plant (the backend sends it as-is). */
  mrpType?: string | null
  /** MARA-MEINS, the material's base unit: what the row's quantities are counted in. */
  unit?: string | null
  /** `number/item`. A plan's may be empty: no reservation stands for it yet. */
  reservations: string[]
  sessionId: string | null
  planId: string | null
  /** What was asked for: a plan's planned quantity, or a SAP reservation's reserved quantity. Kept as sent. */
  plannedQuantity: string
  /** What was used: goods issued, reversals netted. */
  issuedQuantity: string
  status: PlanVsIssuedStatus
  /** Null while awaiting a reservation. */
  varianceQuantity: string | null
  /** Also null when nothing was planned. */
  variancePercentage: number | null
  /** A plan's window end, a reservation's requirement date. */
  dueDate: string | null
  windowStart: string | null
  /** A captured plan, nothing issued, and `dueDate` (its window end) has passed. Never a SAP row. */
  overdue: boolean
}

export type PlanVsIssuedCounts = {
  total: number
  bySource: Record<string, number>
  byStatus: Record<string, number>
  /** Overdue rows under every filter but status and overdue. */
  overdue: number
}

/** Every type a stored exception can carry -- what a response is read against. */
export const ACT_EXCEPTION_TYPES: readonly ActExceptionType[] = [
  "PLAN_BREACH",
  "NO_PLAN",
  "NOT_ISSUED_30_DAYS",
  "QUANTITY_OVERRIDE",
  "NO_PLAN_GRNI",
]
/** The types offered as a filter. NO_PLAN_GRNI is retired (5-Nov-2026): its resolved rows still read as their own type. */
export const ACT_EXCEPTION_FILTER_TYPES: readonly ActExceptionType[] = ACT_EXCEPTION_TYPES.filter(
  (type) => type !== "NO_PLAN_GRNI"
)
export const ACT_EXCEPTION_STATUSES: readonly ActExceptionStatus[] = [
  "OPEN",
  "AWAITING_REQUESTER",
  "CONFIRMED",
  "ESCALATED",
  "RESOLVED",
]
export const ROUTING_STATUSES: readonly RoutingStatus[] = [
  "RESOLVED",
  "ROUTING_PENDING",
  "IDENTITY_UNRESOLVED",
  "NOT_APPLICABLE",
]
export const MATERIAL_SCOPES: readonly MaterialScope[] = ["OAR", "MIN_MAX", "EXCLUDED"]

export interface UtilisationLedgerEntry {
  ledgerId: string
  material: string
  /** MAKT / ZMM065 text, where the backend sends one. */
  materialDescription?: string | null
  plant: string
  /** The MRP type SAP holds on MARC for the material and plant (the backend sends it as-is). */
  mrpType?: string | null
  /** MARA-MEINS, the material's base unit: what the row's quantities are counted in. */
  unit?: string | null

  reservationNumber: string | null
  reservationItem: string | null
  /** RESB-CRDAT of the reservation that raised the line: its tracker step's
   *  date. Null with no reservation, or from an older backend. */
  reservationCreatedOn?: string | null

  prNumber: string | null
  prItem: string | null
  /** EBAN-BADAT: when the PR was raised. Null with no PR, or from an older backend. */
  prCreatedOn?: string | null
  /**
   * EBAN-ERNAM: the SAP user who keyed the PR in, as the code SAP holds (names
   * to follow when SAP sends them). Null with no PR, or until the backend's
   * next build after it started reading the field.
   */
  prCreatedBy?: string | null
  /** That user's name from SAP's user master (UserDetailsSet); null where
   *  SAP names no such user (8 Dec 2026). */
  prCreatedByName?: string | null

  poNumber: string | null
  poItem: string | null
  /** EKKO-AEDAT: when the PO was created. Null with no PO, a header older
   *  than the EKKO extract, or until the next I13 build (8 Dec 2026). */
  poCreatedOn?: string | null
  /** EKKO-ERNAM: who created the PO, as the code SAP holds (8 Dec 2026). */
  poCreatedBy?: string | null
  /** That user's name, by the same rule as `prCreatedByName`. */
  poCreatedByName?: string | null

  receivedQuantity: number | null
  issuedQuantity: number | null
  openQuantity: number | null
  /**
   * EKPO-MENGE of the PO line: "0 of 6 received". Ordered minus received on
   * an open line is what the assistant's Open PO adds up. Null without a PO
   * line, or from a backend that does not send it yet.
   */
  orderedQuantity: number | null

  firstGrDate: string | null
  latestGrDate: string | null
  firstGiDate: string | null
  latestGiDate: string | null
  /** EKET-EINDT of the PO line's next schedule line still to deliver; null with no PO / no EKET row. */
  expectedDeliveryDate: string | null

  procurementStatus: ProcurementStatus
  /** On a Not an order / Closed in SAP line, the SAP fact behind it (24 Dec 2026):
   *  DOC_TYPE, ZERO_QUANTITY, DELETED, BLOCKED or DELIVERY_COMPLETED. */
  procurementReason?: string | null
  /** EKKO-BSART, with procurementReason DOC_TYPE. */
  poDocType?: string | null
  utilisationStatus: LedgerUtilisationStatus
  linkageStatus: LinkageStatus

  dataSource: string

  attributionStatus: AttributionStatus | null
  attributionEvidence: string | null

  /** Null for a line with nothing received and no reservation behind it. */
  issueMatch: IssueMatch | null
  /** Goods receipts on the line (EKBE 101, net of 102). */
  deliveryCount: number
  /** RESB-BDTER of the earliest open reservation expected to draw on this line's stock. */
  nextPlannedIssueDate: string | null
  nextPlannedIssueQuantity: number | null
}

export interface WatchMetric {
  material: string
  /** MAKT / ZMM065 text, where the backend sends one. */
  materialDescription?: string | null
  plant: string
  /** MARA-MEINS: the base unit stock on hand is counted in. */
  unit?: string | null
  /** The MRP type SAP holds on MARC for the material and plant (the backend sends it as-is). */
  mrpType?: string | null
  materialScope: MaterialScope | null

  stockOnHand: number | null
  openPoQuantity: number | null
  averageMonthlyConsumption: number | null

  monthsOfCover: number | null
  projectedMonthsOfCover: number | null
  monthsOfCoverReason: string | null

  lastMovementDate: string | null
  daysSinceLastMovement: number | null
  lastIssueDate: string | null
  daysSinceLastIssue: number | null
  consumptionCount12m: number
  consumedQty12m: number | null
  inventoryTurns: number | null
  inventoryTurnsReason: string | null
  agingBand: AgingBand

  grNotIssuedFlag: boolean
  grNotIssuedDaysSinceGr: number | null
  grNotIssuedRelevantGrDate: string | null
  grNotIssuedThresholdDays: number
  grNotIssuedReceivedQuantity: number | null
  grNotIssuedIssuedQuantity: number | null
  grNotIssuedOutstandingQuantity: number | null

  acquiredVsPlanStatus: AcquiredVsPlanStatus
  plannedQuantity: number | null
  receivedQuantity: number | null
  issuedQuantity: number | null
  acquiredVsPlanVarianceQuantity: number | null
  acquiredVsPlanVariancePercentage: number | null

  calculatedAt: string | null
}

export interface I13Exception {
  id: string
  type: I13ExceptionType
  status: I13ExceptionStatus

  material: string
  plant: string

  reservationNumber: string | null
  prNumber: string | null
  poNumber: string | null

  ownerId: string | null
  ownerName: string | null

  createdAt: string
  dueAt: string | null
  daysOverdue: number | null

  reason: string
  evidence: string
}

export interface ReclassificationCandidate {
  material: string
  plant: string
  consumptionCount12m: number
  consumedMoreThanThreshold: boolean
  criticalImpactIndicator: boolean | null
  hodJustifiedRequestIndicator: boolean | null
  dataAvailable: boolean
  candidateFlag: boolean
  candidateReasons: string[]
}

/**
 * W6.6's ACT exception — the FR-9 queue.
 *
 * Distinct from `I13Exception` above, which is W6.3's older, ephemeral,
 * recomputed-per-request list (`/i13/exceptions`). This one is persisted, has a
 * validated state machine, an owner, a due date, an escalation path, an
 * append-only audit trail and a `sessionId`. FR-9 and FRS §9 acceptance
 * criterion 6 describe this one.
 */
export const OWNER_SOURCES = ["SAP_CREATOR", "ASSISTANT", "GOODS_RECIPIENT", "NONE"] as const
export type OwnerSource = (typeof OWNER_SOURCES)[number]

export interface ActException {
  exceptionId: string
  exceptionType: ActExceptionType
  status: ActExceptionStatus

  material: string
  /** MAKT / ZMM065 text, where the backend sends one. */
  materialDescription?: string | null
  plant: string
  /** The MRP type SAP holds on MARC for the material and plant (the backend sends it as-is). */
  mrpType?: string | null

  reservationNumber: string | null
  reservationItem: string | null
  sessionId: string | null
  ledgerEntryId: string | null

  ownerRequesterId: string | null
  /**
   * Where the owner came from (11 Dec 2026): `SAP_CREATOR` (the reservation's creator, RKPF-USNAM),
   * `ASSISTANT`, `GOODS_RECIPIENT` (RESB-WEMPF), or `NONE` -- nobody, so it went straight to the HOD.
   * Null on an exception from before then.
   */
  ownerSource?: OwnerSource | null
  /** The owner's name as SAP gives it, for a SAP user ID. */
  ownerName?: string | null
  /** Whether a notification to the owner reaches anybody. Null with no owner. */
  ownerReachable?: boolean | null

  detectedAt: string
  requesterDueAt: string | null
  escalatedAt: string | null
  resolvedAt: string | null

  currentAssigneeType: AssigneeType | null
  currentAssigneeId: string | null
  routingStatus: RoutingStatus | null

  reason: string
  evidence: Record<string, string>

  createdAt: string | null
  updatedAt: string | null
}

/** The structured requester confirmation captured on an ACT exception. */
export interface RequesterConfirmation {
  exceptionId: string
  reasonCategory: string
  freeText: string
  actorId: string
  submittedAt: string
}

/**
 * One entry in an ACT exception's append-only audit trail.
 *
 * Mirrors `ActExceptionEventResponse`. Note it carries no `exceptionId` — the
 * history is fetched per exception, so the id is the caller's context, not a
 * field on the row.
 */
export interface ActExceptionEvent {
  eventId: string | null
  eventType: string
  fromStatus: ActExceptionStatus | null
  toStatus: ActExceptionStatus | null
  actorId: string | null
  /** SYSTEM for a detection/escalation run, a person for a confirmation. */
  actorType: string
  timestamp: string
  metadata: Record<string, string>
}

export interface CrossPlantStock {
  material: string
  plant: string
  stockOnHand: number | null
}

export interface ActExceptionDetail extends ActException {
  crossPlantStock: CrossPlantStock[]
  confirmation: RequesterConfirmation | null
}

/**
 * One requester justification, flattened from an `ActExceptionDetail`'s
 * `confirmation` for the Justification Log — see `getI13Justifications` for how
 * it is assembled (there is no bulk confirmation-listing endpoint).
 */
export interface JustificationEntry {
  exceptionId: string
  exceptionType: ActExceptionType
  material: string
  materialDescription?: string | null
  plant: string
  ownerRequesterId: string | null
  reasonCategory: string
  freeText: string
  actorId: string
  submittedAt: string
}

/**
 * FR-4's consumption plan, as captured through the assistant.
 *
 * `POST /api/i13/consumption-plans` writes one; this is what comes back.
 * Quantities are strings on the wire and stay strings until an adapter parses
 * them — a Decimal through a JSON float is not the number that was recorded.
 */
export interface ConsumptionPlan {
  id: string
  /**
   * The assistant session this plan was captured in.
   *
   * FR-4 stores a plan *against* a session identifier. The reservation links
   * back to it through its item text (`RESB.SGTXT`) once a SAP extract carrying
   * that text is loaded; until then this is the only link a plan has.
   */
  sessionId: string
  material: string
  /** MAKT / ZMM065 text, where the backend sends one. */
  materialDescription?: string | null
  plant: string
  /** The MRP type SAP holds on MARC for the material and plant (the backend sends it as-is). */
  mrpType?: string | null
  /** MARA-MEINS, the material's base unit: what the row's quantities are counted in. */
  unit?: string | null
  purpose: string
  plannedQuantity: string
  windowStart: string | null
  windowEnd: string | null
  costCentre: string | null
  orderNumber: string | null
  status: string
  reservationNumber: string | null
  reservationItem: string | null
  capturedBy: string
  capturedAt: string
  /** Reservations whose item text (SGTXT) carries this plan's session ID. */
  linkedReservations?: {
    reservationNumber: string
    reservationItem: string
    source: string
    sgtxt: string | null
  }[]
  // Acquired vs plan for this one plan, sent by `GET /i13/consumption-plans`.
  // Null while the I13 snapshot is unavailable: "not measured", not "nothing
  // issued".
  /** `rsnum/rspos` of each reservation item counted for this plan. */
  matchedReservations?: string[] | null
  /** Issued against `matchedReservations`, as the backend's decimal string. */
  issuedQuantity?: string | null
  acquiredVsPlanStatus?: AcquiredVsPlanStatus | null
  acquiredVsPlanVarianceQuantity?: string | null
}

/** FR-3's answer, computed on demand for one material, plant and quantity. */
export interface QuantitySuggestion {
  material: string
  plant: string
  requestedQuantity: string
  /** Null when no suggestion could be made — **not zero**. `available` says which. */
  suggestedQuantity: string | null
  available: boolean
  isOverride: boolean
  reason: string
  noSuggestionReason: string | null
  stockOnHand: string | null
  openPoQuantity: string
  averageMonthlyConsumption: string
  monthsOfCover: string | null
  projectedCoverIfSuggested: string | null
  projectedCoverIfRequested: string | null
  consumptionCount: number
  coverCeilingMonths: string
  lookbackMonths: number
  minHistoryConsumptions: number
  basisNote: string
}

/** W6.4 — who owns the consumption recorded against a reservation line. */
export interface ConsumptionAttribution {
  ledgerId: string
  material: string
  plant: string
  reservationNumber: string
  reservationItem: string
  requesterId: string | null
  orderNumber: string | null
  costCentre: string | null
  status: string
  source: string
  evidence: string
  costCentreAttributionEnabled: boolean
  attributedAt: string
}

export interface ReconciliationSourceResult {
  sourceName: string
  computedCount: number
  referenceCount: number | null
  absoluteDifference: number | null
  percentageDifference: number | null
  withinTolerance: boolean | null
  status: string
}

/** One material-plant where the platform's aging band and ZMM065's disagree. */
export interface Zmm065Mismatch {
  material: string
  plant: string
  reportBand: string
  platformBand: string
  reportLastIssueDate: string | null
  platformLastIssueDate: string | null
  reason: string
}

/** FR-6 aging reconciliation against ZMM065, as of the report's run date. */
export interface Zmm065Validation {
  reportDate: string | null
  rowsInReport: number
  compared: number
  agreed: number
  agreementPct: number | null
  excludedNonAging: Record<string, number>
  mismatchReasons: Record<string, number>
  /** The first rows the backend lists; the counts above are complete. */
  mismatches: Zmm065Mismatch[]
}

/** One 30-Day GR Report receipt the platform's SAP data did not confirm. */
export interface GrReceiptCheck {
  postDate: string
  material: string
  poNumber: string
  poItem: string
  status: string
  plant: string | null
}

/** FR-6 receipt-by-receipt confirmation of the 30-Day GR Report. */
export interface Gr30DayValidation {
  reportDate: string | null
  windowStart: string | null
  rowsInReport: number
  confirmed: number
  plants: Record<string, number>
  /** Context only: how many receipts the platform holds for the same plant and window. */
  platformReceiptsInWindow: number
  unconfirmed: GrReceiptCheck[]
}

/** Where one plant's ZMM065 rows came from: a monthly upload, or the seeded July report. */
export interface Zmm065Source {
  plant: string
  source: "UPLOAD" | "SEED"
  rowCount: number
  uploadId: number | null
  reportMonth: string | null
  reportDate: string | null
  fileName: string | null
  uploadedBy: string | null
  uploadedAt: string | null
}

/** One ZMM065 monthly report uploaded by VZI. */
export interface Zmm065Upload {
  id: number
  plant: string
  /** First of the month, ISO date. */
  reportMonth: string
  reportDate: string | null
  fileName: string
  sheetName: string
  rowCount: number
  uploadedBy: string
  uploadedAt: string
  /** The upload validation reads for its plant when no month is chosen. */
  isCurrent: boolean
}

export interface Zmm065UploadResult {
  upload: Zmm065Upload
  skippedOutOfScope: number
  skippedBlank: number
  replacedEarlier: boolean
}

export interface ValidationResult {
  tolerancePct: number
  results: ReconciliationSourceResult[]
  /** Null when the report is not loaded in the backend. */
  zmm065: Zmm065Validation | null
  gr30Day: Gr30DayValidation | null
  /** The month asked for (first of month), or null for "latest per plant". */
  zmm065ReportMonth: string | null
  /** Per plant, which ZMM065 the reconciliation used. */
  zmm065Sources: Zmm065Source[]
}

export interface I13Summary {
  /** OAR material-plant positions: a material OAR at both plants counts twice. */
  totalOarPositions: number
  /** Distinct materials among those positions: a material OAR at both plants
   * counts once. Same filters. `null` from a backend that predates the field. */
  uniqueOarMaterials: number | null
  fastMovingCount: number
  slowMovingCount: number
  nonMovingCount: number
  grNotIssued30DayCount: number
  planBreachCount: number
  noPlanCount: number
  reclassificationCandidateCount: number
  valuationIsMocked: boolean
  /** Generated reference plans behind the plan-based counts — 0 unless the
   * backend's I13_REFERENCE_PLANS_ENABLED is on. `null` from a backend that
   * predates the field: unknown, never assumed to be 0. */
  referencePlanCount: number | null
}

/**
 * `GET /i13/grni` — one PO line received at least the GR-not-issued threshold
 * ago with stock not yet issued (FRS FR-6). The per-line form of WATCH's
 * `grNotIssuedFlag`, which is per material and plant. `outstandingQuantity` is
 * what is still in stock out of the line's deliveries.
 */
export interface GrniEntry {
  ledgerId: string
  material: string
  /** MAKT / ZMM065 text, where the backend sends one. */
  materialDescription?: string | null
  plant: string
  /** The MRP type SAP holds on MARC for the material and plant (the backend sends it as-is). */
  mrpType?: string | null
  /** MARA-MEINS, the material's base unit: what the row's quantities are counted in. */
  unit?: string | null
  materialScope: MaterialScope
  prNumber: string | null
  prItem: string | null
  poNumber: string
  poItem: string
  /** Only when the line's PR was raised by a reservation. */
  reservationNumber: string | null
  reservationItem: string | null
  receivedQuantity: number
  issuedQuantity: number
  outstandingQuantity: number
  /** EKPO-MENGE of the PO line (24 Dec 2026). */
  orderedQuantity?: number | null
  /** EKKO-AEDAT: the list is latest PO first. */
  poCreatedOn?: string | null
  deliveryCount: number
  firstGrDate: string | null
  lastGrDate: string
  daysSinceGr: number
  thresholdDays: number
  firstIssueDate: string | null
  lastIssueDate: string | null
  issueMatch: IssueMatch | null
  nextPlannedIssueDate: string | null
  nextPlannedIssueQuantity: number | null
  utilisationStatus: LedgerUtilisationStatus
  /** Months since the last goods receipt (user review, Dec 2026); null from a backend without it. */
  ageBand: GrniAgeBand | null
  /** Due for issue: the plan's next issue date, else 3 months after the last receipt. */
  dueDate: string | null
  /** Past `dueDate`; null from a backend without it. */
  outstanding: boolean | null
}

/** GR not issued: months since the last goods receipt (user review, Dec 2026; backend grni_ageing). */
export const GRNI_AGE_BANDS = ["UP_TO_3M", "3_TO_6M", "6_TO_12M", "OVER_12M"] as const
export type GrniAgeBand = (typeof GRNI_AGE_BANDS)[number]

/** One month of net goods issues and receipts for one material and plant. */
export interface MonthlyConsumption {
  /** `YYYY-MM`. */
  month: string
  issuedQuantity: number
  issueCount: number
  receivedQuantity: number
}

/**
 * `GET /i13/usage-patterns` — month-by-month usage for one material and plant.
 * `months` covers every month of the delivered history, zero months included,
 * so a gap in consumption shows as a gap.
 */
export interface UsagePattern {
  material: string
  /** MAKT / ZMM065 text, where the backend sends one. */
  materialDescription?: string | null
  plant: string
  /** MARA-MEINS: the base unit stock on hand is counted in. */
  unit?: string | null
  /** The MRP type SAP holds on MARC for the material and plant (the backend sends it as-is). */
  mrpType?: string | null
  materialScope: MaterialScope
  agingBand: AgingBand | null
  stockOnHand: number | null
  averageMonthlyConsumption: number | null
  monthsOfCover: number | null
  /** WATCH's inventory turns and days since the last movement of any type. */
  inventoryTurns: number | null
  daysSinceLastMovement: number | null
  issuedQuantityTotal: number
  issueCountTotal: number
  activeMonths: number
  lastIssueMonth: string | null
  months: MonthlyConsumption[]
}

/** `GET /i13/snapshot` — what the OAR screens are being served from. */
export interface I13SnapshotStatus {
  status: "idle" | "building" | "ready" | "failed" | string
  enabled: boolean
  version: number | null
  referenceDate: string | null
  builtAt: string | null
  buildSeconds: number | null
  buildingSince: string | null
  rebuilding: boolean
  lastError: string | null
}

/**
 * `GET /i13/utilisation-ledger` — one reservation item through PR, PO, receipt
 * and issue. Unlike the procurement-anchored ledger, every reservation appears,
 * including those with no purchase requisition — and so does the assistant
 * session its item text (SGTXT) names.
 */
export interface ReservationLedgerRow {
  ledgerId: string
  reservationNumber: string
  reservationItem: string
  material: string
  /** MAKT / ZMM065 text, where the backend sends one. */
  materialDescription?: string | null
  plant: string
  /** The MRP type SAP holds on MARC for the material and plant (the backend sends it as-is). */
  mrpType?: string | null
  /** MARA-MEINS, the material's base unit: what the row's quantities are counted in. */
  unit?: string | null
  reservationQuantity: number | null
  requirementDate: string | null
  prNumber: string | null
  poNumber: string | null
  poItem: string | null
  /** PO line's ordered quantity; null with no PO or when SAP gave none. */
  orderedQuantity: number | null
  receivedQuantity: number | null
  issuedQuantity: number | null
  firstGrDate: string | null
  lastGrDate: string | null
  /** EKET-EINDT of the linked PO line's next schedule line still to deliver. */
  expectedDeliveryDate: string | null
  lastIssueDate: string | null
  lifecycleStatus: string
  sessionId: string | null
  /** The linked session as the requester knows it: `R.../n` for a request line, else the session ID. */
  sessionReference: string | null
  /** The name in the assistant's Requester box. Null for a reservation raised directly in SAP (Non-AI). */
  requesterName: string | null
  /** RKPF-USNAM: the SAP user who created the reservation (Created by). Null where SAP sends none (MII interface, SAP-generated). */
  createdBy?: string | null
  /** The name SAP gives that user (RESB NAME_TEXT), from any reservation the same user created. Null when SAP sends none. */
  createdByName?: string | null
  /** RESB-WEMPF, the goods recipient: free text typed in SAP (a name, ID, role or place). The Requester column, as typed. */
  goodsRecipient?: string | null
  /** Assistant reservations: who was signed in when the assistant ran (real sign-in only). Null otherwise. */
  createdByUser?: string | null
  createdByUserEmail?: string | null
  sgtxt: string | null
  uatSimulated: boolean
  /**
   * Nothing issued, and required before the earliest goods movement held: an
   * issue would predate the data, so the issued quantity is not known.
   */
  issuedBeforeHistory: boolean
  /** The earliest goods movement the platform holds; null when not recorded. */
  movementHistoryStart: string | null
  /** The day SAP made the reservation (RESB-CRDAT); null where SAP sends none. */
  createdDate: string | null
  /** A reservation linked to the assistant whose session recorded a consumption plan. */
  planRecorded: boolean
  /** That plan's window: when the part is needed, as the requester said. */
  plannedStart: string | null
  plannedEnd: string | null
  /**
   * Set on a row served from another environment's imported copy (`prod`,
   * `?source=prod`, the Reservations tab only): its session lives there.
   */
  sourceEnvironment: string | null
  /** The row's verdict and saving -- imported rows only. */
  assessment: ReservationAssessment | null
  /**
   * Imported rows only: the fields (backend names, e.g. `goods_recipient`,
   * `created_by`) the other environment's code does not send yet -- empty
   * because they are missing there, not because SAP left them blank.
   */
  unavailableFields: string[]
}

/**
 * A row's verdict and saving, worked out by the backend on load
 * (`app/initiatives/i13/reservations_import/assess.py`).
 */
export interface ReservationAssessment {
  /** `non_ai`: raised directly in SAP; `ai`: made through the assistant. */
  kind: "non_ai" | "ai"
  /** The pill: We disagree, No concern, Guide only, Not enough to tell, Not judged; Saved, No saving, No record. */
  verdict: string
  /** The Verdict filter class it falls in (`disagree`, `covered`, `ai-saved`, ...). */
  verdictClass: string
  /** One short line under the pill. */
  note: string
  /** Why, in a sentence, with the numbers. */
  reason: string
  savingUnits: number | null
  /** Rand; null when there is a quantity but no price, or no saving. */
  savingValue: number | null
  unitPrice: number | null
  /** The Details panel: each input and result, in order. */
  workings: { label: string; value: string }[]
  /** How the numbers combine, one line each. */
  formula: string[]
  /** How the assistant worked its quantity out, word for word. */
  assistantReason: string | null
}

/**
 * One event in `GET /i13/act/events` -- an ACT event plus the exception it
 * belongs to. A single exception's history omits `exceptionId` because the URL
 * already names it; the portfolio-wide feed cannot.
 */
export interface ActExceptionFeedEvent extends ActExceptionEvent {
  exceptionId: string
}
