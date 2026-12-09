import { unitFor } from "@/features/initiative-13/utils/quantity-unit"
import { cn, formatQuantity } from "@/lib/utils"

/**
 * A quantity with its base unit (MARA-MEINS) in small grey type beside it --
 * "4 EA" -- and a bare "0" for zero (user, 9 Dec 2026). The number keeps the
 * caller's weight and colour; the unit never competes with it.
 */
export function Qty({
  value,
  unit,
  className,
}: {
  value: number | string | null | undefined
  unit?: string | null
  className?: string
}) {
  const shown = unitFor(value, unit)
  return (
    <span className={cn("whitespace-nowrap tabular-nums", className)}>
      {formatQuantity(value)}
      {shown && <span className="ml-1 text-[11px] font-normal text-muted-foreground">{shown}</span>}
    </span>
  )
}
