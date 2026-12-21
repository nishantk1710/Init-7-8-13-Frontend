"use client"

// The answer to a criticality review: a critical material with no usable usage history gets no reorder point or max
// stock until someone says whether it really is a production stopper.
//
// Two explicit choices, neither selected when the dialog opens, and a required comment. The backend checks the role and that
// the recommendation is waiting for this; it writes the ledger entry. Nothing here decides which is right.

import { useId, useState } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { ApiError } from "@/lib/api/client"
import { cn } from "@/lib/utils"
import { submitCriticalityReview } from "@/features/initiative-7/services/i7-api"
import type { ApiApprovalRole, ApiCriticalityChoice } from "@/features/initiative-7/types/api"
import {
  canConfirmCriticalityReview,
  criticalityChoiceOptions,
} from "@/features/initiative-7/utils/sizing-info"

export function CriticalityReviewDialog({
  recommendationId,
  actorRole,
  insuranceMinRop,
  insuranceMinMax,
  open,
  onOpenChange,
  onDone,
}: {
  recommendationId: string
  /** The approval role claimed for the answer (see resolveReviewRole). */
  actorRole: ApiApprovalRole
  insuranceMinRop: number | null
  insuranceMinMax: number | null
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Called after the backend accepted the answer, so the caller can re-read the recommendation. */
  onDone: () => void
}) {
  const [choice, setChoice] = useState<ApiCriticalityChoice | null>(null)
  const [comment, setComment] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const commentId = useId()
  const options = criticalityChoiceOptions(insuranceMinRop, insuranceMinMax)

  function close(next: boolean) {
    if (submitting) return
    if (!next) {
      setChoice(null)
      setComment("")
      setError(null)
    }
    onOpenChange(next)
  }

  async function confirm() {
    if (!canConfirmCriticalityReview({ choice, comment, submitting }) || choice === null) return
    setSubmitting(true)
    setError(null)
    try {
      await submitCriticalityReview(recommendationId, actorRole, choice, comment.trim())
      toast.success(
        choice === "NORMAL" ? "Closed: criticality change recommended" : "Insurance minimum chosen",
        {
          description:
            choice === "NORMAL"
              ? "It is on the list of criticality changes for the inventory team."
              : "It can now be sent for approval.",
        },
      )
      setSubmitting(false)
      setChoice(null)
      setComment("")
      onOpenChange(false)
      onDone()
    } catch (caught) {
      setSubmitting(false)
      setError(caught instanceof ApiError ? caught.detailText() : caught instanceof Error ? caught.message : "Could not save the answer.")
    }
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Review criticality</DialogTitle>
          <DialogDescription>
            This material is critical but has no usable usage history, so no reorder point or max stock was worked out. Say
            whether it really is a production stopper.
          </DialogDescription>
        </DialogHeader>

        <div role="radiogroup" aria-label="Criticality review" className="flex flex-col gap-2">
          {options.map((option) => {
            const selected = choice === option.choice
            return (
              <button
                key={option.choice}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={submitting}
                onClick={() => setChoice(option.choice)}
                className={cn(
                  "rounded-lg border px-3 py-2 text-left text-[13px] transition-colors",
                  selected ? "border-primary bg-primary/5" : "border-border hover:bg-muted/50",
                )}
              >
                <span className="block font-medium text-foreground">{option.label}</span>
                <span className="mt-0.5 block text-muted-foreground">{option.description}</span>
              </button>
            )
          })}
        </div>

        <div>
          <label htmlFor={commentId} className="text-[11px] font-medium tracking-[0.5px] text-muted-foreground uppercase">
            Comment (required)
          </label>
          <textarea
            id={commentId}
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            rows={3}
            placeholder="Why -- it is recorded with the decision…"
            className="mt-1 w-full min-w-0 resize-y rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
          />
        </div>

        {error && <p className="text-[12px] text-destructive">{error}</p>}

        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" disabled={submitting} onClick={() => close(false)}>
            Cancel
          </Button>
          <Button type="button" size="sm" disabled={!canConfirmCriticalityReview({ choice, comment, submitting })} onClick={confirm}>
            Confirm
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
