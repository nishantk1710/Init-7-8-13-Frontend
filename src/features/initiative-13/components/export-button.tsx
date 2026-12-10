"use client"

import { useState, useTransition } from "react"
import { Download, Loader2 } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { exportedMessage, exportLabel } from "@/features/initiative-13/export-fetch"
import { preloadExcel } from "@/lib/export-excel"
import { cn } from "@/lib/utils"

/** What an export reports back: how many rows the file holds, out of how many matched. */
export type ExportResult = { exported: number; total: number | null }

/** Past this, a failure is reported as the export taking too long, not as a fault. */
const SLOW_MS = 60_000

/**
 * An Excel export of what the screen's filters match, fetched when pressed.
 *
 * The tables beside these buttons hold one page of 25 rows, so an export of
 * "what is on screen" would be one page. `onExport` asks the server for the
 * first `EXPORT_ROW_LIMIT` of them (see `export-fetch.ts`), builds the
 * workbook and reports how many rows it holds; the button then says so --
 * "Exported 812 rows." or "Exported the first 5,000 of 42,118 rows …" -- so a
 * partial file is never mistaken for the whole set (user, 10 Dec 2026).
 *
 * The label says "Export first 5,000" up front when the page knows its total
 * is larger. exceljs starts loading on hover, so the first click does not wait
 * for it. A failure says so rather than downloading an empty file, and a slow
 * one says to narrow the filters.
 */
export function ExportButton({
  label,
  total,
  onExport,
}: {
  /** Fixed label; by default "Export Excel", or "Export first 5,000" when `total` is larger. */
  label?: string
  /** Every row the screen's filters match, when the page knows it. */
  total?: number | null
  onExport: () => Promise<ExportResult | void>
}) {
  const [isPending, startTransition] = useTransition()
  const [failure, setFailure] = useState<string | null>(null)

  return (
    <div className="flex items-center gap-2">
      {failure && <span className="text-xs text-destructive">{failure}</span>}
      <Button
        size="sm"
        variant="outline"
        className={cn("whitespace-nowrap", "h-9 min-h-9! border-action bg-action/10 font-semibold text-action shadow-sm hover:bg-action/20 hover:text-action")}
        disabled={isPending}
        onPointerEnter={preloadExcel}
        onFocus={preloadExcel}
        onClick={() =>
          startTransition(async () => {
            setFailure(null)
            const started = Date.now()
            try {
              const result = await onExport()
              if (result) toast.success(exportedMessage(result.exported, result.total))
            } catch {
              setFailure(
                Date.now() - started > SLOW_MS
                  ? "Export took too long — narrow it with a filter and try again."
                  : "Export failed — try again."
              )
            }
          })
        }
      >
        {isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
        {isPending ? "Preparing…" : (label ?? exportLabel(total))}
      </Button>
    </div>
  )
}
