// "Generate new recommendations": an Inventory Controller's manual, mid-quarter run of the I07 pipeline.
//
// Three backend calls (app/api/i7/pipeline_runs.py):
//   GET  /v1/i7/pipeline-runs/manual-preview  -- what the confirmation dialog shows
//   POST /v1/i7/pipeline-runs                 -- start it (202 with the run id; it runs in the background)
//   GET  /v1/i7/pipeline-runs/latest          -- polled for progress; `manual` covers every retry of the request
//
// The POST sends only the reason. Who asked is taken by the backend from the request's own identity, like the approval
// writes in i7-api.ts -- never from the body.

import { apiFetch, ApiError } from "@/lib/api/client"

const BASE = "/v1/i7/pipeline-runs"

/** The pipeline's stages in order (app/initiatives/i7/pipeline.py STAGES), for "stage 4 of 9". */
export const PIPELINE_STAGES = [
  "staging",
  "classification",
  "features",
  "forecasting",
  "inventory",
  "oar",
  "reverse_conversion",
  "recommendations",
  "stockout_risk",
] as const

const STAGE_LABEL: Record<string, string> = {
  staging: "loading SAP data",
  classification: "classifying materials",
  features: "building features",
  forecasting: "forecasting",
  inventory: "calculating stock levels",
  oar: "finding similar materials",
  reverse_conversion: "checking OAR conversions",
  recommendations: "writing recommendations",
  stockout_risk: "updating stockout risk",
}

// --- Wire shapes --------------------------------------------------------------------------------------------------

interface ApiProtectedBreakdown {
  pending_approval: number
  returned: number
  held: number
  approved_awaiting_sap: number
  in_sap_adoption: number
}

export interface ApiManualRunPreview {
  last_successful_run_at: string | null
  next_quarterly_run_on: string | null
  days_until_next_quarterly: number | null
  quarterly_warning: string | null
  counts_for_current_quarter: boolean
  eligible_material_plants: number
  protected_material_plants: number
  protected_breakdown: ApiProtectedBreakdown
  can_start: boolean
  blocked_code: string | null
  blocked_reason: string | null
  max_attempts: number
  nightly_window: string
  /** Set only when a run is already going in the nightly window (22:00-04:00 SAST): rebuild after 04:00. */
  nightly_warning?: string | null
}

interface ApiStage {
  name: string
  status: string
}

interface ApiManualAttempt {
  run_id: number
  attempt: number
  status: string
  failed_stage: string | null
  error: string | null
  started_at: string
  finished_at: string | null
}

export interface ApiManualChain {
  state: ManualRunState
  request_run_id: number
  latest_run_id: number
  attempts_made: number
  max_attempts: number
  requested_by: string | null
  request_reason: string | null
  next_retry_at: string | null
  latest_stages: ApiStage[]
  attempts: ApiManualAttempt[]
}

export interface ApiPipelineRunDetail {
  run_id: number
  status: string
  trigger_reason: string
  finished_at: string | null
  started_at: string
  manual: ApiManualChain | null
}

interface ApiManualRunAccepted {
  run_id: number
  state: ManualRunState
  max_attempts: number
}

// --- What the page uses -------------------------------------------------------------------------------------------

export type ManualRunState = "queued" | "running" | "retrying" | "succeeded" | "failed"

export interface ManualRunPreview {
  lastSuccessfulRunAt: string | null
  nextQuarterlyRunOn: string | null
  daysUntilNextQuarterly: number | null
  quarterlyWarning: string | null
  countsForCurrentQuarter: boolean
  eligible: number
  protectedTotal: number
  protectedBreakdown: { label: string; count: number }[]
  canStart: boolean
  blockedReason: string | null
  maxAttempts: number
  nightlyWindow: string
  /** "The nightly rebuild is running ... rebuild after 04:00 SAST" -- only when a run is going at night. */
  nightlyWarning: string | null
}

export interface ManualRunStatus {
  requestRunId: number
  state: ManualRunState
  attemptsMade: number
  maxAttempts: number
  /** Stages finished by the current attempt. */
  stagesDone: number
  /** The stage running now, in words, while the run is going. */
  currentStage: string | null
  nextRetryAt: string | null
  lastError: string | null
  finishedAt: string | null
}

const BREAKDOWN_LABEL: [keyof ApiProtectedBreakdown, string][] = [
  ["pending_approval", "Pending approval"],
  ["returned", "Returned"],
  ["held", "Held"],
  ["approved_awaiting_sap", "Approved, waiting for SAP"],
  ["in_sap_adoption", "Being tracked for SAP adoption"],
]

export function mapPreview(api: ApiManualRunPreview): ManualRunPreview {
  return {
    lastSuccessfulRunAt: api.last_successful_run_at,
    nextQuarterlyRunOn: api.next_quarterly_run_on,
    daysUntilNextQuarterly: api.days_until_next_quarterly,
    quarterlyWarning: api.quarterly_warning,
    countsForCurrentQuarter: api.counts_for_current_quarter,
    eligible: api.eligible_material_plants,
    protectedTotal: api.protected_material_plants,
    protectedBreakdown: BREAKDOWN_LABEL.map(([key, label]) => ({ label, count: api.protected_breakdown[key] ?? 0 })),
    canStart: api.can_start,
    blockedReason: api.blocked_reason,
    maxAttempts: api.max_attempts,
    nightlyWindow: api.nightly_window,
    nightlyWarning: api.nightly_warning ?? null,
  }
}

/** The manual request a run belongs to, or ``null`` for a quarterly (or script) run. */
export function mapStatus(api: ApiPipelineRunDetail): ManualRunStatus | null {
  const chain = api.manual
  if (!chain) return null
  const done = chain.latest_stages.filter((stage) => stage.status === "succeeded").length
  const running = chain.state === "running"
  const next = running ? PIPELINE_STAGES[done] : undefined
  const latest = chain.attempts[chain.attempts.length - 1]
  return {
    requestRunId: chain.request_run_id,
    state: chain.state,
    attemptsMade: chain.attempts_made,
    maxAttempts: chain.max_attempts,
    stagesDone: done,
    currentStage: next ? (STAGE_LABEL[next] ?? next) : null,
    nextRetryAt: chain.next_retry_at,
    lastError: latest?.error ?? null,
    finishedAt: latest?.finished_at ?? null,
  }
}

/** Whether the page should keep polling. */
export function isActive(status: ManualRunStatus | null): boolean {
  return status !== null && (status.state === "queued" || status.state === "running" || status.state === "retrying")
}

function time(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso))
}

/** One line for the status pill. */
export function statusText(status: ManualRunStatus): string {
  const attempt = status.attemptsMade > 1 ? ` (attempt ${status.attemptsMade} of ${status.maxAttempts})` : ""
  switch (status.state) {
    case "queued":
      return `Starting new recommendations${attempt}…`
    case "running":
      return `Generating recommendations${attempt}: stage ${Math.min(status.stagesDone + 1, PIPELINE_STAGES.length)} of ${
        PIPELINE_STAGES.length
      }${status.currentStage ? `, ${status.currentStage}` : ""}`
    case "retrying":
      return `Attempt ${status.attemptsMade} of ${status.maxAttempts} failed; retrying${
        status.nextRetryAt ? ` at ${time(status.nextRetryAt)}` : ""
      }`
    case "succeeded":
      return "New recommendations generated"
    case "failed":
      return `Generating new recommendations failed after ${status.attemptsMade} attempt${
        status.attemptsMade === 1 ? "" : "s"
      }. The existing recommendations are unchanged.`
  }
}

// --- Calls --------------------------------------------------------------------------------------------------------

export async function fetchManualRunPreview(): Promise<ManualRunPreview> {
  return mapPreview(await apiFetch<ApiManualRunPreview>(`${BASE}/manual-preview`))
}

export async function startManualRun(reason: string): Promise<{ runId: number; maxAttempts: number }> {
  const response = await apiFetch<ApiManualRunAccepted>(BASE, {
    method: "POST",
    body: JSON.stringify({ reason }),
  })
  return { runId: response.run_id, maxAttempts: response.max_attempts }
}

export async function fetchRunStatus(runId: number): Promise<ManualRunStatus | null> {
  return mapStatus(await apiFetch<ApiPipelineRunDetail>(`${BASE}/${runId}`))
}

/** The newest run, when it was made by the button; ``null`` when there is none or it is a quarterly run. */
export async function fetchLatestManualRun(): Promise<ManualRunStatus | null> {
  try {
    return mapStatus(await apiFetch<ApiPipelineRunDetail>(`${BASE}/latest`))
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null
    throw error
  }
}
