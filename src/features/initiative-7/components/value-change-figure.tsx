// The Value change figure the report's material tables show, worded and coloured as the Recommendations
// page shows them: a green down arrow releases working capital, an amber up arrow ties more up. The amount carries no sign;
// the arrow is the direction. A figure that cannot be worked out is said in words, never shown as 0.

import { ArrowDown, ArrowUp, Minus } from "lucide-react"

import { cn, formatMoney } from "@/lib/utils"
import type { Recommendation } from "@/features/initiative-7/types/inventory"
import { valueChangeView } from "@/features/initiative-7/utils/value-change"

/** Value change = unit price × (current reorder point − recommended reorder point), from the backend. */
export function ValueChangeFigure({ rec }: { rec: Recommendation }) {
  const view = valueChangeView(rec)
  if (view.kind === "not-computed") return <span className="text-sm text-muted-foreground">not yet computed</span>
  if (view.kind === "not-available") return <span className="text-sm text-muted-foreground">not available</span>
  const Icon = view.kind === "released" ? ArrowDown : view.kind === "tied-up" ? ArrowUp : Minus
  const tone = view.kind === "released" ? "text-success" : view.kind === "tied-up" ? "text-warning" : "text-muted-foreground"
  return (
    <span className={cn("inline-flex items-center justify-end gap-1 font-medium whitespace-nowrap tabular-nums", tone)}>
      <Icon className="size-3.5 shrink-0" aria-hidden />
      {formatMoney(view.amount, rec.workingCapitalCurrency ?? rec.currency)}
    </span>
  )
}
