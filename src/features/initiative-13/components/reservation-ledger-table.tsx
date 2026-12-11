"use client"

import Link from "next/link"
import { MessagesSquare } from "lucide-react"

import { EmptyState } from "@/components/shared/empty-state"
import { EmptyValue } from "@/features/initiative-13/components/empty-value"
import { DataTable, FITTED_TABLE } from "@/features/initiative-13/components/ui/data-table"
import { reservationCreatedBy, reservationRequester } from "@/features/initiative-13/utils/sap-requester"
import { requiredBy } from "@/features/initiative-13/utils/required-by"
import { DocNo } from "@/features/initiative-13/components/ui/doc-no"
import { Qty } from "@/features/initiative-13/components/ui/qty"
import { quantityText } from "@/features/initiative-13/utils/quantity-unit"
import { StatusPill } from "@/features/initiative-13/components/ui/status-pill"
import type { DisplayTone } from "@/features/initiative-13/utils/oar-display"
import { issuedUnknownReason, lifecycleView } from "@/features/initiative-13/utils/reservation-lifecycle"
import {
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { ColumnHead } from "@/features/initiative-13/components/ui/column-head"
import { formatApiDate } from "@/lib/api/format"
import type { ReservationLedgerRow } from "@/lib/api/i13"
import { sapPlantLabel } from "@/lib/shared-data/sap-plants"
import { cn } from "@/lib/utils"
import {
  amount,
  hasSaving,
  verdictKey,
  verdictNote,
  type VerdictEntry,
} from "@/features/initiative-13/utils/verdict-preview"

/** A quantity in the material's base unit (MARA-MEINS); a bare 0 for zero. */
function qty(value: number | null, unit: string | null | undefined) {
  return value === null ? <EmptyValue kind="notRecorded" /> : <Qty value={value} unit={unit} />
}

/** The lifecycle view's own tones, in the pills' vocabulary. */
const LIFECYCLE_TONE: Record<"default" | "success" | "warning", DisplayTone> = {
  default: "primary",
  success: "healthy",
  warning: "caution",
}

/** The row's left edge, in its lifecycle pill's colour. */
const LIFECYCLE_EDGE: Record<"default" | "success" | "warning", string> = {
  default: "shadow-[inset_4px_0_0_var(--action)]",
  success: "shadow-[inset_4px_0_0_var(--healthy)]",
  warning: "shadow-[inset_4px_0_0_var(--caution)]",
}

/**
 * One row per reservation item, and the assistant session its item text names.
 * Drawn like the Procurement lines table: the same fitted frame, compact document numbers and status pills.
 *
 * No PR / PO or receipt columns: an OAR reservation is met from the store's
 * stock, and SAP links it to no purchase (RESB-BANFN is empty) -- the PR that
 * refills the shelf is raised by MRP for the material, not for this
 * reservation. Those columns were empty on nearly every row. The few
 * reservations that did raise their own PR show it under the Stage pill.
 *
 * The **Session** column is the link FR-4 asks for: the requester typed the
 * session ID into the reservation's item text (SGTXT) in SAP, the extract
 * carried it here, and the backend matched it to a real session for the same
 * part. A line of a multi-material request shows as `R.../n` (the request
 * reference the requester typed, and the line), not the line's internal
 * session ID. A reservation marked UAT exists only in the UAT overlay.
 */
export function ReservationLedgerTable({
  rows,
  verdicts,
}: {
  rows: ReservationLedgerRow[]
  /** The Verdict preview for the rows on this page (I13_VERDICT_PREVIEW_FILES); the column shows only with it. */
  verdicts?: Record<string, VerdictEntry> | null
}) {
  if (rows.length === 0) {
    return (
      <EmptyState
        title="No reservations match these filters."
        description="A reservation raised in SAP appears here once a SAP extract carrying it is loaded."
      />
    )
  }

  return (
    <DataTable
      className={FITTED_TABLE}
      widths={verdicts ? [12, 8, 7, 8, 10, 9, 6, 10, 8, 12, 10] : [14, 8, 8, 9, 11, 10, 7, 11, 9, 13]}
      minWidth={verdicts ? 1360 : 1200}
    >
      <TableHeader>
        <TableRow>
          <ColumnHead source="material" className="w-[14%]">Material</ColumnHead>
          <ColumnHead source="reservation" className="w-[8%]">Reservation</ColumnHead>
          {/* Column order (user, 9 Dec 2026): who and when first, then quantity,
              stage, issue and session. Required at stays beside Created at. */}
          <ColumnHead source="created" note="When the reservation was created in SAP (RESB-CRDAT)" className="w-[8%]">
            Created at
          </ColumnHead>
          <ColumnHead
            source="requiredBy"
            note="Assistant: the planned consumption window. Non-AI: SAP's requirement date (RESB-BDTER), as SAP holds it."
            className="w-[9%]"
          >
            Required at
          </ColumnHead>
          <ColumnHead
            className="w-[11%]"
            source="createdBy"
            note="The SAP user who created the reservation (RESB-USNAM), named from SAP's user master (UserDetailsSet), with the user ID underneath. For an assistant reservation, whoever keyed it into SAP with the session ID in its item text."
          >
            Created by
          </ColumnHead>
          <ColumnHead
            className="w-[10%]"
            source="requester"
            note="Who the part is for. Assistant: the name typed in its Requester box. Non-AI: SAP's goods recipient (RESB-WEMPF), exactly as typed in SAP; free text, so it can be a name, a user ID, a role or a place."
          >
            Requester
          </ColumnHead>
          <ColumnHead source="reservedQty" className="w-[7%] text-right">Qty</ColumnHead>
          <ColumnHead source="stage" note="How far the reservation has got: Reserved → PR raised → PO raised → Received → Issued" className="w-[11%] !pl-5">Stage</ColumnHead>
          <ColumnHead
            source="issuedOnReservation"
            className="w-[9%] text-right"
            note="Quantity issued against this reservation (MSEG 201/261, less 202/262 reversals), with the latest issue date (MKPF-BUDAT)"
          >
            Issued
          </ColumnHead>
          {verdicts && (
            <ColumnHead source="verdict" className="w-[12%]" note="What the assistant would have suggested on the day the reservation was created (stock, open POs and 24 months of use as they stood then). We disagree = it would have bought new less than the reservation did, and that much was not used; underneath, the saving: bought new (reserved less stock and open PO that day) less the larger of the suggestion and what was used, at the MBEW price. Covered by stock, used anyway, same or AI higher = No concern.">
              Verdict
            </ColumnHead>
          )}
          <ColumnHead className={verdicts ? "w-[10%]" : "w-[13%]"} source="sessionItemText">Session (item text)</ColumnHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.ledgerId}>
            <TableCell className={cn("text-foreground", LIFECYCLE_EDGE[lifecycleView(row.lifecycleStatus).tone])}>
              <div className="flex min-w-0 flex-col gap-0.5">
                {row.materialDescription ? (
                  <>
                    <span className="line-clamp-2 font-semibold [overflow-wrap:anywhere]" title={row.materialDescription}>
                      {row.materialDescription}
                    </span>
                    <span className="text-[11px] text-muted-foreground">{row.material}</span>
                  </>
                ) : (
                  <span className="font-medium">{row.material}</span>
                )}
                <span className="text-[11px] whitespace-nowrap text-muted-foreground">{sapPlantLabel(row.plant)}</span>
              </div>
            </TableCell>
            <TableCell>
              <DocNo number={row.reservationNumber} item={row.reservationItem} />
            </TableCell>
            <TableCell className="whitespace-nowrap text-muted-foreground" title="Created on (RESB-CRDAT)">
              {row.createdDate ? (
                formatApiDate(row.createdDate)
              ) : (
                <span className="text-[11px]" title="SAP sent no created date (RESB-CRDAT) for this reservation">
                  Not recorded
                </span>
              )}
            </TableCell>
            <TableCell className="whitespace-normal">
              <RequiredAtCell row={row} />
            </TableCell>
            <TableCell className="whitespace-normal">
              <CreatedByCell row={row} />
            </TableCell>
            <TableCell className="whitespace-normal">
              <RequesterCell row={row} />
            </TableCell>
            <TableCell className="text-right font-semibold text-foreground">{qty(row.reservationQuantity, row.unit)}</TableCell>
            <TableCell className="!pl-5">
              <div className="flex flex-col items-start gap-1">
                <LifecyclePill status={row.lifecycleStatus} />
                <OwnProcurement row={row} />
              </div>
            </TableCell>
            <IssuedCell row={row} />
            {verdicts && (
              <TableCell className="whitespace-normal">
                <VerdictCell row={row} entry={verdicts[verdictKey(row.reservationNumber, row.reservationItem)]} />
              </TableCell>
            )}
            <TableCell>
              {row.sessionId ? (
                <Link
                  href={`/assistant/sessions/${encodeURIComponent(row.sessionId)}`}
                  className="inline-flex items-center gap-1 font-mono text-[11px] text-action underline-offset-4 hover:underline"
                >
                  <MessagesSquare className="size-3" aria-hidden />
                  {row.sessionReference ?? row.sessionId}
                </Link>
              ) : (
                // Non-AI (8 Dec 2026, was "No session"): raised directly in
                // SAP. Its item text, when SAP has one, stays as a grey line.
                <div className="flex flex-col gap-0.5">
                  <span className="text-xs text-muted-foreground" title="Raised directly in SAP, not through the assistant">
                    Non-AI
                  </span>
                  {row.sgtxt && (
                    <span
                      className="text-[11px] text-muted-foreground/80"
                      title="The reservation's item text (RESB-SGTXT), as typed in SAP. It names no session ID."
                    >
                      &ldquo;{row.sgtxt}&rdquo;
                    </span>
                  )}
                </div>
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </DataTable>
  )
}

/**
 * Requester (user, 7 Dec 2026): the name typed in the assistant for a
 * reservation made through it; otherwise SAP's goods recipient (RESB-WEMPF),
 * shown exactly as typed. See `reservationRequester`.
 */
function RequesterCell({ row }: { row: ReservationLedgerRow }) {
  const requester = reservationRequester(row)
  if (requester.kind === "none") {
    return (
      <span className="text-[11px] text-muted-foreground" title={requester.hint}>
        {requester.text}
      </span>
    )
  }
  return (
    <span
      className="text-[11px] text-foreground [overflow-wrap:anywhere]"
      title={
        requester.kind === "assistant"
          ? "As typed in the assistant's Requester box."
          : "SAP's goods recipient (RESB-WEMPF), as typed in SAP."
      }
    >
      {requester.text}
    </span>
  )
}

/**
 * Required at (user, 9 Dec 2026). See `requiredBy`: an assistant reservation's
 * planned consumption window; otherwise SAP's requirement date (RESB-BDTER) as
 * it is, or Not recorded when SAP sent none.
 */
function RequiredAtCell({ row }: { row: ReservationLedgerRow }) {
  const required = requiredBy(row)
  if (required.kind === "none") {
    return (
      <span className="text-[11px] text-muted-foreground" title={required.hint}>
        {required.text}
      </span>
    )
  }
  return (
    <span
      className="text-muted-foreground [overflow-wrap:anywhere]"
      title={
        required.kind === "plan"
          ? "The consumption window planned in the assistant."
          : "Requirement date (RESB-BDTER), as SAP holds it."
      }
    >
      {required.text}
    </span>
  )
}

/**
 * Created by (user, 9 Dec 2026). See `reservationCreatedBy`: the SAP user who
 * created the reservation (RESB-USNAM), by SAP's name for them with the ID
 * underneath -- for an assistant reservation too. Not recorded on reservations
 * made through the MII interface or generated by SAP itself.
 */
function CreatedByCell({ row }: { row: ReservationLedgerRow }) {
  const createdBy = reservationCreatedBy(row)
  if (!createdBy) {
    return (
      <span
        className="text-[11px] text-muted-foreground"
        title="SAP sent no user for this reservation (RESB-USNAM): made through an interface (MII) or generated by SAP itself."
      >
        Not recorded
      </span>
    )
  }
  return (
    <span
      className="flex flex-col gap-0.5"
      title={
"The SAP user who created the reservation (RESB-USNAM), named from SAP's user master (UserDetailsSet)."
      }
    >
      <span className="text-[11px] text-foreground [overflow-wrap:anywhere]">{createdBy.name}</span>
      {createdBy.detail ? (
        <span className="text-[10px] text-muted-foreground [overflow-wrap:anywhere]">{createdBy.detail}</span>
      ) : null}
    </span>
  )
}

/**
 * Issued, with the latest issue date underneath -- or "Before history" when it
 * cannot be known (the reservation predates the movement history). Exact: SAP
 * records every issue against its reservation (MSEG-RSNUM/RSPOS).
 */
function IssuedCell({ row }: { row: ReservationLedgerRow }) {
  const unknown = issuedUnknownReason(row)
  if (unknown) {
    return (
      <TableCell className="text-right">
        <EmptyValue kind="beforeHistory" title={unknown} />
      </TableCell>
    )
  }
  return (
    <TableCell className="text-right">
      <div className="flex flex-col items-end gap-0.5">
        <span className="font-semibold tabular-nums text-foreground">{qty(row.issuedQuantity, row.unit)}</span>
        {row.lastIssueDate ? (
          <span className="whitespace-nowrap text-xs text-muted-foreground">{formatApiDate(row.lastIssueDate)}</span>
        ) : (
          <span className="text-xs text-muted-foreground">Not issued yet</span>
        )}
      </div>
    </TableCell>
  )
}

/**
 * The PR this reservation raised itself, its PO and what arrived on it --
 * only for the few that have one (RESB-BANFN filled). A stock reservation
 * shows nothing here: it never needed a purchase.
 */
function OwnProcurement({ row }: { row: ReservationLedgerRow }) {
  if (!row.prNumber && !row.poNumber) return null
  const received = row.receivedQuantity ?? 0
  return (
    <div className="flex flex-col items-start gap-0.5 text-[11px] text-muted-foreground">
      <span className="flex flex-wrap items-center gap-1">
        {row.prNumber && (
          <>
            PR <DocNo number={row.prNumber} />
          </>
        )}
        {row.poNumber && (
          <>
            PO <DocNo number={row.poNumber} item={row.poItem} />
          </>
        )}
      </span>
      {received > 0 && (
        <span className="whitespace-nowrap">
          {quantityText(received, row.unit)} received{row.lastGrDate ? ` · ${formatApiDate(row.lastGrDate)}` : ""}
        </span>
      )}
    </div>
  )
}

/** The lifecycle as a label that never claims more than the data shows, explained on hover. */
function LifecyclePill({ status }: { status: string }) {
  const view = lifecycleView(status)
  return (
    <StatusPill
      tone={LIFECYCLE_TONE[view.tone]}
      title={view.explanation || undefined}
      className="h-auto py-0.5 leading-tight whitespace-normal"
    >
      {view.label}
    </StatusPill>
  )
}

/**
 * The Verdict preview for one reservation: I08's words, with the saving -- or
 * why there is none -- underneath. The assistant's own working is on hover.
 */
function VerdictCell({ row, entry }: { row: ReservationLedgerRow; entry: VerdictEntry | undefined }) {
  if (row.sessionId) {
    return (
      <span className="text-[11px] text-muted-foreground" title="Raised through the assistant: its own suggestion and saving are on the session.">
        Via assistant
      </span>
    )
  }
  if (!entry) {
    return (
      <span
        className="text-[11px] text-muted-foreground"
        title="Not judged: raised before 1 Oct 2026 or without a created date, a reagent / production material, or not in the prod results loaded."
      >
        NA
      </span>
    )
  }
  return <VerdictSummary entry={entry} />
}

/**
 * The verdict pill and one line under it: the saving in red (money the
 * assistant would have saved), anything else in green. The full reason --
 * bought new, available, the sum -- is on hover, with the assistant's working.
 */
export function VerdictSummary({ entry, full = false }: { entry: VerdictEntry; full?: boolean }) {
  const disagrees = entry.verdict === "We disagree"
  const pill = disagrees || entry.verdict === "No concern"
  const saved = hasSaving(entry)
  const title = [entry.savingReason, entry.reason && `How the assistant worked it out: ${entry.reason}`]
    .filter(Boolean)
    .join("\n\n")
  return (
    <div className="flex flex-col items-start gap-1" title={title || undefined}>
      {pill ? (
        <span
          className={cn(
            "inline-flex w-fit min-h-[22px] items-center rounded-md border px-2 py-0.5 text-xs leading-tight font-semibold",
            disagrees && "border-destructive/30 bg-destructive/10 text-destructive",
            !disagrees && "border-border bg-muted/40 text-muted-foreground",
          )}
        >
          {entry.verdict}
        </span>
      ) : (
        <span className="text-xs font-medium text-muted-foreground">{entry.verdict}</span>
      )}
      <span className={cn("text-[11px] leading-snug font-semibold", saved ? "text-destructive" : "text-success")}>
        {verdictNote(entry)}
      </span>
      {full ? (
        <span className="text-[11px] leading-snug text-muted-foreground">{entry.savingReason}</span>
      ) : (
        entry.suggested !== null && (
          <span className="text-[10px] text-muted-foreground">
            Reserved {amount(entry.reserved)}
            {entry.boughtNew !== null && <> · bought new {amount(entry.boughtNew)}</>} · AI {amount(entry.suggested)}
          </span>
        )
      )}
    </div>
  )
}
