import { Check, Circle, Clock, SkipForward, X } from "lucide-react"

import { Chip } from "@/components/assistant/request/request-parts"
import type { ApiApprovalLevelState, ApiLineApproval } from "@/lib/api/assistant"
import {
  APPROVAL_STATUS_LABEL,
  APPROVAL_TONE,
  approvalHeadline,
  approversText,
  levelViews,
  pendingText,
  sapRequestText,
} from "@/lib/assistant/rr-approval"
import { formatInstant } from "@/lib/assistant/trace-format"
import { cn } from "@/lib/utils"

const DOT: Record<ApiApprovalLevelState, string> = {
  approved: "border-success bg-success text-white",
  rejected: "border-destructive bg-destructive text-white",
  pending: "border-warning bg-warning/15 text-warning",
  waiting: "border-dashed border-border bg-card text-muted-foreground",
  skipped: "border-border bg-muted text-muted-foreground",
  not_required: "border-border bg-muted text-muted-foreground",
}

function StepIcon({ state }: { state: ApiApprovalLevelState }) {
  const Icon =
    state === "approved" ? Check : state === "rejected" ? X : state === "pending" ? Clock : state === "skipped" ? SkipForward : Circle
  return (
    <span aria-hidden className={cn("grid size-7 shrink-0 place-items-center rounded-full border-2", DOT[state])}>
      <Icon className="size-3.5" strokeWidth={3} />
    </span>
  )
}

/**
 * A request line's HOD approval in SAP, read from the SAP reservation request (RR10…)
 * that names the request. Read only -- approvals happen in SAP.
 *
 * `approval` undefined: an older backend, nothing drawn. Null: no SAP reservation
 * request names the request yet -- said only for a line that will be reserved.
 */
export function LineApproval({
  approval,
  needsReservation,
}: {
  approval: ApiLineApproval | null | undefined
  needsReservation: boolean
}) {
  if (approval === undefined) return null
  if (approval === null) {
    if (!needsReservation) return null
    return (
      <p className="text-sm text-muted-foreground">
        <span className="font-semibold text-foreground">HOD approval:</span> not raised in SAP yet. Raise a reservation
        request with this request&rsquo;s reference in its header text; its approval shows here within the hour.
      </p>
    )
  }

  const steps = levelViews(approval)
  const waiting = pendingText(approval)
  const listed = approversText(approval)
  return (
    <section aria-label="HOD approval in SAP" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted-foreground">HOD approval in SAP</span>
        <Chip tone={APPROVAL_TONE[approval.status]}>{APPROVAL_STATUS_LABEL[approval.status]}</Chip>
        {approval.overdue && <Chip tone="warn">Overdue</Chip>}
        <span className="text-sm font-semibold text-foreground">{approvalHeadline(approval)}</span>
      </div>
      <span className="font-mono text-xs text-muted-foreground">{sapRequestText(approval)}</span>

      {steps.length > 0 && (
        <ol className="flex flex-wrap items-start gap-y-3">
          {steps.map((step, i) => (
            <li key={step.level} className="flex items-start">
              {i > 0 && <span aria-hidden className="mx-2 mt-3.5 h-0.5 w-6 bg-border sm:w-10" />}
              <div className="flex items-start gap-2">
                <StepIcon state={step.state} />
                <div className="flex min-w-24 flex-col">
                  <span className="text-sm font-semibold text-foreground">{step.label}</span>
                  <span className="text-xs text-muted-foreground">
                    {step.stateLabel}
                    {step.on && ` · ${step.on}`}
                  </span>
                  {step.who && <span className="text-xs text-foreground">{step.who}</span>}
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}

      {(waiting || listed) && (
        <p className="text-xs text-muted-foreground">
          {waiting && <span className={cn(approval.overdue && "font-semibold text-warning")}>Waiting {waiting}. </span>}
          {listed && `${listed}.`}
          {listed && approval.approvers.length > 0 && " SAP may route it to someone else."}
        </p>
      )}
      {approval.earlier.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Raised before as{" "}
          {approval.earlier.map((e, i) => (
            <span key={`${e.rrNumber}-${e.rrItem}`}>
              {i > 0 && ", "}
              <span className="font-mono">{e.rrNumber}</span> ({APPROVAL_STATUS_LABEL[e.status].toLowerCase()})
            </span>
          ))}
          .
        </p>
      )}
      <p className="text-[11px] text-muted-foreground">
        Read from SAP {formatInstant(approval.checkedAt)}. Approvals happen in SAP; this can be up to an hour behind.
      </p>
    </section>
  )
}
