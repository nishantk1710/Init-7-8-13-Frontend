"use client"

import { Fragment, useState, useTransition } from "react"
import Link from "next/link"
import { CircleHelp, MessagesSquare } from "lucide-react"
import { toast } from "sonner"

import { EmptyState } from "@/components/shared/empty-state"
import { EmptyValue } from "@/features/initiative-13/components/empty-value"
import { DataTable, RowToggle, FITTED_TABLE } from "@/features/initiative-13/components/ui/data-table"
import { StatusPill } from "@/features/initiative-13/components/ui/status-pill"
import { relativeDue, type DisplayTone } from "@/features/initiative-13/utils/oar-display"
import {
  NO_PLAN_REASON_LABEL,
  exceptionSteps,
  whyRaised,
  type ExceptionStep,
} from "@/features/initiative-13/utils/exception-view"
import {
  SENT_TO_HOD_LABEL,
  UNREACHABLE_HINT,
  UNREACHABLE_LABEL,
  ownerView,
} from "@/features/initiative-13/utils/owner-label"
import { PersonName } from "@/components/shared/person-name"
import { Button } from "@/components/ui/button"
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { ColumnHead } from "@/features/initiative-13/components/ui/column-head"
import { confirmExceptionAction } from "@/features/initiative-13/actions"
import { ConfirmExceptionDialog } from "@/features/initiative-13/components/confirm-exception-dialog"
import type { ActException, ActExceptionStatus, ActExceptionType } from "@/lib/api/i13"
import { formatApiDateTime, formatApiDay } from "@/lib/api/format"
import {
  EXCEPTION_STATUS_HINT,
  EXCEPTION_STATUS_LABEL,
  EXCEPTION_TYPE_HINT,
  EXCEPTION_TYPE_LABEL,
} from "@/features/initiative-13/utils/status-labels"
import { cn } from "@/lib/utils"
import { MaterialName } from "@/components/shared/material-name"
import { sapPlantLabel } from "@/lib/shared-data/sap-plants"

/** High-risk types red, medium amber -- the same split the risk badge used. */
const TYPE_TONE: Record<ActExceptionType, DisplayTone> = {
  PLAN_BREACH: "urgent",
  NO_PLAN: "caution",
  NO_PLAN_GRNI: "neutral",
  QUANTITY_OVERRIDE: "caution",
  NOT_ISSUED_30_DAYS: "urgent",
}

const STATUS_TONE: Record<ActExceptionStatus, DisplayTone> = {
  OPEN: "neutral",
  AWAITING_REQUESTER: "caution",
  CONFIRMED: "healthy",
  ESCALATED: "urgent",
  RESOLVED: "healthy",
}

/** A reservation number as a monospace chip: the form a storeman types into SAP. */
function ReservationChip({ number, item }: { number: string; item: string | null }) {
  return (
    <code className="inline-flex items-center rounded-md border border-border bg-muted/40 px-2 py-0.5 font-mono text-[13px] font-bold whitespace-nowrap text-foreground">
      {number}
      {item && <span className="text-muted-foreground">/{item}</span>}
    </code>
  )
}

function DueCell({
  dueAt,
  status,
  resolvedAt,
}: {
  dueAt: string | null
  status: ActException["status"]
  resolvedAt: string | null
}) {
  // A closed exception has nothing due: say when it closed instead.
  if (status === "RESOLVED") {
    return (
      <div className="flex flex-col gap-0.5">
        <span className="font-semibold text-success">Closed</span>
        {resolvedAt && <span className="text-xs text-muted-foreground" title={formatApiDateTime(resolvedAt)}>{formatApiDay(resolvedAt)}</span>}
      </div>
    )
  }
  if (!dueAt) return <EmptyValue kind="noDueDate" />
  const hint = relativeDue(dueAt)
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-foreground" title={formatApiDateTime(dueAt)}>{formatApiDay(dueAt)}</span>
      {hint && (
        <span className={cn("text-xs font-semibold", hint.overdue ? "text-destructive" : "text-warning")}>
          {hint.label}
        </span>
      )}
    </div>
  )
}

/**
 * The FR-9 exception queue.
 *
 * ## What this replaces, and why it is a different screen
 *
 * The Exceptions page used to render `GET /i13/exceptions` — W6.3's older,
 * ephemeral queue, recomputed on every request. It has no owner, no state
 * machine, no audit trail and no session reference, so the board built on it
 * advanced statuses with local `useState` and a toast. A user acknowledged an
 * exception, the badge changed, and nothing was recorded anywhere.
 *
 * This reads `GET /i13/act/exceptions` — the persisted W6.6 queue the FRS
 * actually describes — and its one action is a real POST through a Server
 * Action, validated by the backend's state machine and appended to an audit
 * trail that cannot be edited.
 *
 * ## Why a row can be un-actionable, and why that is shown rather than hidden
 *
 * An exception in `OPEN` has never been routed to anybody, because no requester
 * could be resolved for it. The state machine will refuse a confirmation on it —
 * correctly: nobody was asked, so nobody can answer. Rather than hide the
 * button or let the click fail, the row says why.
 */
export function ActExceptionsBoard({
  exceptions,
  reasonCategories,
}: {
  exceptions: ActException[]
  /** VZI's vocabulary, served by the backend — never a list held here. */
  reasonCategories: string[]
}) {
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [confirming, setConfirming] = useState<ActException | null>(null)
  const [isPending, startTransition] = useTransition()

  function submit(exceptionId: string, formData: FormData) {
    startTransition(async () => {
      const result = await confirmExceptionAction(exceptionId, formData)
      if (result.ok) {
        toast.success(result.message)
        setConfirming(null)
      } else {
        toast.error(result.message)
      }
    })
  }

  if (exceptions.length === 0) {
    return (
      <EmptyState
        title="No exceptions match these filters."
        description="Detection raises exceptions when it runs — it has no schedule, so an empty queue may mean it has not run since the data changed."
      />
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <DataTable className={FITTED_TABLE} widths={[6, 15, 11, 12, 9, 13, 10, 7, 8, 9]} minWidth={960}>
        <TableHeader>
          <TableRow>
            <TableHead className="w-12">
              <span className="sr-only">Details</span>
            </TableHead>
            <ColumnHead source="material">Material</ColumnHead>
            <ColumnHead source="exceptionReason">Why it was raised</ColumnHead>
            <ColumnHead source="reservation">Reservation</ColumnHead>
            <ColumnHead source="exceptionType">Type</ColumnHead>
            <ColumnHead source="exceptionOwner">Owner</ColumnHead>
            <ColumnHead source="exceptionStatus">Status</ColumnHead>
            <ColumnHead source="exceptionDetected">Detected</ColumnHead>
            <ColumnHead source="exceptionDue">Due</ColumnHead>
            <ColumnHead source="exceptionAction" className="text-right">Action</ColumnHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {exceptions.map((exception) => {
            const isExpanded = expandedId === exception.exceptionId
            // The state machine allows a confirmation only from
            // AWAITING_REQUESTER: ESCALATED goes on to RESOLVED and nothing
            // else. Mirrored here so the button explains itself rather than
            // producing a 422 on click.
            const canConfirm = exception.status === "AWAITING_REQUESTER"
            return (
              <Fragment key={exception.exceptionId}>
                <TableRow
                  className="cursor-pointer"
                  onClick={() =>
                    setExpandedId(isExpanded ? null : exception.exceptionId)
                  }
                >
                  <TableCell className="px-1">
                    <RowToggle
                      expanded={isExpanded}
                      onToggle={() => setExpandedId(isExpanded ? null : exception.exceptionId)}
                      label={`${EXCEPTION_TYPE_LABEL[exception.exceptionType]} exception on material ${exception.material}`}
                    />
                  </TableCell>
                  <TableCell className="font-medium text-foreground">
                    <div className="flex flex-col gap-0.5">
                      <MaterialName material={exception.material} description={exception.materialDescription} />
                      {/* The plant under the material, as the procurement lines show it: a column of
                          its own left the table too wide for a 1280 screen (24 Dec 2026). */}
                      <span className="text-xs font-normal text-muted-foreground">{sapPlantLabel(exception.plant)}</span>
                      <span
                        className="flex items-center gap-1"
                        onClick={(event) => event.stopPropagation()}
                      >
                        {/* The exception's OWN session, where it has one —
                            a plan breach or a quantity override knows the
                            exact conversation it came from. Nothing else:
                            a session for the same material and plant says
                            nothing about this reservation (one material
                            and plant has many), and on Non-AI rows it read
                            as if the reservation had used the assistant. */}
                        {exception.sessionId && (
                          <Link
                            href={`/assistant/sessions/${encodeURIComponent(exception.sessionId)}`}
                            className="inline-flex items-center gap-1 rounded-md border border-border px-1.5 py-0.5 text-xs font-medium text-action transition-colors hover:bg-action/10"
                          >
                            <MessagesSquare className="size-3" aria-hidden />
                            Session
                          </Link>
                        )}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell className="text-sm whitespace-normal text-foreground">{whyRaised(exception)}</TableCell>
                  <TableCell>
                    {exception.reservationNumber ? (
                      <ReservationChip number={exception.reservationNumber} item={exception.reservationItem} />
                    ) : (
                      <EmptyValue kind="noReservationLinked" />
                    )}
                  </TableCell>
                  <TableCell>
                    <StatusPill
                      tone={TYPE_TONE[exception.exceptionType]}
                      title={EXCEPTION_TYPE_HINT[exception.exceptionType]}
                      className="h-auto py-0.5 leading-tight whitespace-normal"
                    >
                      {EXCEPTION_TYPE_LABEL[exception.exceptionType]}
                    </StatusPill>
                  </TableCell>
                  <TableCell className="font-semibold text-foreground">
                    <OwnerCell exception={exception} />
                  </TableCell>
                  <TableCell>
                    <StatusPill tone={STATUS_TONE[exception.status]} title={EXCEPTION_STATUS_HINT[exception.status]} className="h-auto py-0.5 leading-tight whitespace-normal">
                      {EXCEPTION_STATUS_LABEL[exception.status]}
                    </StatusPill>
                  </TableCell>
                  <TableCell className="text-muted-foreground" title={formatApiDateTime(exception.detectedAt)}>
                    {formatApiDay(exception.detectedAt)}
                  </TableCell>
                  <TableCell>
                    <DueCell
                      dueAt={exception.requesterDueAt}
                      status={exception.status}
                      resolvedAt={exception.resolvedAt}
                    />
                  </TableCell>
                  <TableCell
                    className="text-right"
                    onClick={(event) => event.stopPropagation()}
                  >
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-9 min-h-9! px-3 font-semibold"
                      disabled={!canConfirm || isPending}
                      onClick={() => setConfirming(exception)}
                      title={
                        canConfirm
                          ? "Record a structured confirmation against this exception"
                          : CONFIRM_BLOCKED_HINT[exception.status]
                      }
                    >
                      Confirm
                    </Button>
                  </TableCell>
                </TableRow>
                <TableRow className="hover:bg-transparent">
                  <TableCell className="p-0" />
                  <TableCell colSpan={9} className="p-0">
                    <div
                      className={cn(
                        "grid transition-[grid-template-rows] duration-300 ease-out",
                        isExpanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
                      )}
                    >
                      <div className="min-h-0 overflow-hidden">
                        <div className="bg-muted/40 px-4 py-5">
                          {isExpanded && <ExceptionDetail exception={exception} />}
                        </div>
                      </div>
                    </div>
                  </TableCell>
                </TableRow>
              </Fragment>
            )
          })}
        </TableBody>
      </DataTable>

      {confirming && (
        <ConfirmExceptionDialog
          exception={confirming}
          reasonCategories={reasonCategories}
          submitting={isPending}
          onCancel={() => setConfirming(null)}
          onSubmit={(formData) => submit(confirming.exceptionId, formData)}
        />
      )}
    </div>
  )
}

/**
 * The opened row (user review, 24 Dec 2026): only what no column shows. The
 * type, material, why, reservation, session, owner, dates, status and the
 * Confirm button are all in the row above, so they are not repeated here:
 * what the type means, where it stands as steps, any no-plan reason, the
 * requester's override reason or the HOD it went to, how it closes and why it
 * is still open.
 */
function ExceptionDetail({ exception }: { exception: ActException }) {
  const noPlanReason = exception.evidence.no_plan_reason
  const override = exception.evidence.override_justification
  const closed = exception.status === "RESOLVED"
  const extras: { label: string; value: React.ReactNode }[] = []
  if (noPlanReason)
    extras.push({
      label: "No-plan reason",
      value: NO_PLAN_REASON_TEXT[noPlanReason] ?? NO_PLAN_REASON_LABEL[noPlanReason] ?? noPlanReason,
    })
  if (override) extras.push({ label: "Requester's reason for the quantity", value: override.replace(/^[A-Z_]+:\s*/, "") })
  if (exception.escalatedAt && exception.currentAssigneeId)
    extras.push({ label: "Now with", value: `${exception.currentAssigneeId} (plant HOD)` })
  return (
    <div className="flex flex-col gap-4">
      <h3 className="text-base font-semibold whitespace-normal text-foreground">{EXCEPTION_HEADING[exception.exceptionType]}</h3>
      <StepStrip steps={exceptionSteps(exception)} />
      {extras.length > 0 && (
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {extras.map((extra) => (
            <Tile key={extra.label} label={extra.label}>
              {extra.value}
            </Tile>
          ))}
        </dl>
      )}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <p className="rounded-xl border border-action/30 bg-accent/40 px-4 py-3 text-sm leading-relaxed whitespace-normal text-foreground">
          <strong>How it closes:</strong> {lowerFirst(CLEARS_WHEN[exception.exceptionType])}
        </p>
        {!closed && (
          <p className="flex gap-2 rounded-xl border border-border bg-card px-4 py-3 text-sm leading-relaxed whitespace-normal text-foreground">
            <CircleHelp aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <span>
              <strong>Why it is still open:</strong> {whyStillOpen(exception)}
            </span>
          </p>
        )}
      </div>
    </div>
  )
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1)
}

/** The status's explanation, said once (the status itself is in its column). */
function whyStillOpen(exception: ActException): string {
  if (exception.status === "OPEN")
    return (
      "no requester could be found, so nobody has been asked and the escalation clock has not started. The owner is " +
      "taken from the reservation's creator in SAP, then the assistant's requester, then the goods recipient; where " +
      "none names one person it is left unassigned rather than guessed."
    )
  return `${lowerFirst(EXCEPTION_STATUS_HINT[exception.status])}.`
}

const STEP_DOT: Record<ExceptionStep["state"], string> = {
  done: "bg-success border-success",
  late: "bg-destructive border-destructive",
  current: "bg-notice border-notice",
  todo: "bg-card border-border",
}

/** Where the exception stands, oldest step first. */
/** What the tracker's dots mean (user review, 24 Dec 2026), in the order a step goes through them. */
const STEP_KEY: { state: ExceptionStep["state"]; label: string }[] = [
  { state: "done", label: "Done" },
  { state: "current", label: "Happening now" },
  { state: "late", label: "Late: past its date" },
  { state: "todo", label: "Not reached yet" },
]

function StepStrip({ steps }: { steps: ExceptionStep[] }) {
  return (
    <div className="flex flex-col gap-2">
      <StepList steps={steps} />
      <ul aria-label="What the dots mean" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {STEP_KEY.map((k) => (
          <li key={k.state} className="flex items-center gap-1.5">
            <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full border-2", STEP_DOT[k.state])} />
            {k.label}
          </li>
        ))}
      </ul>
    </div>
  )
}

function StepList({ steps }: { steps: ExceptionStep[] }) {
  return (
    <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-flow-col lg:auto-cols-fr lg:grid-cols-none">
      {steps.map((step, i) => (
        <li key={step.label} className="flex min-w-0 flex-col gap-1">
          <span className="flex items-center gap-2" aria-hidden>
            <span className={cn("size-3.5 shrink-0 rounded-full border-2", STEP_DOT[step.state])} />
            {i < steps.length - 1 && <span className="h-0.5 flex-1 bg-border" />}
          </span>
          <span className="text-sm font-semibold whitespace-normal text-foreground">
            {step.label}
            <span className="sr-only">
              {step.state === "late" ? " (late)" : step.state === "current" ? " (now)" : step.state === "todo" ? " (to come)" : " (done)"}
            </span>
          </span>
          <span className="text-xs whitespace-normal text-muted-foreground">{step.detail}</span>
        </li>
      ))}
    </ol>
  )
}

function Tile({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-border bg-card p-3">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="text-sm font-semibold whitespace-normal text-foreground">{children}</dd>
    </div>
  )
}

/** The expanded row's heading: what the exception is, in words, not detection's own text. */
const EXCEPTION_HEADING: Record<ActException["exceptionType"], string> = {
  PLAN_BREACH: "The planned use has passed and nothing was issued",
  NO_PLAN: "OAR reservation with no consumption plan from the assistant",
  NO_PLAN_GRNI: "OAR reservation with no plan, and stock received 30+ days ago is not issued (retired type)",
  QUANTITY_OVERRIDE: "The requester kept a quantity above the assistant's suggestion, and it was reserved in SAP",
  NOT_ISSUED_30_DAYS: "The request line's reservation has not been issued 30 days on",
}

/** Why Confirm is disabled, for every status but AWAITING_REQUESTER (the one it is enabled for). */
const CONFIRM_BLOCKED_HINT: Record<ActException["status"], string> = {
  OPEN: "Only an exception that was routed to somebody can be confirmed — this one has no owner, so nobody was asked.",
  AWAITING_REQUESTER: "",
  ESCALATED:
    "The requester's 5-day window has passed and it has moved to the HOD, so a requester reason can no longer be recorded.",
  CONFIRMED: "A reason has already been recorded for this exception.",
  RESOLVED: "This exception is closed.",
}

/** What the no-plan reason means, for a NO_PLAN or NO_PLAN_GRNI exception. */
const NO_PLAN_REASON_TEXT: Record<string, string> = {
  MISSING_SESSION:
    "The reservation's item text carries no assistant session or request reference, so it was made without the assistant and has no consumption plan.",
  INVALID_SESSION:
    "The reservation's item text names an assistant session or request reference that does not match this material. Check the reference typed into SAP.",
  SESSION_WITHOUT_PLAN:
    "The reservation is linked to an assistant session, but that session recorded no consumption plan (for example, a line marked not needed).",
}

/** What closes each type of exception. Detection closes it on its next run once this holds. */
const CLEARS_WHEN: Record<ActException["exceptionType"], string> = {
  PLAN_BREACH: "It closes when a goods issue is recorded for the planned reservation, or the plan is closed.",
  NO_PLAN:
    "It closes when the reservation is linked to an assistant session with a plan, or is deleted in SAP. Issuing the material does not close it.",
  NO_PLAN_GRNI: "This type was retired on 5 Nov 2026; every one still open was closed by the next detection run.",
  NOT_ISSUED_30_DAYS:
    "It closes when anything is issued against the reservation, or the reservation is deleted or closed for further issues (final issue) in SAP.",
  QUANTITY_OVERRIDE:
    "It does not close by itself: the requester records why they kept a quantity above the suggestion. It is raised only once SAP has the reservation carrying the request ID (item text), not when the request is submitted.",
}

/**
 * Who owns the exception (11 Dec 2026): the reservation's SAP creator, the assistant's requester, or the
 * goods recipient -- with where they came from, and a warning when no notification reaches them. Nobody at
 * all reads "No owner in SAP, sent to HOD" once it has gone to the plant's HOD.
 */
function OwnerCell({ exception }: { exception: ActException }) {
  const view = ownerView(exception)
  if (view.kind === "sentToHod") {
    return (
      <span
        className="font-semibold text-warning"
        title="Nobody in SAP could be asked -- the reservation has no creator or goods recipient -- so it went straight to the plant's HOD."
      >
        {SENT_TO_HOD_LABEL}
      </span>
    )
  }
  if (view.kind === "unresolved") {
    return (
      <span
        className="font-semibold text-destructive"
        title="No owner could be found, and the plant has no HOD to send it to, so nobody has been asked yet."
      >
        Unresolved
      </span>
    )
  }
  return (
    <div className="flex flex-col gap-0.5">
      <span title={view.sapUserId ? `SAP user ${view.sapUserId}` : undefined}>
        {view.personId ? <PersonName id={view.personId}>{view.text}</PersonName> : view.text}
      </span>
      {view.source && <span className="text-xs font-normal text-muted-foreground">{view.source}</span>}
      {view.unreachable && (
        <span className="w-fit">
          <StatusPill tone="caution" title={UNREACHABLE_HINT} className="h-auto py-0.5 text-xs leading-tight">
            {UNREACHABLE_LABEL}
          </StatusPill>
        </span>
      )}
    </div>
  )
}
