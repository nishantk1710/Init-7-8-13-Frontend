"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { CircleSlash, FlaskConical, Loader2 } from "lucide-react"
import { toast } from "sonner"

import { RequestCreatedDialog } from "@/components/assistant/request/request-created-dialog"
import { RequestLinesTable } from "@/components/assistant/request/request-lines-table"
import { NotEnabledNotice } from "@/components/assistant/request/request-builder"
import { downloadRequest } from "@/components/assistant/request/request-export"
import { Chip, CopyReferenceButton } from "@/components/assistant/request/request-parts"
import { useRequest } from "@/components/assistant/request/use-requests"
import { DownloadMenu } from "@/components/shared/download-menu"
import { Button, buttonVariants } from "@/components/ui/button"
import { RequestDetailSkeletonBody } from "@/components/assistant/skeletons"
import {
  isNotEnabled,
  simulateRequestReservation,
  uatEnabled,
  type ApiRequest,
} from "@/lib/api/assistant-requests"
import { ApiError } from "@/lib/api/client"
import { departmentLabel } from "@/lib/assistant/request/record"
import { formatInstant } from "@/lib/assistant/trace-format"
import { submittedBy } from "@/lib/assistant/session-view"
import { cn } from "@/lib/utils"

/**
 * A submitted request: the reference to type into SAP, every line's `R…/n`, and
 * what SAP has linked so far. A request is one SAP reservation: the bare `R…`
 * goes into its header text, and SAP copies that to every item. The `/n` is how
 * a line is quoted here; linking tells the lines apart by material and plant.
 */
export function RequestSummary({ requestId }: { requestId: string }) {
  const { data: request, error, loading, reload } = useRequest(requestId)
  if (loading) return <RequestDetailSkeletonBody />
  if (isNotEnabled(error)) return <NotEnabledNotice />
  if (!request) {
    return (
      <div className="flex flex-col items-start gap-3 rounded-xl border border-border bg-card p-5">
        <p className="text-sm text-foreground">
          {error instanceof ApiError ? error.detailText() : `Request ${requestId} could not be loaded.`}
        </p>
        <Link href="/assistant/requests/new" className={buttonVariants({ variant: "outline", size: "sm" })}>
          Start a new request
        </Link>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      <RequestCreatedDialog request={request} />
      {/* Request B (user review, 24 Dec 2026): one header card, then the lines as a table. */}
      <section aria-label="Request" className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">Request reference</span>
            <span className="flex flex-wrap items-center gap-3">
              <span className="font-mono text-3xl font-semibold tracking-[0.18em] break-all text-action select-all">
                {request.requestId}
              </span>
              <Chip tone="ready">Submitted</Chip>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 [&_[data-slot=button]]:min-h-11">
            <DownloadMenu onDownload={(format) => downloadRequest(request, format)} />
            <CopyReferenceButton value={request.requestId} />
          </div>
        </div>
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-3 lg:grid-cols-5">
          <MetaField label="Requested for">{request.requestedFor || request.requester}</MetaField>
          <MetaField label="Department">
            {departmentLabel(request)}
            {request.departmentNote && (
              <span className="block text-xs font-normal text-muted-foreground">{request.departmentNote}</span>
            )}
          </MetaField>
          <MetaField label="Plant">
            <span className="font-mono">{request.plant}</span>
          </MetaField>
          <MetaField label="Submitted">
            {formatInstant(request.issuedAt)}
            {/* The signed-in user who submitted it (24 Dec 2026). */}
            {submittedBy(request.requesterName, request.requester) && (
              <span className="block text-xs font-normal text-muted-foreground">
                by {submittedBy(request.requesterName, request.requester)}
              </span>
            )}
          </MetaField>
          <MetaField label="Lines">{request.lines.length}</MetaField>
        </dl>
        <p className="rounded-lg border border-action/30 bg-action/5 px-4 py-2.5 text-sm text-foreground">
          Type <span className="font-mono font-semibold">{request.requestId}</span>{" "}once into the SAP
          reservation&rsquo;s header text. SAP copies it to every item&rsquo;s text (SGTXT); do not add /1, /2. Each
          SAP item is matched to its line by material and plant.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold text-foreground">Lines</h2>
        <RequestLinesTable request={request} />
        <p className="text-xs text-muted-foreground">
          Saving: what was asked for less what was chosen, at each plant&rsquo;s MBEW price (VERPR ÷ PEINH), an estimate
          at submit. How it is met uses the stock and open PO the line&rsquo;s session showed on the day.
        </p>
      </section>

      {request.skipped.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-base font-semibold text-foreground">No session: reserve as usual</h2>
          <ul className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card">
            {request.skipped.map((s) => (
              <li key={`${s.materialId}-${s.plant}`} className="flex flex-wrap items-start gap-3 px-4 py-3 text-sm">
                <CircleSlash className="mt-0.5 size-4 text-muted-foreground" aria-hidden />
                <span className="font-mono text-xs font-semibold">{s.materialId}</span>
                <span className="min-w-0 flex-1">
                  <span className="text-[11px] text-muted-foreground">Plant {s.plant}</span>
                  <span className="block text-xs text-muted-foreground">{s.reason}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <LiveLinks request={request} onSimulated={reload} />

      <div className="flex flex-wrap items-center gap-2 [&_[data-slot=button]]:min-h-11">
        <Link href="/assistant/requests/new" className={cn(buttonVariants({ size: "lg" }), "min-h-11 px-4 font-semibold")}>
          New request
        </Link>
        <Link
          href="/assistant/requests"
          className={cn(buttonVariants({ variant: "outline", size: "lg" }), "min-h-11 px-4 font-semibold")}
        >
          All requests
        </Link>
      </div>
    </div>
  )
}

/**
 * Live: links appear when a SAP extract carrying the references is loaded.
 * Where the backend's UAT stand-in is on (never in production), one button
 * simulates the request's reservation -- an item per line to be reserved.
 */
function LiveLinks({ request, onSimulated }: { request: ApiRequest; onSimulated: () => void }) {
  const [uat, setUat] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    uatEnabled().then(setUat)
  }, [])
  const linked = request.lines.reduce((n, l) => n + l.linkedReservations.length, 0)

  async function simulate() {
    setBusy(true)
    try {
      await simulateRequestReservation(request.requestId)
      toast.success("Simulated SAP reservation created", { description: "Its items carry the request reference." })
      onSimulated()
    } catch (error) {
      toast.error("Could not simulate", {
        description: error instanceof ApiError ? error.detailText() : "The backend did not answer.",
      })
    }
    setBusy(false)
  }

  return (
    <section className="flex flex-col gap-2 rounded-xl border border-dashed border-border bg-card p-4 text-sm text-muted-foreground">
      <span>
        {linked === 0
          ? "No SAP reservation item carries these references yet. Links appear here once a SAP extract with the item texts is loaded."
          : `${linked} SAP reservation item${linked === 1 ? "" : "s"} linked so far.`}
      </span>
      {uat && (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={simulate}>
            {busy ? <Loader2 className="animate-spin" /> : <FlaskConical />}
            Simulate SAP reservation (UAT)
          </Button>
          <span>UAT only: stands in for the requester typing the request reference into SAP.</span>
        </div>
      )}
    </section>
  )
}

function MetaField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-semibold break-words text-foreground">{children}</dd>
    </div>
  )
}
