"use client"

import { useState } from "react"
import { Download } from "lucide-react"

import { Button } from "@/components/ui/button"
import { ApiError } from "@/lib/api/client"
import { fetchCriticalityDowngradesExcelBlob } from "@/features/initiative-7/services/i7-api"

/**
 * "Export criticality changes (Excel)": the materials a reviewer said are not production stoppers, whose criticality the
 * inventory team is to change to Normal in SAP. The workbook is built by the backend; this only downloads it.
 */
export function CriticalityDowngradesExportButton({ plant }: { plant?: string }) {
  const [state, setState] = useState<"idle" | "preparing">("idle")
  const [error, setError] = useState<string | null>(null)

  async function download() {
    setError(null)
    setState("preparing")
    try {
      const { blobUrl, filename } = await fetchCriticalityDowngradesExcelBlob({ plant })
      const link = document.createElement("a")
      link.href = blobUrl
      link.download = filename
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(blobUrl)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : "The Excel export failed.")
    } finally {
      setState("idle")
    }
  }

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="shrink-0 grow-0"
        onClick={download}
        disabled={state === "preparing"}
        title="Download the materials whose criticality is to be changed to Normal in SAP, as an Excel file"
      >
        <Download className="size-3.5" />
        {state === "preparing" ? "Preparing Excel…" : "Export criticality changes (Excel)"}
      </Button>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </>
  )
}
