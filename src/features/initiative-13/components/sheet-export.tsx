"use client"

import { ExportButton } from "@/features/initiative-13/components/export-button"
import {
  exportCapturedPlansSheet,
  exportExceptionsSheet,
  exportGrniSheet,
  exportProcurementLinesSheet,
  exportReservationLedgerSheet,
  exportUsageSheet,
  type Sheet,
} from "@/features/initiative-13/export-sheets"
import { datedFilename } from "@/features/initiative-13/export-fetch"
import { downloadExcel } from "@/lib/utils"

/** Each export, by what it exports: the file name and its server action. */
const EXPORTS = {
  usage: { file: "oar-usage-pattern.xlsx", sheet: "Usage pattern", load: exportUsageSheet },
  grni: { file: "oar-30-day-gr-not-issued.xlsx", sheet: "GR not issued", load: exportGrniSheet },
  reservations: { file: "oar-ledger-reservations.xlsx", sheet: "Reservations", load: exportReservationLedgerSheet },
  procurementLines: {
    file: "oar-ledger-procurement-lines.xlsx",
    sheet: "Procurement lines",
    load: exportProcurementLinesSheet,
  },
  exceptions: { file: "oar-exceptions.xlsx", sheet: "Exceptions", load: exportExceptionsSheet },
  capturedPlans: { file: "oar-captured-plans.xlsx", sheet: "Captured plans", load: exportCapturedPlansSheet },
} as const

export type SheetExportKind = keyof typeof EXPORTS

/**
 * "Export Excel" for a screen that had no export (UAT, 25 Nov 2026): the first
 * `EXPORT_ROW_LIMIT` rows the screen's current filters match, not the page on
 * screen, fetched by a Server Action when pressed (`export-sheets.ts`). The file
 * is named for the day it was exported. A client component so the page around
 * it stays a server component; `filters` are the screen's own, from its URL, and
 * `total` (when the page has it) lets the label say "Export first 5,000".
 */
export function SheetExport({
  kind,
  filters = {},
  total,
}: {
  kind: SheetExportKind
  filters?: Record<string, string | undefined>
  total?: number | null
}) {
  return (
    <ExportButton
      total={total}
      onExport={async () => {
        const { file, sheet, load } = EXPORTS[kind]
        const result: Sheet = await (load as (f: Record<string, string | undefined>) => Promise<Sheet>)(filters)
        if (!(await downloadExcel(datedFilename(file), result.headers, result.rows, sheet))) {
          throw new Error("The workbook could not be built")
        }
        return { exported: result.rows.length, total: result.total }
      }}
    />
  )
}
