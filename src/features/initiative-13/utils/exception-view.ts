import type { ActException } from "@/lib/api/i13"
import { formatIsoDateDMY } from "@/lib/utils"

/**
 * What the Exceptions table and its opened row say (user review, 24 Dec 2026):
 * the "Why it was raised" column in one short line, and where the exception
 * stands as a strip of steps. The opened row shows only what no column does.
 */

/** `evidence.no_plan_reason`, the backend's NoPlanReason, in words. */
export const NO_PLAN_REASON_LABEL: Record<string, string> = {
  MISSING_SESSION: "No assistant session",
  INVALID_SESSION: "Session not valid",
  SESSION_WITHOUT_PLAN: "Session without a plan",
}

/** "12.000" -> "12": SAP quantities as people read them. */
function quantity(value: string | undefined): string {
  if (!value) return "?"
  const n = Number(value)
  return Number.isFinite(n) ? n.toLocaleString("en-US", { maximumFractionDigits: 3 }) : value
}

/** Detection's own text with its ISO dates as "4 Nov 2026": the fallback. */
function readable(reason: string): string {
  return reason.replace(/\b\d{4}-\d{2}-\d{2}\b/g, (iso) => formatIsoDateDMY(iso))
}

/** The "Why it was raised" column: one short line, from the evidence detection recorded. */
export function whyRaised(exception: Pick<ActException, "exceptionType" | "evidence" | "reason">): string {
  const ev = exception.evidence ?? {}
  switch (exception.exceptionType) {
    case "NOT_ISSUED_30_DAYS": {
      if (!ev.since) break
      const days = ev.days ? `${ev.days} days` : "30 days"
      const since = formatIsoDateDMY(ev.since)
      if (ev.basis === "PLANNED") return `Planned use from ${since}, nothing issued in ${days}`
      if (ev.basis === "RECEIVED") return `Received ${since}, nothing issued in ${days}`
      return `Required by ${since}, nothing issued in ${days}`
    }
    case "PLAN_BREACH":
      if (ev.planned_use_date) return `Plan window ended ${formatIsoDateDMY(ev.planned_use_date)}, nothing issued`
      break
    case "NO_PLAN":
      return `Reserved without an assistant plan (${(NO_PLAN_REASON_LABEL[ev.no_plan_reason] ?? "no plan").toLowerCase()})`
    case "QUANTITY_OVERRIDE":
      if (ev.requested_quantity && ev.suggested_quantity)
        return `Kept ${quantity(ev.requested_quantity)} against the suggested ${quantity(ev.suggested_quantity)}`
      break
  }
  return readable(exception.reason)
}

export type StepState = "done" | "late" | "current" | "todo"
export type ExceptionStep = { label: string; detail: string; state: StepState }

function day(iso: string | null | undefined): string | null {
  return iso ? formatIsoDateDMY(iso) : null
}

/**
 * Where the exception stands, oldest first: what started it, when it was
 * raised, the requester's turn, the plant's HOD, closed. Red is late, yellow
 * is the step it is on, green is done, empty is still to come.
 */
export function exceptionSteps(exception: ActException, now: Date = new Date()): ExceptionStep[] {
  const ev = exception.evidence ?? {}
  const closed = exception.status === "RESOLVED"
  const steps: ExceptionStep[] = []

  if (exception.exceptionType === "NOT_ISSUED_30_DAYS" && ev.since) {
    const label = ev.basis === "PLANNED" ? "Planned use starts" : ev.basis === "RECEIVED" ? "Goods received" : "Required by"
    steps.push({ label, detail: formatIsoDateDMY(ev.since), state: "done" })
  } else if (exception.exceptionType === "PLAN_BREACH" && ev.planned_use_date) {
    steps.push({ label: "Plan window ends", detail: formatIsoDateDMY(ev.planned_use_date), state: "done" })
  }

  steps.push({ label: "Exception raised", detail: day(exception.detectedAt) ?? "—", state: closed ? "done" : "late" })

  const due = exception.requesterDueAt ? new Date(exception.requesterDueAt) : null
  const overdue = due !== null && !Number.isNaN(due.getTime()) && due.getTime() < now.getTime()
  switch (exception.status) {
    case "OPEN":
      steps.push({ label: "Waiting for the requester", detail: "No owner found yet", state: "current" })
      break
    case "AWAITING_REQUESTER":
      steps.push({
        label: "Waiting for the requester",
        detail: due ? `Reason due ${day(exception.requesterDueAt)}` : "Reason asked",
        state: overdue ? "late" : "current",
      })
      break
    case "CONFIRMED":
      steps.push({ label: "Requester answered", detail: "Reason recorded", state: "done" })
      break
    default:
      steps.push({
        label: "Waiting for the requester",
        detail: exception.escalatedAt ? "No reason in time" : "Not needed",
        state: "done",
      })
  }

  steps.push(
    exception.escalatedAt
      ? { label: "Plant HOD", detail: `Since ${day(exception.escalatedAt)}`, state: closed ? "done" : "late" }
      : { label: "Plant HOD", detail: "If no reason is given", state: "todo" }
  )
  steps.push(
    closed
      ? { label: "Closed", detail: day(exception.resolvedAt) ?? "Closed", state: "done" }
      : { label: "Closed", detail: "Not yet", state: "todo" }
  )
  return steps
}
