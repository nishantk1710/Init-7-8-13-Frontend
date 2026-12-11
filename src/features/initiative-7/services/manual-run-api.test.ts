import { afterEach, describe, expect, it, vi } from "vitest"

import { worthShowing } from "@/features/initiative-7/hooks/use-manual-run"
import { ApiError } from "@/lib/api/client"

import {
  type ApiManualChain,
  type ApiManualRunPreview,
  type ApiPipelineRunDetail,
  fetchLatestManualRun,
  isActive,
  mapPreview,
  mapStatus,
  PIPELINE_STAGES,
  startManualRun,
  statusText,
} from "./manual-run-api"

const apiFetch = vi.hoisted(() => vi.fn())
vi.mock("@/lib/api/client", async (original) => ({
  ...(await original<typeof import("@/lib/api/client")>()),
  apiFetch,
}))

afterEach(() => apiFetch.mockReset())

const PREVIEW: ApiManualRunPreview = {
  last_successful_run_at: "2026-12-01T23:00:00Z",
  next_quarterly_run_on: "2027-03-01",
  days_until_next_quarterly: 75,
  quarterly_warning: null,
  counts_for_current_quarter: false,
  eligible_material_plants: 120,
  protected_material_plants: 9,
  protected_breakdown: { pending_approval: 3, returned: 1, held: 2, approved_awaiting_sap: 2, in_sap_adoption: 1 },
  can_start: true,
  blocked_code: null,
  blocked_reason: null,
  max_attempts: 4,
  nightly_window: "20:00-02:00 UTC",
}

function chain(overrides: Partial<ApiManualChain> = {}): ApiPipelineRunDetail {
  return {
    run_id: 7,
    status: "running",
    trigger_reason: "manual",
    started_at: "2026-12-16T10:00:00Z",
    finished_at: null,
    manual: {
      state: "running",
      request_run_id: 7,
      latest_run_id: 7,
      attempts_made: 1,
      max_attempts: 4,
      requested_by: "ic",
      request_reason: "why",
      next_retry_at: null,
      latest_stages: [
        { name: "staging", status: "succeeded" },
        { name: "classification", status: "succeeded" },
        { name: "features", status: "succeeded" },
      ],
      attempts: [
        { run_id: 7, attempt: 1, status: "running", failed_stage: null, error: null, started_at: "x", finished_at: null },
      ],
      ...overrides,
    },
  }
}

describe("mapPreview", () => {
  it("keeps every count the dialog shows, protected groups in a fixed order", () => {
    const preview = mapPreview(PREVIEW)
    expect(preview.eligible).toBe(120)
    expect(preview.protectedTotal).toBe(9)
    expect(preview.protectedBreakdown.map((item) => [item.label, item.count])).toEqual([
      ["Pending approval", 3],
      ["Returned", 1],
      ["Held", 2],
      ["Approved, waiting for SAP", 2],
      ["Being tracked for SAP adoption", 1],
    ])
    expect(preview.nextQuarterlyRunOn).toBe("2027-03-01")
    expect(preview.canStart).toBe(true)
    expect(preview.nightlyWarning).toBeNull()
  })

  it("carries the nightly rebuild message when a run is going at night", () => {
    const warning = "The nightly rebuild is running (22:00 to 04:00 SAST). You can rebuild after 04:00 SAST, once it has finished."
    const preview = mapPreview({ ...PREVIEW, can_start: false, blocked_code: "RUN_IN_PROGRESS", blocked_reason: warning, nightly_warning: warning })
    expect(preview.nightlyWarning).toBe(warning)
    expect(preview.blockedReason).toBe(warning)
  })
})

describe("mapStatus", () => {
  it("is null for a run the button did not start", () => {
    expect(mapStatus({ ...chain(), manual: null })).toBeNull()
  })

  it("names the stage running now", () => {
    const status = mapStatus(chain())!
    expect(status.stagesDone).toBe(3)
    expect(status.currentStage).toBe("forecasting")
    expect(statusText(status)).toBe(`Generating recommendations: stage 4 of ${PIPELINE_STAGES.length}, forecasting`)
  })

  it("follows the retries and keeps polling while one is due", () => {
    const status = mapStatus(
      chain({ state: "retrying", attempts_made: 2, next_retry_at: "2026-12-16T10:30:00Z", latest_stages: [] }),
    )!
    expect(isActive(status)).toBe(true)
    expect(statusText(status)).toMatch(/^Attempt 2 of 4 failed; retrying at \d\d:\d\d [ap]m$/i)
  })

  it("says the recommendations are unchanged when every attempt failed", () => {
    const status = mapStatus(
      chain({
        state: "failed",
        attempts_made: 4,
        attempts: [
          { run_id: 9, attempt: 4, status: "failed", failed_stage: "oar", error: "boom", started_at: "x", finished_at: "2026-12-16T12:00:00Z" },
        ],
      }),
    )!
    expect(isActive(status)).toBe(false)
    expect(status.lastError).toBe("boom")
    expect(statusText(status)).toBe(
      "Generating new recommendations failed after 4 attempts. The existing recommendations are unchanged.",
    )
  })
})

describe("worthShowing", () => {
  it("shows a running request, a failed one only for a day, and never a succeeded one", () => {
    const failed = { ...mapStatus(chain({ state: "failed" }))!, finishedAt: "2026-12-16T12:00:00Z" }
    const succeeded = { ...mapStatus(chain({ state: "succeeded" }))!, finishedAt: "2026-12-16T12:00:00Z" }
    const at = new Date("2026-12-16T12:00:00Z").getTime()
    expect(worthShowing(mapStatus(chain()))).toBe(true)
    expect(worthShowing(failed, at + 60 * 60 * 1000)).toBe(true)
    expect(worthShowing(failed, at + 25 * 60 * 60 * 1000)).toBe(false)
    expect(worthShowing(succeeded, at + 60 * 1000)).toBe(false) // "Last rebuilt" already says it
    expect(worthShowing(null)).toBe(false)
  })
})

describe("calls", () => {
  it("posts only the reason -- the backend takes the requester from the request's identity", async () => {
    apiFetch.mockResolvedValue({ run_id: 12, state: "queued", max_attempts: 4 })
    await expect(startManualRun("Vendor lead times changed")).resolves.toEqual({ runId: 12, maxAttempts: 4 })
    expect(apiFetch).toHaveBeenCalledWith("/v1/i7/pipeline-runs", {
      method: "POST",
      body: JSON.stringify({ reason: "Vendor lead times changed" }),
    })
  })

  it("treats no run at all as nothing to show", async () => {
    apiFetch.mockRejectedValue(new ApiError("none", 404))
    await expect(fetchLatestManualRun()).resolves.toBeNull()
  })
})
