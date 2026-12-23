"use client"

import { useEffect, useMemo, useState } from "react"

import { fetchForecastHistory, type ForecastHistory } from "@/features/initiative-7/services/i7-api"
import type { ConsumptionPoint, Recommendation, SizingInfo } from "@/features/initiative-7/types/inventory"
import { sizingMethodLabel } from "@/features/initiative-7/utils/sizing-info"
import { aggregateConsumption } from "@/features/initiative-7/utils/inventory-calc"
import {
  MonthlyConsumptionBars,
  MonthlyConsumptionLegend,
  type MonthBar,
} from "@/features/initiative-7/components/monthly-consumption-bars"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { ConsumptionWindowTiles, type WindowTotals } from "@/features/initiative-7/components/consumption-window-tiles"
import { monthYearLabel } from "@/features/initiative-7/utils/consumption-window"

// Both charts have a "Show" filter. A Stock item chart offers the last 3, 6 or 12 months and opens on 12. An OAR to Stock
// item chart offers 6, 12 or 24 and opens on 24: the latest 12 months (the ones the rule counts) beside the 12 before
// them, the same view as the Stock item to OAR chart.
const STOCK_ITEM_WINDOWS = [
  { value: "3", label: "Last 3 Months" },
  { value: "6", label: "Last 6 Months" },
  { value: "12", label: "Last 12 Months" },
] as const
const OAR_WINDOWS = [
  { value: "6", label: "Last 6 Months" },
  { value: "12", label: "Last 12 Months" },
  { value: "24", label: "Last 24 Months" },
] as const
type WindowValue = "3" | "6" | "12" | "24"
/** Months the rule (and the Annual consumption figure) count; earlier months in view are shaded as context. */
const RULE_MONTHS = 12

/** An OAR material has no forecast. Drawing a "Forecast" line at
 * zero for it would say the model predicts no demand, which it never did -- so the chart hides
 * the line instead. Only decided for a single material; several in view keep the flat line. */
export function hasNoForecast(recommendations: Recommendation[]): boolean {
  if (recommendations.length !== 1) return false
  const [only] = recommendations
  return only.oarColdStart != null || only.demandPattern === "Unclassified"
}

/** The subtitle of the chart for an OAR material with no forecast line. It says where the reorder point came from, by method:
 * similar materials only when the method WAS similarity (a row with no sizing block was made that way). No safety stock: none is
 * recommended for an OAR row. */
export function noForecastSubtitle(sizing: SizingInfo | undefined): string {
  if (!sizing || sizing.methodUsed === "similarity") {
    return "Actual monthly usage. There is no forecast for this material: its reorder point and max stock are estimated from similar materials, not from its own usage."
  }
  return `Actual monthly usage. There is no forecast line: its reorder point and max stock are worked out from its own usage (${sizingMethodLabel(sizing.methodUsed)}), not from similar materials.`
}

/** The hint under "No usage history to show" for one material: it says materials without history are sized from similar materials
 * only when that method is the one in use. */
export function noHistoryHint(sizing: SizingInfo | undefined): string {
  const base = "No usage has been recorded for this material at this plant, so there is nothing to chart."
  return !sizing || sizing.methodUsed === "similarity" ? `${base} Materials without history are sized from similar materials instead.` : base
}

export interface ChartPoint {
  period: string
  actual: number | null
  forecast: number | null
  /** The calendar month (YYYY-MM) and the month's issue transactions, when the source carries them. */
  month?: string
  issues?: number
}

/** Every month of real consumption, with the champion model's own prediction on the months it was
 * backtested.
 *
 * The backtest only starts once the model has enough history to be tested, so it covers fewer months
 * than the 12-month history -- plotting the backtest alone dropped the earlier months (and their
 * consumption) from the chart, so the lines no longer added up to the "annual consumption" figure.
 * The actual line is therefore always the full history; the forecast is a value only where a backtest
 * month matches the calendar month, and missing -- never filled in or carried back -- everywhere else.
 *
 * `null` when a history point carries no calendar month, so it cannot be matched safely: the caller
 * then keeps plotting the backtest on its own. */
export function actualWithBacktest(
  actuals: ConsumptionPoint[],
  backtest: { period: string; predicted: number | null }[],
  noForecast: boolean,
): ChartPoint[] | null {
  if (actuals.length === 0 || actuals.some((point) => !point.month)) return null
  const predictedByMonth = new Map<string, number>()
  for (const point of backtest) {
    if (point.predicted != null) predictedByMonth.set(point.period.slice(0, 7), point.predicted)
  }
  return actuals.map((point) => ({
    period: point.period,
    actual: point.qty,
    forecast: noForecast ? null : (predictedByMonth.get(point.month as string) ?? null),
    month: point.month as string,
    ...(point.issues !== undefined ? { issues: point.issues } : {}),
  }))
}

/** The flat-line fallback series: the actual monthly usage, with the backend's single forecast
 * rate drawn flat across it -- or no forecast value at all when `noForecast`, so the point is
 * missing rather than zero. */
export function flatSeries(
  actuals: { period: string; qty: number; month?: string; issues?: number }[],
  forecastRate: number,
  noForecast: boolean,
): ChartPoint[] {
  return actuals.map((p) => ({
    period: p.period,
    actual: p.qty,
    forecast: noForecast ? null : Math.round(forecastRate * 10) / 10,
    ...(p.month ? { month: p.month } : {}),
    ...(p.issues !== undefined ? { issues: p.issues } : {}),
  }))
}

/** The bars of the chart. The latest {@link RULE_MONTHS} months are the ones the rule and the Annual consumption figure
 * count (blue); any earlier month in view is context (grey). A month's prediction is a tick on its bar, never a line. */
export function chartBars(data: ChartPoint[]): MonthBar[] {
  const firstLatest = Math.max(data.length - RULE_MONTHS, 0)
  const range = (from: number, to: number) => {
    const months = data.slice(from, to).map((p) => p.month)
    return months.length > 0 && months.every(Boolean)
      ? ` · ${monthYearLabel(months[0] as string)} – ${monthYearLabel(months[months.length - 1] as string)}`
      : ""
  }
  const latestName = `Latest ${data.length - firstLatest}M${range(firstLatest, data.length)} · counted by the rule`
  const earlierName = `Before${range(0, firstLatest)}`
  return data.map((p, i) => ({
    month: p.month,
    label: p.period,
    quantity: p.actual ?? 0,
    issues: p.issues ?? null,
    band: i >= firstLatest ? latestName : earlierName,
    tone: i >= firstLatest ? ("latest" as const) : ("prior" as const),
    forecast: p.forecast,
  }))
}

/** What a stretch of the series adds up to: units, issue transactions (null when the data carries none, never a made-up
 * zero) and the months with usage. Pure, so it is tested. */
export function windowTotalsOf(points: ChartPoint[]): WindowTotals {
  return {
    quantity: points.reduce((sum, p) => sum + (p.actual ?? 0), 0),
    issues: points.length > 0 && points.every((p) => p.issues !== undefined) ? points.reduce((sum, p) => sum + (p.issues ?? 0), 0) : null,
    monthsWithUse: points.filter((p) => (p.actual ?? 0) > 0).length,
    months: points.length,
  }
}

/** "Mar 2025": the latest month of the points with usage; null when none, or when the points carry no calendar month. */
export function lastUsedOf(points: ChartPoint[]): string | null {
  const used = points.filter((p) => (p.actual ?? 0) > 0 && p.month)
  return used.length ? monthYearLabel(used[used.length - 1].month as string) : null
}

/** The two windows of the series, the same split the bars use: the latest {@link RULE_MONTHS} months and any before. */
export function splitWindows(data: ChartPoint[]): { before: ChartPoint[]; latest: ChartPoint[] } {
  const firstLatest = Math.max(data.length - RULE_MONTHS, 0)
  return { before: data.slice(0, firstLatest), latest: data.slice(firstLatest) }
}

/** Aggregate consumption for whichever recommendations are in view.
 *
 * This must NOT recompute a forecast client-side: the backend's real model
 * (SBA/Croston, see app/initiatives/i7/forecasting/service.py) already
 * produced the real number, persisted as a single scalar `forecast_rate`
 * (one monthly demand-rate figure, not a per-period series -- confirmed
 * against the schema/DB). A client-side smoothing recompute here would
 * silently diverge from the number that actually drove the recommendation's
 * ROP/Safety Stock. So this plots the real `avgDailyConsumption` (which
 * carries the backend's forecast_rate -- see mapDetailToRecommendation) as a
 * flat reference line instead: the true value, honestly shown as flat
 * because that is genuinely what the backend computed, not a fabricated
 * month-by-month curve. */
export function ForecastVsActualChart({
  recommendations,
}: {
  recommendations: Recommendation[]
}) {
  // One OAR material gets the 6 / 12 / 24 month filter; a stock item (or several materials) gets 3 / 6 / 12.
  const oarView = recommendations.length === 1 && recommendations[0].isOar === true
  const windowOptions = oarView ? OAR_WINDOWS : STOCK_ITEM_WINDOWS
  const defaultWindow: WindowValue = oarView ? "24" : "12"
  const [windowSize, setWindowSize] = useState<WindowValue>(defaultWindow)
  const shownMonths = Number(windowSize)

  // Real per-period champion-model history only exists per material-plant
  // (GET .../forecast-history), not portfolio-wide -- so it's only fetched
  // (and only replaces the flat-line fallback below) when exactly one
  // recommendation is in view. Multiple materials in view keep the existing
  // flat-line-of-forecast_rate behaviour unchanged.
  const soleRecommendationId = recommendations.length === 1 ? recommendations[0].id : null
  const [liveHistory, setLiveHistory] = useState<ForecastHistory | null>(null)

  useEffect(() => {
    if (!soleRecommendationId) {
      setLiveHistory(null)
      return
    }
    let cancelled = false
    fetchForecastHistory(soleRecommendationId)
      .then((history) => {
        if (!cancelled) setLiveHistory(history)
      })
      .catch(() => {
        if (!cancelled) setLiveHistory(null)
      })
    return () => {
      cancelled = true
    }
  }, [soleRecommendationId])

  const usingRealHistory = Boolean(soleRecommendationId && liveHistory && liveHistory.points.length > 0)

  const noForecast = hasNoForecast(recommendations)

  const data = useMemo(() => {
    const series = aggregateConsumption(recommendations).slice(-shownMonths)

    if (soleRecommendationId && liveHistory && liveHistory.points.length > 0) {
      // Every month of real consumption for the window, with the model's own backtest prediction on the
      // months it covers (i7_forecast_backtest_path, never recomputed). The backtest alone starts later
      // than the history does, so plotting only it left earlier months off the chart.
      const merged = actualWithBacktest(series, liveHistory.points, noForecast)
      if (merged) return merged
      // A history without calendar months cannot be matched to the backtest: plot the backtest as it is.
      return liveHistory.points.slice(-shownMonths).map((p) => ({
        period: p.period,
        actual: p.actual,
        forecast: noForecast ? null : p.predicted,
      }))
    }

    // No persisted backtest history yet for this view (multi-material, or a
    // material-plant with no forecast run since the table shipped) -- fall
    // back to the honest flat reference line: the real forecast_rate that
    // drove the recommendation, never a fabricated month-by-month curve.
    const forecastRate = recommendations.reduce((sum, r) => sum + r.avgDailyConsumption, 0)
    return flatSeries(series, forecastRate, noForecast)
  }, [recommendations, shownMonths, soleRecommendationId, liveHistory, noForecast])

  const bars = useMemo(() => chartBars(data), [data])
  const windows = useMemo(() => splitWindows(data), [data])

  if (data.length === 0) {
    return (
      <div className="flex h-[220px] w-full flex-col items-center justify-center gap-1 text-center text-xs text-muted-foreground">
        <p>No usage history to show.</p>
        <p className="max-w-xs">
          {recommendations.length === 1
            ? noHistoryHint(recommendations[0].sizing)
            : "These materials carry no monthly history in this view. Use the portfolio Forecast vs Actual chart for the whole portfolio."}
        </p>
      </div>
    )
  }

  const latestCount = windows.latest.length
  const beforeCount = windows.before.length

  return (
    <div className="flex flex-col gap-3">
      <p className="text-[11px] text-muted-foreground">
        {beforeCount > 0 && `The rule counts the latest ${latestCount} months (blue); the ${beforeCount} months before (grey) are for comparison. `}
        {noForecast
          ? noForecastSubtitle(recommendations.length === 1 ? recommendations[0].sizing : undefined)
          : usingRealHistory
          ? `Orange: the model's prediction (${liveHistory?.modelName ?? "champion model"}), shown only for the months it was tested.`
          : "Orange: the model's average monthly forecast."}
      </p>

      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span>Show:</span>
        <Select value={windowSize} onValueChange={(v) => setWindowSize((v ?? defaultWindow) as WindowValue)}>
          <SelectTrigger className="h-7 w-36 text-xs">
            <SelectValue placeholder="Last 12 Months">
              {(v: string) => windowOptions.find((o) => o.value === v)?.label ?? v}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {windowOptions.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <ConsumptionWindowTiles
        before={
          beforeCount > 0
            ? { title: `${beforeCount} months before`, totals: windowTotalsOf(windows.before), lastUsed: lastUsedOf(windows.before) }
            : null
        }
        latest={{
          title: `Latest ${latestCount} months (counted by the rule)`,
          totals: windowTotalsOf(windows.latest),
          lastUsed: lastUsedOf(data),
        }}
      />

      <MonthlyConsumptionBars bars={bars} ariaLabel={`Monthly consumption for the last ${data.length} months`} />

      <MonthlyConsumptionLegend
        items={[
          { label: `Latest ${latestCount} months (what the rule counts)`, tone: "latest" },
          ...(beforeCount > 0 ? [{ label: `The ${beforeCount} months before`, tone: "prior" as const }] : []),
        ]}
        forecast={!noForecast}
      />
    </div>
  )
}
