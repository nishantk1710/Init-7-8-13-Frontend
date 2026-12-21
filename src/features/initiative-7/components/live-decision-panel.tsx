// Part 21 — I07 frontend/backend integration.
//
// Backend-driven DecisionActions/DecisionHistory, rendered by
// recommendation-detail-page.tsx.
//
// WHO IS ACTING: this panel never names the user. Every request carries the signed-in user's own
// identity (the Entra access token, or `X-Actor-Id` while sign-in is off -- see lib/api/client.ts) and the
// backend records that person as the actor and uses them to decide who is notified. No user id is sent
// from here, so there is nothing for a request body to impersonate.
//
// ACTING ROLE: the person acts as the approval role their token holds (GET /api/me, see
// utils/acting-role.ts), never a free choice. If the backend's pending_role for this recommendation
// (GET .../workflow-state) is not that role, the actions are disabled with an explanation. The backend
// also refuses a role the token does not hold (HTTP 403 ROLE_NOT_HELD) and a mismatched step
// (HTTP 409 INVALID_WORKFLOW_ACTION).
//
// Exceptions: the NONPROD test sign-in (NEXT_PUBLIC_TEST_USER_ACTORS, lib/auth/test-actors.ts) acts as the
// test user's own approval role; with backend sign-in off the role stays "End User".

"use client"

import { formatApiDateTime } from "@/lib/api/format"
import { useId, useState } from "react"
import { CircleCheck, CircleX, Pause, Play, RotateCcw, Send, ShieldQuestion, SlidersHorizontal } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { CriticalityReviewDialog } from "@/features/initiative-7/components/criticality-review-dialog"
import { SentForApprovalNotice } from "@/features/initiative-7/components/sent-for-approval-notice"
import { StatusBadge } from "@/components/shared/status-badge"
import { cn } from "@/lib/utils"
import { useLiveApproval, useLiveApprovalHistory } from "@/features/initiative-7/hooks/use-live-approval"
import { useLiveWorkflowState } from "@/features/initiative-7/hooks/use-live-approval-queue"
import type { ApiApprovalHistoryEntry, ApiApprovalRole } from "@/features/initiative-7/types/api"
import type { StockParameters } from "@/features/initiative-7/types/inventory"
import {
  adjustFieldsFrom,
  checkAdjustedValues,
  hasAdjustSafetyStock,
  type AdjustFieldText,
} from "@/features/initiative-7/utils/adjust-values"
import { testLoginApprovalRole } from "@/lib/api/actor"
import { ApiError } from "@/lib/api/client"
import { useRoles } from "@/hooks/use-roles"
import { resolveActingRole, resolveReviewRole } from "@/features/initiative-7/utils/acting-role"
import {
  ledgerActionLabel,
  submitBlockedByReview,
  type DowngradeSummary,
  DEFAULT_REVIEW_ROLES,
} from "@/features/initiative-7/utils/sizing-info"
import {
  decisionPanelMode,
  panelContentFor,
  type DecisionSurface,
} from "@/features/initiative-7/utils/decision-panel-mode"

/** Who is acting is NOT chosen here. Every request carries the signed-in user's identity (the Entra
 * token, or `X-Actor-Id` while sign-in is off) and the backend records and notifies that person, so
 * no user id is sent from this panel. Only the approval ROLE below is still a placeholder. */

const DECISION_TOAST: Record<"APPROVE" | "REJECT" | "SEND_BACK" | "ADJUST" | "HOLD" | "RELEASE_HOLD", string> = {
  APPROVE: "Approved",
  REJECT: "Rejected",
  SEND_BACK: "Sent back",
  ADJUST: "Adjusted",
  HOLD: "Put on hold",
  RELEASE_HOLD: "Hold released",
}

/** History written before the ID lost its "demo-" prefix still reads cleanly. */
/** The person's name from the backend's user directory; the Entra object id only until they have signed in. */
function actorLabel(entry: Pick<ApiApprovalHistoryEntry, "actor_id" | "actor_name">): string {
  return entry.actor_name?.trim() || entry.actor_id.replace(/^demo-/, "")
}

/**
 * Decision controls for a LIVE recommendation. The acting role comes from the person's token roles
 * (resolveActingRole, see above) -- never chosen per action -- and the pending
 * role comes from the backend's own workflow state, instead of a role picker.
 *
 * `surface` decides what is offered. On a recommendation page ("recommendation", the default) a planner
 * can Send for approval or Reject (with a reason, so a recommendation they will not adopt does not have to
 * go through the chain only to be rejected there); once sent, the page shows where it is and points to the
 * Action Center. The approve / adjust / send back / hold / reject buttons for a recommendation that is in
 * the chain exist only on the Action Center ("action-center").
 */
export function LiveDecisionActions({
  recommendationId,
  onChanged,
  surface = "recommendation",
  convertToMinMax = false,
  canRequestAgain = false,
  rejectionReason = null,
  currentValues,
  review,
  closed = null,
}: {
  recommendationId: string
  onChanged: () => void
  surface?: DecisionSurface
  /** An OAR material (the backend made a Min-Max conversion decision for it): the one action on
   * its page is worded as that conversion, not as a generic "approval". It goes through the same
   * chain either way. */
  convertToMinMax?: boolean
  /** A rejected NOT_ELIGIBLE OAR material may be asked for again: a rejection of a manual conversion is not final.
   * The backend restarts the chain and keeps the earlier pass in the ledger. */
  canRequestAgain?: boolean
  /** Why it was rejected (the ledger comment), shown with the Rejected badge. */
  rejectionReason?: string | null
  /** The recommended reorder point, safety stock and maximum as they are now: what the Adjust form starts from.
   * Without them Adjust is not offered. */
  currentValues?: StockParameters
  /** A critical material with no usable history waits for a reviewer to say whether it is a production stopper. Until
   * then nothing can be submitted. `pending` is isCriticalityReviewPending(rec); the insurance minimum is the one offered. */
  review?: { pending: boolean; insuranceMinRop: number | null; insuranceMinMax: number | null; roles?: readonly string[] }
  /** The summary of a criticality review answered "Normal" (the Closed status), shown instead of any action. */
  closed?: DowngradeSummary | null
}) {
  const { submitting, error, act, submit, reject, lastState } = useLiveApproval(recommendationId, onChanged)
  const [reviewOpen, setReviewOpen] = useState(false)
  const { state: loadedWorkflow, loading: workflowLoading } = useLiveWorkflowState(recommendationId)
  // The state the backend returned for the last action is the newest there is; the loaded one is from before it.
  const workflow = lastState ?? loadedWorkflow
  const [comment, setComment] = useState("")
  const commentId = useId()
  // Declining from the recommendation page: the reason box opens on Reject, and Confirm sends it.
  const [rejecting, setRejecting] = useState(false)
  const [rejectReason, setRejectReason] = useState("")
  const rejectReasonId = useId()
  // Adjusting: the three numbers the approver puts in place of the recommended ones, passed on with the comment.
  const [adjusting, setAdjusting] = useState(false)
  const [adjustFields, setAdjustFields] = useState<AdjustFieldText | null>(null)
  const adjustIdPrefix = useId()
  // The approval role this person really holds (from their token roles), not a fixed placeholder.
  const { roles, authEnabled } = useRoles()
  const actorRole = resolveActingRole({
    roles,
    authEnabled,
    pendingRole: workflow?.pending_role ?? null,
    testLoginRole: testLoginApprovalRole() as ApiApprovalRole | null,
  })

  async function handle(action: "APPROVE" | "REJECT" | "SEND_BACK" | "ADJUST" | "HOLD" | "RELEASE_HOLD") {
    const accepted = await act(actorRole, action, comment.trim() || undefined)
    if (accepted) toast.success(DECISION_TOAST[action])
    setComment("")
  }

  function startAdjusting() {
    if (!currentValues) return
    setAdjustFields(adjustFieldsFrom(currentValues))
    setAdjusting(true)
  }

  function stopAdjusting() {
    setAdjusting(false)
    setAdjustFields(null)
  }

  async function handleAdjust() {
    if (!currentValues || !adjustFields) return
    const checked = checkAdjustedValues(adjustFields, currentValues)
    if (!checked.ok) return
    const { rop, safetyStock, maxStock } = checked.values
    const accepted = await act(actorRole, "ADJUST", comment.trim() || undefined, {
      new_rop: rop,
      // Only when the form had a safety stock; otherwise it is left out and the backend never reads it as 0.
      ...(safetyStock === null ? {} : { new_safety_stock: safetyStock }),
      new_max_stock: maxStock,
    })
    if (accepted) {
      toast.success("Adjusted", { description: "The new values are in place and it has moved to the next approver." })
      setComment("")
      stopAdjusting()
    }
  }

  async function handleSend() {
    const accepted = await submit()
    if (accepted && convertToMinMax) {
      toast.success("Sent for conversion to Min-Max", {
        description: "It is now in the Action Center, where it is reviewed and approved.",
      })
    } else if (accepted) {
      toast.success("Sent for approval", {
        description: "It is now in the Action Center, where it is reviewed and approved.",
      })
    }
  }

  async function handleReject() {
    const accepted = await reject(rejectReason.trim())
    if (accepted) {
      toast.success("Rejected", {
        description: "It is not sent for approval and leaves the Recommendations list.",
      })
      setRejecting(false)
      setRejectReason("")
    }
  }

  if (workflowLoading) {
    return <p className="text-[13px] text-muted-foreground">Loading workflow state…</p>
  }

  // Decided from the backend's own status, never from the display label the table shows
  // ("Pending Review"): see utils/decision-panel-mode.ts.
  const rawStatus = workflow?.status ?? ""
  const pendingRole = workflow?.pending_role ?? null
  const reviewPending = review?.pending ?? false
  const mode = decisionPanelMode(rawStatus, pendingRole, reviewPending)
  const content = panelContentFor(mode, surface)
  const canAct = !submitting && pendingRole === actorRole
  // The last approver cannot adjust: nobody after them would see the changed values.
  const isLastStep = workflow ? workflow.chain_index >= workflow.route.length - 1 : false
  const adjustCheck = currentValues && adjustFields ? checkAdjustedValues(adjustFields, currentValues) : null

  if (content === "closed") {
    return (
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge tone="default">Closed</StatusBadge>
          <span className="text-[13px] font-medium text-foreground">
            {closed?.title ?? "Criticality downgrade recommended"}
          </span>
        </div>
        <p className="text-[12px] leading-relaxed text-muted-foreground">
          Not a production stopper: its criticality is to be changed to Normal in SAP, and it stays on OAR. This is not a
          rejection.
        </p>
        {closed && (closed.by || closed.at) && (
          <p className="text-[12px] text-muted-foreground">
            {closed.by && <>By {closed.by}</>}
            {closed.by && closed.at && " · "}
            {closed.at && formatApiDateTime(closed.at)}
          </p>
        )}
        {closed?.comment && <p className="text-[12px] leading-relaxed text-muted-foreground">“{closed.comment}”</p>}
      </div>
    )
  }

  if (content === "review-pending") {
    const blocked = submitBlockedByReview({
      sizingAction: "CRITICALITY_REVIEW",
      criticalityReviewChoice: null,
      rawStatus: "NOT_EVALUABLE",
    })
    const reviewRole = resolveReviewRole({
      roles,
      authEnabled,
      allowedRoles: review?.roles ?? DEFAULT_REVIEW_ROLES,
      testLoginRole: testLoginApprovalRole() as ApiApprovalRole | null,
    })
    return (
      <div className="flex flex-col gap-2">
        <p className="text-[13px] text-muted-foreground">
          This material is critical but has no usable usage history, so no reorder point or max stock was worked out.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" disabled aria-describedby={`${commentId}-blocked`}>
            <Send className="size-3.5" />
            {convertToMinMax ? "Convert OAR into Min-Max" : "Send for approval"}
          </Button>
          <Button size="sm" variant="outline" onClick={() => setReviewOpen(true)}>
            <ShieldQuestion className="size-3.5" />
            Review criticality
          </Button>
        </div>
        <p id={`${commentId}-blocked`} className="text-[11px] text-muted-foreground">
          {blocked}
        </p>
        <CriticalityReviewDialog
          recommendationId={recommendationId}
          actorRole={reviewRole}
          insuranceMinRop={review?.insuranceMinRop ?? null}
          insuranceMinMax={review?.insuranceMinMax ?? null}
          open={reviewOpen}
          onOpenChange={setReviewOpen}
          onDone={onChanged}
        />
      </div>
    )
  }

  if (content === "not-reviewable") {
    return (
      <p className="text-[13px] text-muted-foreground">
        Not reviewable yet — the backend has not computed a safety stock/ROP for this material-plant (see the
        blocking reason above). Submitting for approval is not possible until it is.
      </p>
    )
  }

  if (content === "not-submitted-note") {
    return (
      <p className="text-[13px] text-muted-foreground">
        Not yet sent for approval — it is sent from its recommendation page, and then waits here to be decided.
      </p>
    )
  }

  if (content === "submit-button") {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-[13px] text-muted-foreground">
          {convertToMinMax
            ? "Not yet submitted — converting it from OAR to Min-Max ordering starts the approval chain with the first role in its route."
            : "Not yet submitted — sending it for approval starts the chain with the first role in its route."}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" disabled={submitting || rejecting} onClick={handleSend}>
            <Send className="size-3.5" />
            {convertToMinMax ? "Convert OAR into Min-Max" : "Send for approval"}
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="border-destructive/40 text-destructive hover:bg-destructive/10"
            disabled={submitting || rejecting}
            onClick={() => setRejecting(true)}
          >
            <CircleX className="size-3.5" />
            Reject
          </Button>
        </div>
        {rejecting ? (
          <div className="flex flex-col gap-2">
            <label
              htmlFor={rejectReasonId}
              className="text-[11px] font-medium tracking-[0.5px] text-muted-foreground uppercase"
            >
              Reason for rejecting (required)
            </label>
            <textarea
              id={rejectReasonId}
              value={rejectReason}
              onChange={(event) => setRejectReason(event.target.value)}
              rows={2}
              placeholder="Why this should not be adopted -- it is recorded with the decision…"
              className="w-full min-w-0 resize-y rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                className="border-destructive/40 text-destructive hover:bg-destructive/10"
                disabled={submitting || rejectReason.trim().length === 0}
                onClick={handleReject}
              >
                <CircleX className="size-3.5" />
                Confirm reject
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={submitting}
                onClick={() => {
                  setRejecting(false)
                  setRejectReason("")
                }}
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <p className="text-[11px] text-muted-foreground">
            Not adopting it? Reject it here with a reason -- it does not need to go through approval first.
          </p>
        )}
        {error && <p className="text-[12px] text-destructive">{error.message}</p>}
      </div>
    )
  }

  if (content === "sent-notice") {
    return (
      <SentForApprovalNotice
        pendingRole={pendingRole ?? "the next approver"}
        step={(workflow?.chain_index ?? 0) + 1}
        steps={workflow?.route.length ?? 0}
      />
    )
  }

  if (content === "rejected") {
    return (
      <div className="flex flex-col gap-2">
        <div>
          <StatusBadge tone="danger">Rejected</StatusBadge>
        </div>
        {rejectionReason && <p className="text-[12px] leading-relaxed text-muted-foreground">Reason: {rejectionReason}</p>}
        {convertToMinMax && canRequestAgain && surface === "recommendation" && (
          <>
            <p className="text-[13px] text-muted-foreground">
              The earlier request stays in the history. Asking again starts the approval chain again from its first role.
            </p>
            <div>
              <Button size="sm" disabled={submitting} onClick={handleSend}>
                <Send className="size-3.5" />
                Request conversion again
              </Button>
            </div>
            {error && <p className="text-[12px] text-destructive">{error.message}</p>}
          </>
        )}
      </div>
    )
  }

  if (content === "chain-complete") {
    return <StatusBadge tone="success">Chain complete</StatusBadge>
  }

  if (content === "no-pending-step") {
    return (
      <p className="text-[13px] text-muted-foreground">
        No approval step is waiting on this recommendation{rawStatus ? ` (status ${rawStatus})` : ""}.
      </p>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="text-[13px] text-muted-foreground">
        Step {(workflow?.chain_index ?? 0) + 1} of {workflow?.route.length ?? 0} — awaiting{" "}
        <span className="font-medium text-foreground">{pendingRole}</span>
      </div>

      {pendingRole !== actorRole && (
        <p className="text-[12px] text-muted-foreground">
          Acting as {actorRole} — this step is awaiting {pendingRole}.
        </p>
      )}

      <div>
        <label htmlFor={commentId} className="text-[11px] font-medium tracking-[0.5px] text-muted-foreground uppercase">
          Comment (required for Reject / Send back / Adjust / Hold)
        </label>
        <textarea
          id={commentId}
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          rows={2}
          placeholder="Record the reasoning that will travel with this decision…"
          className="mt-1.5 w-full min-w-0 resize-y rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          className="bg-success text-white hover:bg-success/90"
          disabled={!canAct}
          onClick={() => handle("APPROVE")}
        >
          <CircleCheck className="size-3.5" />
          Approve as {actorRole}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={!canAct || !currentValues || isLastStep || adjusting}
          title={
            isLastStep
              ? "The last approver cannot adjust: nobody after them would review the changed values."
              : undefined
          }
          onClick={startAdjusting}
        >
          <SlidersHorizontal className="size-3.5" />
          Adjust
        </Button>
        <Button size="sm" variant="outline" disabled={!canAct} onClick={() => handle("SEND_BACK")}>
          <RotateCcw className="size-3.5" />
          Send back
        </Button>
        <Button size="sm" variant="outline" disabled={!canAct} onClick={() => handle("HOLD")}>
          <Pause className="size-3.5" />
          Hold
        </Button>
        <Button size="sm" variant="outline" disabled={!canAct} onClick={() => handle("RELEASE_HOLD")}>
          <Play className="size-3.5" />
          Release hold
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="border-destructive/40 text-destructive hover:bg-destructive/10"
          disabled={!canAct}
          onClick={() => handle("REJECT")}
        >
          <CircleX className="size-3.5" />
          Reject
        </Button>
      </div>

      {adjusting && adjustFields && currentValues && (
        <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
          <p className="text-[12px] text-muted-foreground">
            Set the values you want instead. They replace the recommended ones and it moves on to the next approver,
            who is told what changed.
          </p>
          <div className={hasAdjustSafetyStock(currentValues) ? "grid grid-cols-3 gap-2" : "grid grid-cols-2 gap-2"}>
            {(
              [
                ["rop", "Reorder point", currentValues.rop],
                // Offered only when the recommendation carries a safety stock.
                ...(currentValues.safetyStock != null
                  ? ([["safetyStock", "Safety stock", currentValues.safetyStock]] as const)
                  : []),
                ["maxStock", "Maximum stock", currentValues.maxStock],
              ] as const
            ).map(([key, label, now]) => (
              <div key={key} className="flex flex-col gap-1">
                <label
                  htmlFor={`${adjustIdPrefix}-${key}`}
                  className="text-[11px] font-medium tracking-[0.5px] text-muted-foreground uppercase"
                >
                  {label}
                </label>
                <input
                  id={`${adjustIdPrefix}-${key}`}
                  inputMode="numeric"
                  value={adjustFields[key] ?? ""}
                  onChange={(event) => setAdjustFields({ ...adjustFields, [key]: event.target.value })}
                  className="w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm tabular-nums outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
                />
                <span className="text-[11px] text-muted-foreground">Now {Math.round(now)}</span>
              </div>
            ))}
          </div>
          {adjustCheck && !adjustCheck.ok && <p className="text-[12px] text-destructive">{adjustCheck.reason}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              disabled={submitting || !adjustCheck?.ok || comment.trim().length === 0}
              onClick={handleAdjust}
            >
              <SlidersHorizontal className="size-3.5" />
              Confirm adjust
            </Button>
            <Button size="sm" variant="ghost" disabled={submitting} onClick={stopAdjusting}>
              Cancel
            </Button>
            {comment.trim().length === 0 && (
              <span className="text-[11px] text-muted-foreground">Add a comment above to say why.</span>
            )}
          </div>
        </div>
      )}

      {error && (
        <p className="text-[12px] text-destructive">
          {/* The backend's own reason ("HOLD requires a non-empty comment"), not "failed with 409". */}
          {error instanceof ApiError ? error.detailText() : error.message}
        </p>
      )}
    </div>
  )
}

/** Live counterpart to DecisionHistory, reading the real approval ledger
 * (GET .../approval-history) instead of in-memory scenario state. */
export function LiveDecisionHistory({ recommendationId, reloadKey }: { recommendationId: string; reloadKey: unknown }) {
  const { entries, loading, error } = useLiveApprovalHistory(recommendationId, reloadKey)

  if (loading) {
    return <p className="text-[13px] text-muted-foreground">Loading approval history…</p>
  }

  if (error) {
    return <p className="text-[13px] text-destructive">Could not load approval history: {error.message}</p>
  }

  if (entries.length === 0) {
    return (
      <p className="text-[13px] text-muted-foreground">
        Nothing recorded yet — the history starts once this recommendation is submitted for approval.
      </p>
    )
  }

  return (
    <ul className="flex flex-col divide-y divide-border">
      {entries.map((entry, index) => (
        <li key={`${entry.timestamp}-${index}`} className="py-2 first:pt-0 last:pb-0">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
            <span className={cn("text-[13px]", entry.action === "REJECT" ? "text-destructive" : "text-primary")}>
              {actorLabel(entry)} ({entry.actor_role}) —{ledgerActionLabel(entry.action)}
            </span>
            <span className="text-[11px] whitespace-nowrap text-muted-foreground tabular-nums">
              {formatApiDateTime(entry.timestamp)}
            </span>
          </div>
          <div className="mt-0.5 flex items-center gap-1.5">
            <StatusBadge tone="default">{entry.previous_status}</StatusBadge>
            <span className="text-[11px] text-muted-foreground">→</span>
            <StatusBadge tone="default">{entry.new_status}</StatusBadge>
          </div>
          {entry.comment && <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">“{entry.comment}”</p>}
        </li>
      ))}
    </ul>
  )
}
