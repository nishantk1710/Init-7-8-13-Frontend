// The Criticality page's data: one page of materials for the current filters. Keeps the previous
// page's rows on screen while the next one loads, so typing in the search never blanks the table.

"use client"

import { useCallback, useEffect, useState } from "react"

import { ApiError } from "@/lib/api/client"
import { fetchCriticalityMaterials } from "@/features/initiative-7/services/criticality-api"
import type { AsyncState } from "@/features/initiative-7/hooks/use-live-recommendations"
import type {
  CriticalityMaterialsPage,
  CriticalityMaterialsQuery,
} from "@/features/initiative-7/types/criticality"

export function useCriticalityMaterials(
  query: CriticalityMaterialsQuery
): AsyncState<CriticalityMaterialsPage> & { refetch: () => void } {
  const [state, setState] = useState<AsyncState<CriticalityMaterialsPage>>({
    data: null,
    loading: true,
    error: null,
  })
  const [tick, setTick] = useState(0)
  const { search, plant, criticality, classification, page, pageSize } = query

  // Reset to "loading" during render when the request changes, not in the effect
  // (react-hooks/set-state-in-effect).
  const requestKey = `${search ?? ""}|${plant ?? ""}|${criticality ?? ""}|${classification ?? ""}|${page ?? 1}|${pageSize ?? ""}|${tick}`
  const [seenKey, setSeenKey] = useState(requestKey)
  if (seenKey !== requestKey) {
    setSeenKey(requestKey)
    setState((prev) => ({ ...prev, loading: true, error: null }))
  }

  useEffect(() => {
    let cancelled = false
    fetchCriticalityMaterials({ search, plant, criticality, classification, page, pageSize })
      .then((data) => {
        if (!cancelled) setState({ data, loading: false, error: null })
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setState({
          data: null,
          loading: false,
          error:
            error instanceof ApiError || error instanceof Error
              ? error
              : new Error("Failed to load the criticality."),
        })
      })
    return () => {
      cancelled = true
    }
  }, [search, plant, criticality, classification, page, pageSize, tick])

  const refetch = useCallback(() => setTick((t) => t + 1), [])

  return { ...state, refetch }
}
