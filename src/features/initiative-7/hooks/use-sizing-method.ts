"use client"

import { useEffect, useState } from "react"

import { fetchSizingMethod } from "@/features/initiative-7/services/i7-api"
import type { ApiSizingMethodInfo } from "@/features/initiative-7/types/api"

/** The sizing configuration in force (GET /sizing-method). `enabled` must be true only for an Admin: the endpoint is
 * admin-only, and for anyone else it is never called. `null` while loading, when disabled, or when it could not be read. */
export function useSizingMethod(enabled: boolean): ApiSizingMethodInfo | null {
  const [info, setInfo] = useState<ApiSizingMethodInfo | null>(null)

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    fetchSizingMethod()
      .then((result) => {
        if (!cancelled) setInfo(result)
      })
      .catch(() => {
        // A read-only convenience line: failing to load it is not worth an error on the page.
        if (!cancelled) setInfo(null)
      })
    return () => {
      cancelled = true
    }
  }, [enabled])

  return enabled ? info : null
}
