"use client"

import { useRouter } from "next/navigation"
import { useEffect, useState, useTransition } from "react"
import { Loader2 } from "lucide-react"

import { Bone, SkeletonBody, SkeletonTable } from "@/components/shared/page-skeleton"

/** Seconds between automatic retries; the backend's Retry-After. */
const RETRY_SECONDS = 30

/** The table's columns: material number and description, plant, MRP type, criticality, ROP, max stock, classification, stock. */
export const MATERIALS_TABLE_COLUMNS = 9

/**
 * Shown while the backend is still reading the list from SAP (it answers 503
 * until the first read lands, which can take a few minutes after a deploy).
 * The table in bones, like every other page that waits for its data
 * (components/shared/page-skeleton.tsx), and the page asks again every 30
 * seconds by itself, so the rows appear without anyone pressing anything.
 * `message` is the backend's sentence, which also says so when the last read failed.
 */
export function MaterialsLoadingSkeleton({ message }: { message: string }) {
  const router = useRouter()
  const [, startTransition] = useTransition()

  useEffect(() => {
    const timer = window.setInterval(() => startTransition(() => router.refresh()), RETRY_SECONDS * 1000)
    return () => window.clearInterval(timer)
  }, [router])

  return (
    <SkeletonBody label="Loading materials from SAP">
      <SkeletonTable rows={10} columns={MATERIALS_TABLE_COLUMNS} />
      <Bone className="h-2.5 w-64" />
      {/* The backend's own sentence: "still loading", or "could not be read ... tried again in a minute". */}
      <p className="text-xs text-muted-foreground">
        {message} This page checks again every {RETRY_SECONDS} seconds.
      </p>
    </SkeletonBody>
  )
}

/** Seconds between checks while criticality and movement are still loading. */
const EXTRAS_CHECK_SECONDS = 10

/** Checks before giving up (about six minutes). */
const EXTRAS_MAX_CHECKS = 36

/**
 * Under a table whose Criticality and movement cells are still empty because
 * the backend reads them after the list. Asks the server again every 10
 * seconds, so the cells fill in by themselves without anyone reloading; the
 * page stops rendering this once they have landed. After about six minutes it
 * stops asking and says so, rather than polling a read that is not going to
 * finish.
 */
export function MaterialsExtrasLoading() {
  const router = useRouter()
  const [, startTransition] = useTransition()
  const [checks, setChecks] = useState(0)
  const gaveUp = checks >= EXTRAS_MAX_CHECKS

  useEffect(() => {
    if (gaveUp) return
    const timer = window.setTimeout(() => {
      setChecks((n) => n + 1)
      startTransition(() => router.refresh())
    }, EXTRAS_CHECK_SECONDS * 1000)
    return () => window.clearTimeout(timer)
  }, [checks, gaveUp, router])

  return gaveUp ? (
    <p className="text-xs text-muted-foreground">
      Criticality and movement are taking longer than expected. Reload the page to check again.
    </p>
  ) : (
    <p role="status" className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <Loader2 className="size-3 animate-spin" aria-hidden="true" />
      Loading criticality and movement. They fill in on their own; no need to reload.
    </p>
  )
}
