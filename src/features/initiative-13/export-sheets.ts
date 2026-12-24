"use server"

import {
  getI13ActExceptionsList,
  getI13ConsumptionPlansList,
  getI13Grni,
  getI13LedgerList,
  getI13ReservationLedgerList,
  getI13UsagePatterns,
} from "@/lib/api/i13"
import { fetchUpTo } from "@/features/initiative-13/export-fetch"
import type { ExportCell } from "@/lib/export-excel"
import type {
  ActExceptionFilters,
  LedgerFilters,
  ProcurementLedgerFilters,
  ReservationLedgerFilters,
} from "@/features/initiative-13/data/live-loaders"
import { createdRangeQuery, poCreatedRangeQuery, requiredRangeQuery } from "@/features/initiative-13/utils/created-range"
import { GRNI_AGE_BAND_LABELS, grniAgeBand } from "@/features/initiative-13/utils/grni-ageing"
import { PROCUREMENT_STATUS_LABELS } from "@/features/initiative-13/utils/delivery-status"
import { OWNER_SOURCE_LABEL, SENT_TO_HOD_LABEL, ownerView } from "@/features/initiative-13/utils/owner-label"
import { requiredByText } from "@/features/initiative-13/utils/required-by"
import { aiQuery, lifecycleView, reservationStatusQuery } from "@/features/initiative-13/utils/reservation-lifecycle"
import { reservationCreatedBy, reservationRequester } from "@/features/initiative-13/utils/sap-requester"
import {
  AGING_BAND_LABEL,
  EXCEPTION_STATUS_LABEL,
  EXCEPTION_TYPE_LABEL,
  planIssuedStatus,
} from "@/features/initiative-13/utils/status-labels"
import { monthLabel } from "@/features/initiative-13/utils/usage-pattern"

/**
 * The Excel exports of the screens that had none (UAT, 25 Nov 2026): Usage
 * pattern, 30-Day GR-not-issued, both Ledger tabs, Exceptions and Captured
 * plans. As Server Actions, like `export-actions.ts`.
 *
 * Every export is the first `EXPORT_ROW_LIMIT` rows the screen's filters match
 * (user, 10 Dec 2026), not the 25 on screen, in the screen's own order and
 * fetched several pages at once (`fetchUpTo`). Each returns the sheet ready for
 * `downloadExcel` -- headers, flat rows and the full count, so the button can
 * say how much was left out -- and only what the file holds crosses to the
 * browser. Read-only.
 */

export type Sheet = {
  headers: string[]
  rows: ExportCell[][]
  /** Every row the filters match; the sheet holds at most `EXPORT_ROW_LIMIT` of them. */
  total: number | null
}

const scope = (filters: LedgerFilters) => ({
  plant: filters.plant || undefined,
  material: filters.material || undefined,
})

const reservation = (number: string | null | undefined, item: string | null | undefined) =>
  number ? (item ? `${number}/${item}` : number) : null

/** Usage pattern: one row per material and plant, a column per month of history. */
export async function exportUsageSheet(filters: LedgerFilters & { agingBand?: string } = {}): Promise<Sheet> {
  const { rows, total } = await fetchUpTo(
    (limit, offset) =>
      getI13UsagePatterns({ ...scope(filters), agingBand: filters.agingBand || undefined, limit, offset }),
    2000
  )
  const months = rows.find((r) => r.months.length > 0)?.months.map((m) => m.month) ?? []
  return {
    total,
    headers: [
      "Material",
      "Description",
      "Plant",
      "MRP type",
      "Aging band",
      "Stock on hand",
      "Unit",
      "Issued in history",
      "Active months",
      "Last issue month",
      ...months.map((m) => `Issued ${monthLabel(m)}`),
    ],
    rows: rows.map((r) => {
      const byMonth = new Map(r.months.map((m) => [m.month, m.issuedQuantity]))
      return [
        r.material,
        r.materialDescription ?? null,
        r.plant,
      r.mrpType ?? null,
        r.agingBand ? (AGING_BAND_LABEL[r.agingBand] ?? r.agingBand) : null,
        r.stockOnHand,
        r.unit ?? null,
        r.issuedQuantityTotal,
        r.activeMonths,
        r.lastIssueMonth ? monthLabel(r.lastIssueMonth) : null,
        ...months.map((m) => byMonth.get(m) ?? 0),
      ]
    }),
  }
}

/** 30-Day GR-not-issued: one row per PO line, oldest receipt first. */
export async function exportGrniSheet(
  filters: LedgerFilters & { ageBand?: string; outstanding?: string } = {}
): Promise<Sheet> {
  const { rows, total } = await fetchUpTo(
    (limit, offset) =>
      getI13Grni({
        ...scope(filters),
        ageBand: grniAgeBand(filters.ageBand),
        outstanding: filters.outstanding === "yes" ? true : undefined,
        limit,
        offset,
      }),
    1000
  )
  return {
    total,
    headers: [
      "Material",
      "Description",
      "Plant",
      "MRP type",
      "PO",
      "PR",
      "Reservation",
      "Received qty",
      "Issued qty",
      "Not issued qty",
      // MARA-MEINS: the unit every quantity on the row is in (9 Dec 2026).
      "Unit",
      "First receipt",
      "Last receipt",
      "Days since receipt",
      // Ageing (user review, Dec 2026): sent plant-wise to the users.
      "Ageing",
      "Due for issue",
      "Outstanding",
    ],
    rows: rows.map((r) => [
      r.material,
      r.materialDescription ?? null,
      r.plant,
      r.mrpType ?? null,
      reservation(r.poNumber, r.poItem),
      reservation(r.prNumber, r.prItem),
      reservation(r.reservationNumber, r.reservationItem),
      r.receivedQuantity,
      r.issuedQuantity,
      r.outstandingQuantity,
      r.unit ?? null,
      r.firstGrDate,
      r.lastGrDate,
      r.daysSinceGr,
      r.ageBand ? GRNI_AGE_BAND_LABELS[r.ageBand] : null,
      r.dueDate,
      r.outstanding === null ? null : r.outstanding ? "Yes" : "No",
    ]),
  }
}

/** Ledger, Reservations tab: the first `EXPORT_ROW_LIMIT` reservation items, newest first. */
export async function exportReservationLedgerSheet(filters: ReservationLedgerFilters = {}): Promise<Sheet> {
  const number = filters.reservation?.trim()
  const { rows, total } = await fetchUpTo(
    (limit, offset) =>
      getI13ReservationLedgerList({
        ...scope(filters),
        sessionId: filters.session || undefined,
        reservationNumber: number ? (/^\d+$/.test(number) ? number.replace(/^0+(?=\d)/, "") : number) : undefined,
        lifecycleStatus: reservationStatusQuery(filters.reservationStatus, filters.issued),
        ai: aiQuery(filters.origin),
        ...createdRangeQuery(filters.createdFrom, filters.createdTo),
        ...requiredRangeQuery(filters.requiredFrom, filters.requiredTo),
        source: filters.source || undefined,
        verdict: filters.source ? filters.verdict || undefined : undefined,
        limit,
        offset,
      }),
    1000
  )
  // Rows from prod's imported copy carry a verdict and saving: two more columns.
  const judged = rows.some((r) => r.assessment)
  return {
    total,
    headers: [
      "Material",
      "Description",
      "Plant",
      "MRP type",
      "Reservation",
      // As the screen (9 Dec 2026): RESB-CRDAT, then the assistant's window or RESB-BDTER.
      "Created at",
      "Required at",
      "SAP requirement date",
      "Qty",
      "Issued qty",
      // MARA-MEINS: the unit every quantity on the row is in (9 Dec 2026).
      "Unit",
      "Last issue",
      "Stage",
      "Session",
      "Item text",
      "Requester",
      "Created by",
      "Created by (SAP user)",
      ...(judged ? ["Verdict", "Why", "Saving (R)"] : []),
    ],
    rows: rows.map((r) => [
      r.material,
      r.materialDescription ?? null,
      r.plant,
      r.mrpType ?? null,
      reservation(r.reservationNumber, r.reservationItem),
      r.createdDate,
      requiredByText(r),
      r.requirementDate,
      r.reservationQuantity,
      r.issuedQuantity,
      r.unit ?? null,
      r.lastIssueDate,
      lifecycleView(r.lifecycleStatus).label,
      // As the screen says it: Non-AI when no assistant session is behind it.
      r.sessionReference ?? r.sessionId ?? "Non-AI",
      r.sgtxt,
      // Assistant: its Requester box. Non-AI: RESB-WEMPF as typed in SAP (as the table shows it).
      reservationRequester(r).text,
      // RESB-USNAM by SAP's name for them (UserDetailsSet), assistant and Non-AI alike.
      reservationCreatedBy(r)?.name ?? null,
      // RESB-USNAM as SAP holds it, on every row.
      r.createdBy ?? null,
      ...(judged
        ? [
            r.assessment ? `${r.assessment.verdict} · ${r.assessment.note}` : null,
            r.assessment?.reason ?? null,
            r.assessment?.savingValue ?? null,
          ]
        : []),
    ]),
  }
}

/** Ledger, Procurement lines tab: the first `EXPORT_ROW_LIMIT` PO / PR lines, newest first. */
export async function exportProcurementLinesSheet(filters: ProcurementLedgerFilters = {}): Promise<Sheet> {
  const { rows, total } = await fetchUpTo(
    (limit, offset) =>
      getI13LedgerList({
        ...scope(filters),
        procurementStatus: filters.procurementStatus || undefined,
        utilisationStatus: filters.utilisationStatus || undefined,
        deliveryStatus: filters.deliveryStatus || undefined,
        document: filters.document || undefined,
        hasReservation:
          filters.reservationCreated === "yes" ? true : filters.reservationCreated === "no" ? false : undefined,
        ...createdRangeQuery(filters.createdFrom, filters.createdTo),
        ...poCreatedRangeQuery(filters.poCreatedFrom, filters.poCreatedTo),
        limit,
        offset,
      }),
    1000
  )
  return {
    total,
    headers: [
      "Material",
      "Description",
      "Plant",
      "MRP type",
      "PO",
      "PR",
      // EBAN-BADAT and EBAN-ERNAM: the user's name where SAP's user master
      // has one, else the ID, with the ID on its own beside it (8 Dec 2026).
      "PR created at",
      "PR created by",
      "PR created by (SAP user)",
      "Reservation",
      "Ordered qty",
      "Received qty",
      "Issued qty",
      // MARA-MEINS: the unit every quantity on the row is in (9 Dec 2026).
      "Unit",
      "First receipt",
      "Latest receipt",
      "Expected delivery",
      "Procurement",
      // EKKO-AEDAT (24 Dec 2026), then EKKO-ERNAM by the same rule as PR created by (8 Dec 2026).
      "PO created at",
      "PO created by",
      "PO created by (SAP user)",
    ],
    rows: rows.map((r) => [
      r.material,
      r.materialDescription ?? null,
      r.plant,
      r.mrpType ?? null,
      reservation(r.poNumber, r.poItem),
      reservation(r.prNumber, r.prItem),
      r.prCreatedOn ?? null,
      r.prCreatedByName ?? r.prCreatedBy ?? null,
      r.prCreatedBy ?? null,
      reservation(r.reservationNumber, r.reservationItem),
      r.orderedQuantity,
      r.receivedQuantity,
      r.issuedQuantity,
      r.unit ?? null,
      r.firstGrDate,
      r.latestGrDate,
      r.expectedDeliveryDate,
      PROCUREMENT_STATUS_LABELS[r.procurementStatus] ?? r.procurementStatus,
      r.poCreatedOn ?? null,
      r.poCreatedByName ?? r.poCreatedBy ?? null,
      r.poCreatedBy ?? null,
    ]),
  }
}

/** Exceptions: the queue the filters show -- the open ones unless a status is picked, as on screen. */
export async function exportExceptionsSheet(filters: ActExceptionFilters = {}): Promise<Sheet> {
  const { rows, total } = await fetchUpTo(
    (limit, offset) =>
      getI13ActExceptionsList({
        ...scope(filters),
        type: filters.type || undefined,
        status: filters.status || undefined,
        openOnly: !filters.status,
        limit,
        offset,
      }),
    5000
  )
  return {
    total,
    headers: [
      "Exception",
      "Type",
      "Status",
      "Material",
      "Description",
      "Plant",
      "MRP type",
      "Reservation",
      "Session",
      // Who owns it (11 Dec 2026): SAP's name, the ID as SAP or the assistant holds it, where they came
      // from, and whether a notification reaches them.
      "Owner",
      "Owner ID",
      "Owner source",
      "Can be notified",
      "Detected",
      "Due",
      "Escalated",
      "Closed",
      "Reason",
    ],
    rows: rows.map((r) => [
      r.exceptionId,
      EXCEPTION_TYPE_LABEL[r.exceptionType] ?? r.exceptionType,
      EXCEPTION_STATUS_LABEL[r.status] ?? r.status,
      r.material,
      r.materialDescription ?? null,
      r.plant,
      r.mrpType ?? null,
      reservation(r.reservationNumber, r.reservationItem),
      r.sessionId,
      ownerText(r),
      r.ownerRequesterId,
      r.ownerSource ? OWNER_SOURCE_LABEL[r.ownerSource] : null,
      r.ownerReachable == null ? null : r.ownerReachable ? "Yes" : "No",
      r.detectedAt,
      r.requesterDueAt,
      r.escalatedAt,
      r.resolvedAt,
      r.reason,
    ]),
  }
}

/** The dashboard's Captured plans tab: every plan captured in the assistant. */
export async function exportCapturedPlansSheet(filters: LedgerFilters = {}): Promise<Sheet> {
  const { rows, total } = await fetchUpTo(
    (limit, offset) => getI13ConsumptionPlansList({ ...scope(filters), limit, offset }),
    500
  )
  return {
    total,
    headers: [
      "Material",
      "Description",
      "Plant",
      "MRP type",
      "Purpose",
      "Required qty",
      // MARA-MEINS: the unit every quantity on the row is in (9 Dec 2026).
      "Unit",
      "Window start",
      "Window end",
      "Issued qty",
      "Acquired vs required",
      "Reservation",
      "Session",
      "Captured",
      "Captured by",
    ],
    rows: rows.map((r) => [
      r.material,
      r.materialDescription ?? null,
      r.plant,
      r.mrpType ?? null,
      r.purpose,
      r.plannedQuantity,
      r.unit ?? null,
      r.windowStart,
      r.windowEnd,
      r.acquiredVsPlanStatus === "NO_RESERVATION" ? null : (r.issuedQuantity ?? null),
      r.acquiredVsPlanStatus ? planIssuedStatus(r.acquiredVsPlanStatus, r.issuedQuantity).label : "Not measured",
      reservation(r.reservationNumber, r.reservationItem) ?? "Not linked",
      r.sessionId,
      r.capturedAt,
      r.capturedBy,
    ]),
  }
}

/** The Owner column as the board shows it, in words (no name lookup on the server). */
function ownerText(exception: Parameters<typeof ownerView>[0]): string | null {
  const view = ownerView(exception)
  if (view.kind === "sentToHod") return SENT_TO_HOD_LABEL
  if (view.kind === "unresolved") return null
  return view.text
}
