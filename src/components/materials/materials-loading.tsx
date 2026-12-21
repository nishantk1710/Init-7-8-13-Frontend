"use client"

import { useRouter } from "next/navigation"
import { useEffect, useTransition } from "react"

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
