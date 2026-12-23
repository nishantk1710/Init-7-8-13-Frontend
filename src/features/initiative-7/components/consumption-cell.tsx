"use client"

import type { ConsumptionWindow } from "@/features/initiative-7/types/inventory"
import { consumptionCellView } from "@/features/initiative-7/utils/consumption-window"
import { cn } from "@/lib/utils"

/**
 * The "Consumption (12 Month)" cell, the same in the Stock item, OAR to Stock item and Stock item to OAR tables:
 * how much was used (net of reversals) on the first line, how often on the second.
 *
 *   1,240 EA
 *   18 issues · 9 of 12 months
 *
 * Presentation only: the figures are the backend's. `extra` is a third line for a table that wants one, e.g. the
 * rule's own threshold. The month-by-month detail is in the chart that opens with the row.
 */
export function ConsumptionCell({
  window,
  extra,
  className,
}: {
  /** `null`: the backend had no usable window. `undefined`: an older backend that does not send it. */
  window: ConsumptionWindow | null | undefined
  extra?: React.ReactNode
  className?: string
}) {
  const view = consumptionCellView(window)
  return (
    <div className={cn("flex flex-col gap-0.5 whitespace-normal", className)} title={view.title}>
      <span
        className={cn(
          "tabular-nums",
          view.kind === "used" && "font-semibold text-foreground",
          view.kind === "unused" && "font-medium text-warning",
          (view.kind === "not-available" || view.kind === "not-sent") && "text-muted-foreground",
        )}
      >
        {view.primary}
      </span>
      {view.secondary && <span className="text-[11px] leading-snug text-muted-foreground">{view.secondary}</span>}
      {extra}
    </div>
  )
}
