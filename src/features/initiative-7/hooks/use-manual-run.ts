// The manual run ("Generate new recommendations") the Recommendations page shows.
//
// On load it reads the newest pipeline run: a manual request still going (or waiting to retry) is picked up, so the
// status survives a page reload and is the same for everyone looking. While one is going it is polled; a finished one
// stays on the page only when it finished in the last day. A failed read just leaves the status out.

"use client"

import { useCallback, useEffect, useRef, useState } from "react"

import {
  fetchLatestManualRun,
  fetchRunStatus,
  isActive,
  type ManualRunStatus,
} from "@/features/initiative-7/services/manual-run-api"

export const POLL_MS = 10_000
const SHOW_FINISHED_FOR_MS = 24 * 60 * 60 * 1000

/** Whether to show the status pill. Active requests always show; a failed one shows for a day. A succeeded one never
 * does -- "Last rebuilt" beside the button already says when the recommendations were last generated. */
export function worthShowing(status: ManualRunStatus | null, now: number = Date.now()): boolean {
  if (!status) return false
  if (isActive(status)) return true
  if (status.state === "succeeded") return false
  if (!status.finishedAt) return false
  return now - new Date(status.finishedAt).getTime() < SHOW_FINISHED_FOR_MS
}

export function useManualRun(): {
  status: ManualRunStatus | null
  /** Start following a request just made from the dialog. */
  follow: (runId: number) => void
} {
  const [status, setStatus] = useState<ManualRunStatus | null>(null)
  const [runId, setRunId] = useState<number | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    let live = true
    fetchLatestManualRun()
      .then((found) => {
        if (!live || !worthShowing(found)) return
        setStatus(found)
        if (found && isActive(found)) setRunId(found.requestRunId)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])

  useEffect(() => {
    if (runId === null) return
    let live = true
    const poll = () => {
      fetchRunStatus(runId)
        .then((next) => {
          if (!live) return
          setStatus(next)
          if (isActive(next)) timer.current = setTimeout(poll, POLL_MS)
        })
        .catch(() => {
          if (live) timer.current = setTimeout(poll, POLL_MS)
        })
    }
    poll()
    return () => {
      live = false
      if (timer.current) clearTimeout(timer.current)
    }
  }, [runId])

  const follow = useCallback((id: number) => setRunId(id), [])
  return { status, follow }
}
