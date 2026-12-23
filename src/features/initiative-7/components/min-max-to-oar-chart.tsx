"use client"

import {
  MonthlyConsumptionBars,
  MonthlyConsumptionLegend,
  type MonthBar,
} from "@/features/initiative-7/components/monthly-consumption-bars"
import { parseDecimal } from "@/features/initiative-7/services/reverse-conversion-api"
import type { ApiReverseConsumption } from "@/features/initiative-7/types/reverse-conversion"
import { ConsumptionWindowTiles, type WindowTotals } from "@/features/initiative-7/components/consumption-window-tiles"
import { monthYearLabel } from "@/features/initiative-7/utils/consumption-window"

export interface ChartPoint {
  month: string
  label: string
  quantity: number
  issues: number
  reversals: number
  latest: boolean
}

/** The chart's data: one point per month, with the months of the latest window marked. Pure, so it is tested. */
export function chartPoints(consumption: ApiReverseConsumption): ChartPoint[] {
  return consumption.months.map((m) => ({
    month: m.month,
    label: monthYearLabel(m.month).replace(/ (\d{2})(\d{2})$/, " '$2"),
    quantity: Math.max(parseDecimal(m.net_issued_quantity) ?? 0, 0),
    issues: m.issue_count,
    reversals: m.reversal_count,
    latest: m.month >= consumption.latest_window_start,
  }))
}

/** The totals of one window of the chart, worked out the way the rule counts them (see
 * app/initiatives/i7/reverse_conversion/metrics.py): a month is used only when its net quantity is above zero, and the
 * issues are the window's issue transactions net of its reversals. Pure, so it is tested. */
export function windowTotals(points: ChartPoint[]): WindowTotals {
  return {
    quantity: points.reduce((sum, p) => sum + p.quantity, 0),
    issues: Math.max(points.reduce((sum, p) => sum + p.issues - p.reversals, 0), 0),
    monthsWithUse: points.filter((p) => p.quantity > 0).length,
    months: points.length,
  }
}

function lastUsedLabel(points: ChartPoint[]): string | null {
  const used = points.filter((p) => p.quantity > 0)
  return used.length ? monthYearLabel(used[used.length - 1].month) : null
}

/** Net quantity issued each month for the last 24 months, the 12 months the rule counts shaded and named against the 12
 * before, with each month's issue count underneath. Scrolls sideways when the panel is narrower than the months need. */
export function ConsumptionChart({ consumption }: { consumption: ApiReverseConsumption }) {
  const points = chartPoints(consumption)
  const latest = points.filter((p) => p.latest)
  const prior = points.filter((p) => !p.latest)
  const first = (list: ChartPoint[]) => (list.length ? monthYearLabel(list[0].month) : "")
  const last = (list: ChartPoint[]) => (list.length ? monthYearLabel(list[list.length - 1].month) : "")
  const priorName = prior.length ? `Before · ${first(prior)} – ${last(prior)}` : ""
  const latestName = `Latest ${latest.length}M · ${first(latest)} – ${last(latest)} · counted by the rule`

  const bars: MonthBar[] = points.map((p) => ({
    month: p.month,
    label: p.label,
    quantity: p.quantity,
    issues: Math.max(p.issues - p.reversals, 0),
    band: p.latest ? latestName : priorName,
    tone: p.latest ? "latest" : "prior",
  }))

  return (
    <div className="flex flex-col gap-3">
      <p className="text-[11px] text-muted-foreground">
        The rule compares the latest {latest.length} months (blue) with the {prior.length} months before (grey).
      </p>
      <ConsumptionWindowTiles
        before={
          prior.length > 0
            ? { title: `${prior.length} months before`, totals: windowTotals(prior), lastUsed: lastUsedLabel(prior) }
            : null
        }
        latest={{
          title: `Latest ${latest.length} months (counted by the rule)`,
          totals: windowTotals(latest),
          lastUsed: lastUsedLabel(points),
        }}
      />
      <MonthlyConsumptionBars bars={bars} ariaLabel={`Monthly consumption for the last ${points.length} months`} />
      <MonthlyConsumptionLegend
        items={[
          { label: `Latest ${latest.length} months (what the rule counts)`, tone: "latest" },
          ...(prior.length ? [{ label: `The ${prior.length} months before`, tone: "prior" as const }] : []),
        ]}
      />
    </div>
  )
}
