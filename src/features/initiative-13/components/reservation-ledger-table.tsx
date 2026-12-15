"use client"

import { Fragment, useState } from "react"
import Link from "next/link"
import { ChevronDown, MessagesSquare } from "lucide-react"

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
import { rand, savingTone } from "@/features/initiative-13/utils/reservation-assessment"
import type { ReservationAssessment } from "@/lib/api/i13-types"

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
export function ReservationLedgerTable({ rows }: { rows: ReservationLedgerRow[] }) {
  if (rows.length === 0) {
    return (
      <EmptyState
        title="No reservations match these filters."
        description="A reservation raised in SAP appears here once a SAP extract carrying it is loaded."
      />
    )
  }
  // Rows from prod's imported copy carry a verdict and saving (15 Dec 2026):
  // the Session column becomes Session / Verdict and a Saving column ends the
  // row. The other columns stay exactly as they are.
  const judged = rows.some((r) => r.assessment)
  const columns = judged ? 11 : 10

  return (
    <DataTable
      className={FITTED_TABLE}
      widths={judged ? [12, 8, 7, 7, 9, 8, 6, 9, 7, 16, 11] : [14, 8, 8, 9, 11, 10, 7, 11, 9, 13]}
      minWidth={judged ? 1020 : 1200}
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
          {judged ? (
            <ColumnHead
              source="sessionVerdict"
              className="w-[15%]"
              note="Assistant: the session its item text names. Non-AI: the verdict on what the assistant would have suggested the day the reservation was created (stock, open POs and 24 months of use as they stood then). We disagree = it would have bought new less than the reservation did, and that much was not used. Details opens the numbers."
            >
              Session / Verdict
            </ColumnHead>
          ) : (
            <ColumnHead className="w-[13%]" source="sessionItemText">Session (item text)</ColumnHead>
          )}
          {judged && (
            <ColumnHead
              source="saving"
              className="w-[10%] text-right"
              note="Non-AI, red: what the assistant's quantity would have saved. Assistant, green: what it saved -- what the requester said they needed less what was locked or reserved. At the MBEW unit price."
            >
              Saving
            </ColumnHead>
          )}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row, index) => (
          <LedgerRow key={`${row.ledgerId}-${index}`} row={row} judged={judged} columns={columns} />
        ))}
      </TableBody>
    </DataTable>
  )
}

function LedgerRow({ row, judged, columns }: { row: ReservationLedgerRow; judged: boolean; columns: number }) {
  const [open, setOpen] = useState(false)
  const a = row.assessment
  return (
    <Fragment>
      <TableRow data-state={open ? "selected" : undefined}>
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
        <TableCell className="whitespace-normal">
          <div className="flex flex-col items-start gap-1.5">
            <SessionCell row={row} />
            {a && <VerdictSummary assessment={a} />}
            {a && (
              <button
                type="button"
                onClick={() => setOpen((o) => !o)}
                aria-expanded={open}
                className="inline-flex items-center gap-0.5 text-[11px] font-medium text-action underline-offset-4 hover:underline"
              >
                <ChevronDown className={cn("size-3 transition-transform", open && "rotate-180")} aria-hidden />
                {open ? "Hide details" : "Details"}
              </button>
            )}
          </div>
        </TableCell>
        {judged && (
          <TableCell className="text-right whitespace-normal">{a ? <SavingCell assessment={a} /> : null}</TableCell>
        )}
      </TableRow>
      {open && a && (
        <TableRow className="bg-muted/30 hover:bg-muted/30">
          <TableCell colSpan={columns} className="whitespace-normal">
            <DetailsPanel assessment={a} />
          </TableCell>
        </TableRow>
      )}
    </Fragment>
  )
}

/**
 * The session its item text names -- a link to it here, plain text for a
 * session that lives in another environment (prod's imported rows) -- or
 * Non-AI with SAP's item text underneath.
 */
function SessionCell({ row }: { row: ReservationLedgerRow }) {
  if (row.sessionId) {
    const label = row.sessionReference ?? row.sessionId
    if (row.sourceEnvironment) {
      return (
        <span
          className="inline-flex items-center gap-1 font-mono text-[11px] text-foreground"
          title={`An assistant session on ${row.sourceEnvironment}: open it there.`}
        >
          <MessagesSquare className="size-3" aria-hidden />
          {label}
        </span>
      )
    }
    return (
      <Link
        href={`/assistant/sessions/${encodeURIComponent(row.sessionId)}`}
        className="inline-flex items-center gap-1 font-mono text-[11px] text-action underline-offset-4 hover:underline"
      >
        <MessagesSquare className="size-3" aria-hidden />
        {label}
      </Link>
    )
  }
  // Non-AI (8 Dec 2026, was "No session"): raised directly in
  // SAP. Its item text, when SAP has one, stays as a grey line.
  return (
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
  )
}

/**
 * A cell on an imported row (`?source=prod`) whose field the other
 * environment's code does not send yet (15 Dec 2026): the column stays, the
 * cell says so. The next export after that environment is updated fills it.
 */
function NotInCopyYet({ row, field }: { row: ReservationLedgerRow; field: string }) {
  const source = row.sourceEnvironment ?? "the source"
  return (
    <span
      className="text-[11px] italic text-muted-foreground"
      title={`The ${source} copy does not carry ${field} yet: ${source} runs an older version. It fills in on the next export once ${source} is updated.`}
    >
      Not in {source} copy yet
    </span>
  )
}

/**
 * Requester (user, 7 Dec 2026): the name typed in the assistant for a
 * reservation made through it; otherwise SAP's goods recipient (RESB-WEMPF),
 * shown exactly as typed. See `reservationRequester`.
 */
function RequesterCell({ row }: { row: ReservationLedgerRow }) {
  if (!row.sessionId && row.unavailableFields.includes("goods_recipient")) {
    return <NotInCopyYet row={row} field="the goods recipient (RESB-WEMPF)" />
  }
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
  if (row.unavailableFields.includes("created_by")) {
    return <NotInCopyYet row={row} field="the SAP user who created it (RESB-USNAM)" />
  }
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
 * The verdict pill and one line under it: red where the assistant would have
 * saved money on a Non-AI reservation, green where it saved money or there is
 * no concern. The full reason is on hover and in Details.
 */
function VerdictSummary({ assessment: a }: { assessment: ReservationAssessment }) {
  const tone = savingTone(a)
  const pill = a.verdictClass === "disagree" || a.verdictClass === "ai-saved" || a.verdict === "No concern"
  return (
    <div className="flex flex-col items-start gap-1" title={a.reason}>
      {pill ? (
        <span
          className={cn(
            "inline-flex w-fit min-h-[22px] items-center rounded-md border px-2 py-0.5 text-xs leading-tight font-semibold",
            tone === "missed" && "border-destructive/30 bg-destructive/10 text-destructive",
            tone === "saved" && "border-success/30 bg-success/10 text-success",
            tone === "none" && "border-border bg-muted/40 text-muted-foreground",
          )}
        >
          {a.verdict}
        </span>
      ) : (
        <span className="text-xs font-medium text-muted-foreground">{a.verdict}</span>
      )}
      <span
        className={cn(
          "text-[11px] leading-snug font-semibold",
          tone === "missed" ? "text-destructive" : a.verdictClass === "not-judged" || a.verdictClass === "ai-no-record" ? "text-muted-foreground" : "text-success",
        )}
      >
        {a.note}
      </span>
    </div>
  )
}

/** The Saving column: red for a Non-AI saving missed, green for one the assistant made. */
function SavingCell({ assessment: a }: { assessment: ReservationAssessment }) {
  const tone = savingTone(a)
  if (tone === "none") {
    return <span className="text-[11px] text-muted-foreground">{a.verdictClass === "not-judged" || a.verdictClass === "ai-no-record" ? "—" : "No saving"}</span>
  }
  const colour = tone === "missed" ? "text-destructive" : "text-success"
  return (
    <div className="flex flex-col items-end gap-0.5" title={a.reason}>
      <span className={cn("text-sm font-semibold tabular-nums", colour)}>
        {a.savingValue !== null ? rand(a.savingValue) : "No price"}
      </span>
      <span className="text-[10px] text-muted-foreground">
        {tone === "missed" ? "could have saved" : "saved"}
        {a.unitPrice !== null && a.unitPrice > 0 ? ` · at ${rand(a.unitPrice)}` : ""}
      </span>
    </div>
  )
}

/** Under the row: every number behind the verdict and saving, and how they combine. */
function DetailsPanel({ assessment: a }: { assessment: ReservationAssessment }) {
  return (
    <div className="grid gap-4 py-1 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="flex flex-col gap-2">
        <span className="text-xs font-semibold text-foreground">
          {a.kind === "ai" ? "What the assistant saved" : "What the assistant would have suggested that day"}
        </span>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-3">
          {a.workings.map((w) => (
            <div key={w.label} className="flex flex-col">
              <dt className="text-[10px] text-muted-foreground">{w.label}</dt>
              <dd className="text-xs font-medium tabular-nums text-foreground">{w.value}</dd>
            </div>
          ))}
        </dl>
        <p className="text-xs leading-snug text-foreground">{a.reason}</p>
      </div>
      <div className="flex flex-col gap-2">
        {a.formula.length > 0 && (
          <>
            <span className="text-xs font-semibold text-foreground">How it is worked out</span>
            <ul className="list-disc space-y-0.5 pl-4 text-[11px] leading-snug text-muted-foreground">
              {a.formula.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          </>
        )}
        {a.assistantReason && (
          <>
            <span className="text-xs font-semibold text-foreground">The assistant&apos;s working</span>
            <p className="text-[11px] leading-snug text-muted-foreground">{a.assistantReason}</p>
          </>
        )}
      </div>
    </div>
  )
}
