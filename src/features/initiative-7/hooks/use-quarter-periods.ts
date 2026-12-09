// GET /reports/quarterly/periods: the report quarters as the backend defines them (its quarterly run settings).

"use client"

import { useEffect, useState } from "react"

import { fetchQuarterPeriods, type QuarterPeriods } from "@/features/initiative-7/services/i7-api"
import type { AsyncState } from "@/features/initiative-7/hooks/use-live-recommendations"

/** The report quarters, fetched once. On an error `data` stays null and the caller falls back to wording that names
 * no quarter -- it never computes one itself. */
export function useQuarterPeriods(count = 6): AsyncState<QuarterPeriods> {
  const [state, setState] = useState<AsyncState<QuarterPeriods>>({ data: null, loading: true, error: null })

  useEffect(() => {
    let cancelled = false
    fetchQuarterPeriods(count)
      .then((data) => {
        if (!cancelled) setState({ data, loading: false, error: null })
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setState({
          data: null,
          loading: false,
          error: error instanceof Error ? error : new Error("Failed to load the report quarters."),
        })
      })
    return () => {
      cancelled = true
    }
  }, [count])

  return state
}
