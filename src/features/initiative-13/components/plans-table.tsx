"use client"

import Link from "next/link"
import { MessagesSquare } from "lucide-react"

import { EmptyState } from "@/components/shared/empty-state"
import { StatusBadge } from "@/components/shared/status-badge"
import { StickyScrollTable } from "@/components/shared/sticky-scroll-table"
import {
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { ColumnHead } from "@/features/initiative-13/components/ui/column-head"
import { DocNo } from "@/features/initiative-13/components/ui/doc-no"
import { formatApiDate, formatApiDateTime } from "@/lib/api/format"
import type { ConsumptionPlan } from "@/lib/api/i13"
import { EmptyValue } from "@/features/initiative-13/components/empty-value"
import { badgeTone, planIssuedStatus } from "@/features/initiative-13/utils/status-labels"
import { MaterialName } from "@/components/shared/material-name"
import { PersonName } from "@/components/shared/person-name"
import { ownerLabel } from "@/features/initiative-13/utils/owner-label"
import { sapPlantLabel } from "@/lib/shared-data/sap-plants"
import { Qty } from "@/features/initiative-13/components/ui/qty"
import { quantityText } from "@/features/initiative-13/utils/quantity-unit"

/**
 * Consumption plans captured through the assistant — FR-4's record.
 *
 * Every row was stated by a person in a conversation: a purpose, a quantity,
 * and a window. Generated `REFERENCE_CSV`
 * rows, where the backend is configured to read them, are not here, and that
 * separation is the whole value of the screen.
 *
 * ## Why the session column is the important one
 *
 * FR-4 asks for traceability from a plan back to the advice that shaped it. The
 * session identifier is that link. The reservation carries it back through its
 * item text (`RESB.SGTXT`, see the backend's `session_link`), which only arrives
 * with the next SAP extract, so a newly captured plan links forward to its
 * conversation first and to its reservation later. An empty reservation column
 * means that extract has not arrived yet.
 */
export function PlansTable({ plans }: { plans: ConsumptionPlan[] }) {
  if (plans.length === 0) {
    return (
      <EmptyState
        title="No consumption plans have been captured yet."
        description="A plan is recorded when somebody completes the OAR flow in the reservation assistant. Until then, every material and plant reads Non-AI on Acquired vs required."
      />
    )
  }

  return (
    <div className="rounded-xl border border-border">
      {/* Captured was 7%: its date and the capturer's id broke over five lines,
          and the reservation chip ran into Trace (UAT, 25 Nov 2026). */}
      <StickyScrollTable widths={[13, 7, 10, 7, 11, 9, 11, 12, 7, 13]} minWidth={940} wrapCells>
        <TableHeader>
          <TableRow>
            <ColumnHead source="material">Material</ColumnHead>
            <ColumnHead source="plant">Plant</ColumnHead>
            <ColumnHead source="planPurpose">Purpose</ColumnHead>
            <ColumnHead source="planQty" className="text-right">Required qty</ColumnHead>
            <ColumnHead source="planWindow">Window</ColumnHead>
            <ColumnHead
              source="issuedOnReservation"
              className="text-right"
              note="Goods issued against the reservations whose item text carries this plan's session or request ID"
            >
              Issued
            </ColumnHead>
            <ColumnHead source="acquiredVsPlan">Acquired vs required</ColumnHead>
            <ColumnHead source="planReservation">Reservation</ColumnHead>
            <ColumnHead source="planSession">Session</ColumnHead>
            <ColumnHead source="planCaptured">Captured</ColumnHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {plans.map((plan) => (
            <TableRow key={plan.id}>
              <TableCell className="font-medium text-foreground">
                <div className="flex flex-col gap-0.5">
                  <MaterialName material={plan.material} description={plan.materialDescription} />
                </div>
              </TableCell>
              <TableCell className="whitespace-nowrap text-muted-foreground">{sapPlantLabel(plan.plant)}</TableCell>
              <TableCell className="max-w-[260px] whitespace-normal text-foreground">{plan.purpose}</TableCell>
              <TableCell className="text-right text-foreground">
                {/* Rendered as the string the backend sent. A planned quantity
                    round-tripped through a JS number is not the number that was
                    recorded, and this one is read by a compliance engine. */}
                <Qty value={plan.plannedQuantity} unit={plan.unit} />
              </TableCell>
              <TableCell className="text-muted-foreground">
                {plan.windowStart || plan.windowEnd ? (
                  <>
                    {formatApiDate(plan.windowStart)} → {formatApiDate(plan.windowEnd)}
                  </>
                ) : (
                  <span title="No window was given. A plan with no window end cannot breach — there is nothing to measure against.">
                    Not given
                  </span>
                )}
              </TableCell>
              <PlanOutcomeCells plan={plan} />
              <TableCell>
                {plan.reservationNumber ? (
                  // The number alone, as on the Ledger: the heading already says
                  // Reservation, and "Reservation 2071329/1" ran into Session (UAT, 25 Nov 2026).
                  <DocNo number={plan.reservationNumber} item={plan.reservationItem} />
                ) : (
                  <span
                    className="text-muted-foreground"
                    title="Not linked yet: no SAP reservation carrying this plan's reference has been loaded. It appears after the next SAP data load."
                  >
                    Not linked
                  </span>
                )}
              </TableCell>
              <TableCell>
                <Link
                  href={`/assistant/sessions/${encodeURIComponent(plan.sessionId)}`}
                  className="inline-flex items-center gap-1 text-[11px] text-primary underline-offset-4 hover:underline"
                >
                  <MessagesSquare className="size-3" aria-hidden />
                  Trace
                </Link>
              </TableCell>
              <TableCell className="text-muted-foreground">
                {/* The date on one line, the time with who captured it on the next:
                    "16 Nov 2026, 22:53" whole did not fit the column. */}
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="whitespace-nowrap">{capturedParts(plan.capturedAt).day}</span>
                  <span className="truncate text-[11px]">
                    {capturedParts(plan.capturedAt).time} · <CapturedBy id={plan.capturedBy} />
                  </span>
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </StickyScrollTable>
    </div>
  )
}

/** When a plan was captured, as a day and a time, in South African time like the rest of the screen. */
export function capturedParts(iso: string | null | undefined): { day: string; time: string } {
  const full = formatApiDateTime(iso)
  const cut = full.lastIndexOf(", ")
  return cut < 0 ? { day: full, time: "" } : { day: full.slice(0, cut), time: full.slice(cut + 2) }
}

/** A user id the directory has no name for: an Entra object id (a GUID) or a placeholder. */
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Who captured the plan: their name from the user directory. An id it does not
 * know is never printed whole -- a GUID read as a five-line column (UAT,
 * 25 Nov 2026) -- but named as unknown, with the id on hover.
 */
function CapturedBy({ id }: { id: string | null | undefined }) {
  const label = ownerLabel(id)
  if (!label) return null
  if (label !== id) return <span title={id ?? undefined}>{label}</span>
  return (
    <PersonName id={label}>
      <span title={label} className="whitespace-normal">{GUID.test(label) ? "User not in directory" : label}</span>
    </PersonName>
  )
}

/**
 * Issued and status for one plan, as the backend measured them. The issued
 * cell names the reservations it was counted on: a plan matched by its window
 * has none in the Reservation column, which shows SGTXT links only.
 */
function PlanOutcomeCells({ plan }: { plan: ConsumptionPlan }) {
  const status = plan.acquiredVsPlanStatus
  if (!status) {
    return (
      <>
        <TableCell className="text-right">
          <EmptyValue kind="notMeasured" />
        </TableCell>
        <TableCell>
          <EmptyValue kind="notMeasured" />
        </TableCell>
      </>
    )
  }
  const reservations = plan.matchedReservations ?? []
  const variance = plan.acquiredVsPlanVarianceQuantity
  const issued = planIssuedStatus(status, plan.issuedQuantity)
  return (
    <>
      <TableCell className="text-right text-foreground">
        {status === "NO_RESERVATION" ? (
          <EmptyValue kind="noReservationYet" />
        ) : (
          <div className="flex flex-col items-end gap-0.5">
            <Qty value={plan.issuedQuantity} unit={plan.unit} />
            <span className="text-[11px] text-muted-foreground" title={reservations.join(", ")}>
              on {reservations.length === 1 ? reservations[0] : `${reservations.length} reservations`}
            </span>
          </div>
        )}
      </TableCell>
      <TableCell>
        <div className="flex flex-col items-start gap-0.5">
          {/* Allowed to wrap: a badge wider than its column must never run over the next one. */}
          <StatusBadge tone={badgeTone(issued.tone)} className="h-auto py-0.5 leading-tight whitespace-normal">
            {issued.label}
          </StatusBadge>
          {variance !== null && variance !== undefined && Number(variance) !== 0 && (
            <span className="text-[11px] whitespace-nowrap text-muted-foreground">
              {Number(variance) > 0 ? "+" : ""}
              {quantityText(variance, plan.unit)}
            </span>
          )}
        </div>
      </TableCell>
    </>
  )
}

/** A small count badge for the dashboard section header. */
export function CapturedPlanBadge({ count }: { count: number }) {
  return (
    <StatusBadge tone={count > 0 ? "success" : "warning"}>
      {count > 0 ? `${count} captured` : "None captured yet"}
    </StatusBadge>
  )
}
