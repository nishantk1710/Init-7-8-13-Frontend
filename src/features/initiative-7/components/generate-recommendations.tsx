"use client"

// "Generate new recommendations": an Inventory Controller's manual, mid-quarter run of the I07 pipeline.
//
// The button opens a confirmation dialog that shows what the run will and will not touch (from the backend's
// preview) and asks for a reason. After it starts, a status pill beside the button follows the run -- every
// automatic retry included -- by polling the existing pipeline-run endpoint. The quarterly run is not affected:
// the dialog shows its date, and the backend never moves it.
//
// Only an Inventory Controller may start one; the button is disabled with the reason for anyone else (the backend
// refuses them too). Nothing here claims a SAP change: the run only rebuilds the recommendations in this app.

import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, Sparkles, XCircle } from "lucide-react"
import { useEffect, useState } from "react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useManualRun, worthShowing } from "@/features/initiative-7/hooks/use-manual-run"
import {
  fetchManualRunPreview,
  isActive,
  statusText,
  startManualRun,
  type ManualRunPreview,
  type ManualRunStatus,
} from "@/features/initiative-7/services/manual-run-api"
import { formatRebuiltAt } from "@/features/initiative-7/utils/rebuilt-at"
import { useRoles } from "@/hooks/use-roles"
import { ApiError } from "@/lib/api/client"
import { requiredRolesText, ROLES } from "@/lib/auth/roles"
import { cn, formatCount } from "@/lib/utils"

function formatDay(iso: string | null): string {
  if (!iso) return "—"
  const date = new Date(`${iso}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return iso
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(
    date,
  )
}

function errorText(error: unknown): string {
  if (error instanceof ApiError) return error.message
  return "The request could not be sent. Try again."
}

/** The status pill beside the button. */
export function ManualRunStatusPill({ status }: { status: ManualRunStatus }) {
  const active = isActive(status)
  const icon = active ? (
    <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden />
  ) : status.state === "succeeded" ? (
    <CheckCircle2 className="size-3.5 shrink-0" aria-hidden />
  ) : (
    <XCircle className="size-3.5 shrink-0" aria-hidden />
  )
  return (
    <span
      role="status"
      title={status.state === "failed" && status.lastError ? status.lastError : undefined}
      className={cn(
        "inline-flex max-w-md items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium",
        active && "border-action bg-action/10 text-action",
        status.state === "succeeded" && "border-success/40 bg-success/10 text-success",
        status.state === "failed" && "border-destructive/40 bg-destructive/10 text-destructive",
      )}
    >
      {icon}
      <span className="truncate">{statusText(status)}</span>
    </span>
  )
}

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium text-foreground">{value}</span>
    </div>
  )
}

function PreviewBody({ preview }: { preview: ManualRunPreview }) {
  const lastRun = formatRebuiltAt(preview.lastSuccessfulRunAt)
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5 rounded-lg border border-border p-3">
        <Fact label="Last successful run" value={lastRun?.label ?? "None yet"} />
        <Fact label="Next quarterly run (automatic)" value={formatDay(preview.nextQuarterlyRunOn)} />
        <Fact label="Material-plants to regenerate" value={formatCount(preview.eligible)} />
        <Fact label="Protected material-plants (kept as they are)" value={formatCount(preview.protectedTotal)} />
        <ul className="ml-3 flex flex-col gap-0.5 text-xs text-muted-foreground">
          {preview.protectedBreakdown.map((item) => (
            <li key={item.label} className="flex justify-between gap-4">
              <span>{item.label}</span>
              <span>{formatCount(item.count)}</span>
            </li>
          ))}
        </ul>
      </div>
      <p className="text-xs text-muted-foreground">
        Protected recommendations keep their values, approval history and SAP adoption tracking. Materials new to the
        SAP data are added as well. The quarterly run on {formatDay(preview.nextQuarterlyRunOn)} still runs as
        scheduled. A failed attempt is retried automatically, up to {preview.maxAttempts} attempts in all; if every
        attempt fails, the current recommendations stay unchanged.
      </p>
      {preview.countsForCurrentQuarter && (
        <p className="rounded-md border border-action/40 bg-action/10 p-2 text-xs text-action">
          This quarter&apos;s automatic run has not succeeded yet. If this run succeeds, it counts as the quarterly run
          and the automatic one will not repeat it.
        </p>
      )}
      {preview.quarterlyWarning && (
        <p className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 p-2 text-xs text-warning">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {preview.quarterlyWarning}
        </p>
      )}
      {/* A run is already going in the nightly window. When it is also why the button is off, it is said once, there. */}
      {preview.nightlyWarning && preview.nightlyWarning !== preview.blockedReason && (
        <p className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 p-2 text-xs text-warning">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {preview.nightlyWarning}
        </p>
      )}
    </div>
  )
}

function ConfirmDialog({
  open,
  onOpenChange,
  onStarted,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onStarted: (runId: number) => void
}) {
  const [preview, setPreview] = useState<ManualRunPreview | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reason, setReason] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  // Mounted fresh on every open (see GenerateRecommendations), so the state above starts empty each time.
  useEffect(() => {
    if (!open) return
    let live = true
    fetchManualRunPreview()
      .then((value) => live && setPreview(value))
      .catch((error) => live && setLoadError(errorText(error)))
    return () => {
      live = false
    }
  }, [open])

  const trimmed = reason.trim()
  const canSubmit = Boolean(preview?.canStart) && trimmed.length > 0 && !submitting

  async function submit() {
    if (!canSubmit) return
    setSubmitting(true)
    setSubmitError(null)
    try {
      const { runId } = await startManualRun(trimmed)
      onStarted(runId)
      onOpenChange(false)
    } catch (error) {
      setSubmitError(errorText(error))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Generate new recommendations</DialogTitle>
          <DialogDescription>
            Runs the full pipeline now on the latest SAP data. Recommendations that are in approval, returned, held,
            waiting for SAP or being tracked for SAP adoption are not changed.
          </DialogDescription>
        </DialogHeader>

        {loadError && <p className="text-sm text-destructive">{loadError}</p>}
        {!preview && !loadError && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden /> Checking what the run would change…
          </p>
        )}
        {preview && <PreviewBody preview={preview} />}
        {preview && !preview.canStart && preview.blockedReason && (
          <p className="rounded-md border border-destructive/40 bg-destructive/10 p-2 text-sm text-destructive">
            {preview.blockedReason}
          </p>
        )}

        {preview?.canStart && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="manual-run-reason">Reason (required)</Label>
            <Textarea
              id="manual-run-reason"
              value={reason}
              maxLength={500}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Why are new recommendations needed before the next quarterly run?"
              aria-invalid={reason.length > 0 && trimmed.length === 0}
            />
          </div>
        )}
        {submitError && <p className="text-sm text-destructive">{submitError}</p>}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={!canSubmit}>
            {submitting ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <RefreshCw className="size-4" />}
            Generate
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** The button, its dialog and the run's status, for the Recommendations page header. */
export function GenerateRecommendations() {
  const { hasRole, loading } = useRoles()
  const { status, follow } = useManualRun()
  const [open, setOpen] = useState(false)
  const allowed = hasRole(ROLES.INVENTORY_CONTROLLER)
  const running = isActive(status)

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {status && worthShowing(status) && <ManualRunStatusPill status={status} />}
      <Button
        size="sm"
        // A solid action-blue button: the page's main action, set apart from the "Last rebuilt" badge beside it.
        className="rounded-full bg-action px-4 text-sm font-semibold text-white shadow-md hover:bg-action/90 hover:text-white disabled:opacity-60"
        onClick={() => setOpen(true)}
        disabled={loading || !allowed || running}
        title={
          !allowed && !loading
            ? requiredRolesText(ROLES.INVENTORY_CONTROLLER)
            : running
              ? "A run is already in progress"
              : undefined
        }
      >
        <Sparkles className="size-4" aria-hidden />
        Generate new recommendations
      </Button>
      {open && <ConfirmDialog open={open} onOpenChange={setOpen} onStarted={follow} />}
    </div>
  )
}
