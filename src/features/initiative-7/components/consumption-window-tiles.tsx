"use client"

import { cn } from "@/lib/utils"
import { formatQuantity, plural, unitsLabel } from "@/features/initiative-7/utils/consumption-window"

/** What one window of months adds up to. `issues` is null when the source carries no issue counts. */
export interface WindowTotals {
  quantity: number
  issues: number | null
  monthsWithUse: number
  months: number
}

export interface WindowTileData {
  title: string
  totals: WindowTotals
  /** "Mar 2025": the latest month with use, when known. */
  lastUsed: string | null
}

function WindowTile({ title, totals, lastUsed, emphasised }: WindowTileData & { emphasised?: boolean }) {
  return (
    <div
      className={cn(
        "min-w-[11rem] flex-1 rounded-lg border px-3 py-2",
        emphasised ? "border-chart-1/40 bg-chart-1/[0.06]" : "border-border bg-muted/30",
      )}
    >
      <div className={cn("text-[11px] font-semibold", emphasised ? "text-chart-1" : "text-muted-foreground")}>{title}</div>
      <div className="mt-0.5 text-sm font-semibold text-foreground tabular-nums">
        {totals.quantity > 0 ? `${formatQuantity(totals.quantity)} ${unitsLabel(totals.quantity)}` : "No usage"}
        {totals.issues !== null && (
          <span className="font-normal text-muted-foreground"> · {plural(totals.issues, "issue")}</span>
        )}
      </div>
      <div className="text-[11px] text-muted-foreground">
        Used in {totals.monthsWithUse} of {totals.months} months
        {lastUsed && totals.quantity > 0 ? ` · last used ${lastUsed}` : ""}
      </div>
    </div>
  )
}

/** The summary above a consumption chart, the same in every panel: the months before (when the chart shows them) beside
 * the latest window, which is the one the rule counts and is drawn emphasised. */
export function ConsumptionWindowTiles({ before, latest }: { before?: WindowTileData | null; latest: WindowTileData }) {
  return (
    <div className="flex flex-wrap gap-2">
      {before && <WindowTile {...before} />}
      <WindowTile {...latest} emphasised />
    </div>
  )
}
