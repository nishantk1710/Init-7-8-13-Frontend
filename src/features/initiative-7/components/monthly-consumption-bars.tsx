"use client"

import { useEffect, useMemo, useRef, useState } from "react"

import { cn } from "@/lib/utils"
import {
  formatCompact,
  describeUse,
  formatQuantity,
  monthShortLabel,
  monthYearLabel,
  niceScale,
} from "@/features/initiative-7/utils/consumption-window"

/** The narrowest one month may be drawn. Below `months x this` the chart scrolls sideways instead of squeezing labels. */
export const MIN_MONTH_WIDTH_PX = 44
const PLOT_HEIGHT_PX = 168
const MAX_BAR_WIDTH_PX = 28

export interface MonthBar {
  /** YYYY-MM when known. Without it the bar is labelled with `label` and there is no year row. */
  month?: string
  label: string
  quantity: number
  /** Issue transactions that month; null/undefined when the source does not carry them (the Issues row is then hidden). */
  issues?: number | null
  /** Which shaded window the month is in. Consecutive bars with the same `band` share one labelled background. */
  band: string
  tone: "latest" | "prior"
  /** The model's prediction for the month, drawn as a second (orange) bar beside the month's own. */
  forecast?: number | null
}

/** Consecutive bars of one band, for the labelled strip above the plot. Pure, so it is tested. */
export function groupBands(bars: MonthBar[]): { band: string; tone: MonthBar["tone"]; count: number }[] {
  const groups: { band: string; tone: MonthBar["tone"]; count: number }[] = []
  for (const bar of bars) {
    const last = groups[groups.length - 1]
    if (last && last.band === bar.band) last.count += 1
    else groups.push({ band: bar.band, tone: bar.tone, count: 1 })
  }
  return groups
}

/** Consecutive months of one year, for the year row under the month labels. Bars with no month give no groups. */
export function groupYears(bars: MonthBar[]): { year: string; count: number }[] {
  if (bars.some((bar) => !bar.month)) return []
  const groups: { year: string; count: number }[] = []
  for (const bar of bars) {
    const year = (bar.month as string).slice(0, 4)
    const last = groups[groups.length - 1]
    if (last && last.year === year) last.count += 1
    else groups.push({ year, count: 1 })
  }
  return groups
}

/** One bar with its value printed above it. A zero is a faint "0": no usage that month, not a missing bar. */
function BarColumn({
  value,
  height,
  colour,
  narrow,
  strong = false,
}: {
  value: number
  height: number
  colour: string
  narrow: boolean
  strong?: boolean
}) {
  const used = value > 0
  return (
    // The slot (and so the figure above the bar) takes an equal share of the month; only the bar itself is narrow. The
    // month is sized to its longest figure, so two figures side by side can never run into each other.
    <div className="flex h-full min-w-0 flex-1 flex-col items-center justify-end">
      <span
        className={cn("mb-1 text-[11px] leading-none whitespace-nowrap tabular-nums", used ? (strong ? "font-semibold text-foreground" : "text-foreground") : "text-muted-foreground/50")}
      >
        {used ? formatQuantity(value) : "0"}
      </span>
      <div className={cn("w-3/5 rounded-t-[3px]", colour)} style={{ height, maxWidth: narrow ? 22 : MAX_BAR_WIDTH_PX }} />
    </div>
  )
}

/** The sideways scrollbar, drawn by the page so it stays on screen. Left to the system, macOS and touch screens hide it
 * until the chart is scrolled, and nobody can tell there is more to the left. (Styling the webkit scrollbar makes the
 * browser draw it all the time; Firefox gets a thin one that is likewise always shown.) It is `overflow-x-scroll`, not
 * `auto`, so every chart carries the bar -- an empty track when the months fit -- and the Stock item, OAR to Stock item and
 * Stock item to OAR charts look and behave alike. */
const SCROLLBAR_ALWAYS_VISIBLE = cn(
  "min-w-0 flex-1 overflow-x-scroll pb-2",
  "[&::-webkit-scrollbar]:h-2.5 [&::-webkit-scrollbar-track]:rounded-full [&::-webkit-scrollbar-track]:bg-muted",
  "[&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-muted-foreground/50 hover:[&::-webkit-scrollbar-thumb]:bg-muted-foreground/70",
  "[@supports(-moz-appearance:none)]:[scrollbar-width:thin] [@supports(-moz-appearance:none)]:[scrollbar-color:var(--muted-foreground)_var(--muted)]",
)

const TONE_BAR: Record<MonthBar["tone"], string> = {
  latest: "bg-chart-1",
  prior: "bg-muted-foreground/45",
}
const TONE_SHADE: Record<MonthBar["tone"], string> = {
  latest: "bg-chart-1/[0.06]",
  prior: "bg-muted/50",
}
const TONE_BAND_LABEL: Record<MonthBar["tone"], string> = {
  latest: "text-chart-1",
  prior: "text-muted-foreground",
}

/**
 * Units issued per month as bars, one labelled column for every month -- the chart the Stock item to OAR and the OAR to
 * Stock item panels share. Built to stay readable at any panel width:
 *
 * - every month has its own column, at least {@link MIN_MONTH_WIDTH_PX} wide, with its own label, so labels never run
 *   together; when the panel is narrower than the months need, the chart scrolls sideways;
 * - the axis (and the names of the rows) stay put on the left while the months scroll, and the view starts at the most
 *   recent months;
 * - the windows the rule compares are shaded and named, each bar prints its value, and an Issues row under the
 *   months shows the transaction count the rule reads.
 *
 * A model prediction, where there is one, is an orange bar beside its month's own -- never a line drawn through months with no
 * prediction or no usage.
 */
export function MonthlyConsumptionBars({
  bars,
  unit,
  ariaLabel,
  showIssues,
}: {
  bars: MonthBar[]
  unit?: string | null
  ariaLabel: string
  /** Force the Issues row on or off; by default it shows when every month carries a count. */
  showIssues?: boolean
}) {
  const scroller = useRef<HTMLDivElement>(null)
  // The month being pointed at, and where its detail goes. The detail is `position: fixed`, outside the scrolling
  // chart, so the chart's own overflow can never clip it (a tall bar used to push it past the top edge).
  const [tip, setTip] = useState<{ index: number; x: number; y: number; below: boolean } | null>(null)
  const scale = useMemo(
    () => niceScale(Math.max(0, ...bars.map((bar) => Math.max(bar.quantity, bar.forecast ?? 0)))),
    [bars],
  )
  const bands = useMemo(() => groupBands(bars), [bars])
  const years = useMemo(() => groupYears(bars), [bars])
  const issuesShown = showIssues ?? bars.every((bar) => bar.issues !== undefined && bar.issues !== null)
  const hasForecast = bars.some((bar) => bar.forecast != null)
  // The window names matter only when two windows are compared; one window is already named by the tiles above.
  const showBands = bands.length > 1
  const n = bars.length
  // The figures on the bars are the exact ones (134.782, not 135), so a month is as wide as its longest figure needs: at
  // least MIN_MONTH_WIDTH_PX, wider for long numbers, and twice the room where a forecast bar stands beside the actual.
  const longestFigure = Math.max(
    1,
    ...bars.flatMap((bar) => [bar.quantity, bar.forecast ?? 0].map((value) => formatQuantity(value).length)),
  )
  const monthWidth = Math.max(MIN_MONTH_WIDTH_PX, (hasForecast ? 2 : 1) * (longestFigure * 6.8 + 6) + 8)
  const minWidth = Math.ceil(n * monthWidth)

  // Open on the latest months: the part of the history the rule counts is at the right-hand end.
  useEffect(() => {
    const el = scroller.current
    if (el) el.scrollLeft = el.scrollWidth
  }, [n])

  const showTip = (index: number, el: HTMLElement) => {
    const rect = el.getBoundingClientRect()
    const bar = bars[index]
    const top = rect.top + PLOT_HEIGHT_PX - heightOf(Math.max(bar.quantity, bar.forecast ?? 0)) - 22
    // Above the bar when there is room for the box (about 130px), otherwise below the plot.
    const below = top < 140
    setTip({
      index,
      x: Math.min(Math.max(rect.left + rect.width / 2, 100), window.innerWidth - 100),
      y: below ? rect.top + PLOT_HEIGHT_PX + 6 : top,
      below,
    })
  }

  const heightOf = (value: number) => (scale.top > 0 ? Math.max((value / scale.top) * PLOT_HEIGHT_PX, value > 0 ? 3 : 0) : 0)

  return (
    <div role="group" aria-label={ariaLabel} className="flex">
      {/* Fixed axis: stays in view while the months scroll. */}
      <div className="flex w-11 shrink-0 flex-col text-right text-[11px] text-muted-foreground tabular-nums" aria-hidden="true">
        {showBands && <div className="h-7" />}
        <div className="relative" style={{ height: PLOT_HEIGHT_PX }}>
          {scale.ticks.map((tick) => (
            <span
              key={tick}
              className="absolute right-1.5 translate-y-1/2 leading-none"
              style={{ bottom: (tick / scale.top) * PLOT_HEIGHT_PX }}
            >
              {formatCompact(tick)}
            </span>
          ))}
        </div>
        <div className="flex h-7 items-center justify-end pr-1.5">Month</div>
        {issuesShown && <div className="flex h-6 items-center justify-end pr-1.5">Issues</div>}
        {years.length > 0 && <div className="h-[22px]" />}
      </div>

      <div ref={scroller} onScroll={() => setTip(null)} className={SCROLLBAR_ALWAYS_VISIBLE} tabIndex={0} aria-label={`${ariaLabel}, scrolls sideways`}>
        <div style={{ minWidth }}>
          {/* Window names. */}
          {showBands && (
          <div className="flex h-7">
            {bands.map((band, index) => (
              <div
                key={`${band.band}-${index}`}
                className={cn("min-w-0 truncate px-2 text-[11px] leading-7 font-semibold", TONE_BAND_LABEL[band.tone])}
                style={{ flex: `${band.count} 0 0` }}
                title={band.band}
              >
                {band.band}
              </div>
            ))}
          </div>
          )}

          <div className="relative flex">
            {/* Gridlines behind the columns. */}
            <div className="pointer-events-none absolute inset-x-0 top-0" style={{ height: PLOT_HEIGHT_PX }} aria-hidden="true">
              {scale.ticks.map((tick) => (
                <div
                  key={tick}
                  className="absolute inset-x-0 border-t border-border"
                  style={{ bottom: (tick / scale.top) * PLOT_HEIGHT_PX }}
                />
              ))}
            </div>

            {bars.map((bar, index) => {
              const startsBand = index > 0 && bars[index - 1].band !== bar.band
              return (
                <div
                  key={`${bar.month ?? bar.label}-${index}`}
                  className={cn("relative flex min-w-0 flex-col outline-none", TONE_SHADE[bar.tone], startsBand && "border-l-2 border-chart-1/30")}
                  style={{ flex: "1 1 0" }}
                  tabIndex={0}
                  onMouseEnter={(event) => showTip(index, event.currentTarget)}
                  onMouseLeave={() => setTip(null)}
                  onFocus={(event) => showTip(index, event.currentTarget)}
                  onBlur={() => setTip(null)}
                  aria-label={`${bar.month ? monthYearLabel(bar.month) : bar.label}: ${describeUse(bar.quantity, bar.issues, unit)}`}
                >
                  <div className="flex items-end justify-center" style={{ height: PLOT_HEIGHT_PX }}>
                    <BarColumn value={bar.quantity} height={heightOf(bar.quantity)} colour={TONE_BAR[bar.tone]} narrow={hasForecast} strong />
                    {hasForecast && (
                      <BarColumn
                        value={bar.forecast ?? 0}
                        height={heightOf(bar.forecast ?? 0)}
                        colour="bg-chart-2"
                        narrow
                      />
                    )}
                  </div>
                  <div className="border-t border-muted-foreground/40 py-1.5 text-center text-xs text-foreground">
                    {bar.month ? monthShortLabel(bar.month) : bar.label}
                  </div>
                  {issuesShown && (
                    <div
                      className={cn("h-6 text-center text-xs leading-6 tabular-nums", bar.issues ? "font-semibold text-foreground" : "text-muted-foreground/50")}
                    >
                      {bar.issues ? bar.issues : "–"}
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          {years.length > 0 && (
            <div className="flex h-[22px]">
              {years.map((year) => (
                <div
                  key={year.year}
                  className="border-l border-border pl-1.5 text-[11px] leading-[22px] font-semibold text-muted-foreground first:border-l-0"
                  style={{ flex: `${year.count} 0 0` }}
                >
                  {year.year}
                </div>
              ))}
            </div>
          )}
        </div>
        {hasForecast && <span className="sr-only">The orange bar beside a month is the model&apos;s prediction for it.</span>}
      </div>

      {tip && bars[tip.index] && (
        <div
          role="tooltip"
          className="pointer-events-none fixed z-50 w-48 rounded-lg border border-border bg-popover px-3 py-2 text-left text-xs shadow-lg"
          style={{ left: tip.x, top: tip.y, transform: tip.below ? "translateX(-50%)" : "translate(-50%, -100%)" }}
        >
          <div className="font-medium text-foreground">
            {bars[tip.index].month ? monthYearLabel(bars[tip.index].month as string) : bars[tip.index].label}
          </div>
          <div className="mt-0.5 text-muted-foreground">
            {describeUse(bars[tip.index].quantity, bars[tip.index].issues, unit)}
          </div>
          {bars[tip.index].forecast != null && (
            <div className="text-muted-foreground">Model predicted {formatQuantity(bars[tip.index].forecast as number)}</div>
          )}
          <div className="mt-0.5 text-[11px] text-muted-foreground">{bars[tip.index].band}</div>
        </div>
      )}
    </div>
  )
}

/** The legend under the chart: one swatch per window, the forecast bar when drawn, and what the bars measure. */
export function MonthlyConsumptionLegend({
  items,
  forecast = false,
}: {
  items: { label: string; tone: MonthBar["tone"] }[]
  forecast?: boolean
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
      {items.map((item) => (
        <span key={item.label} className="flex items-center gap-1.5">
          <span className={cn("size-2.5 rounded-sm", TONE_BAR[item.tone])} aria-hidden="true" />
          <span>{item.label}</span>
        </span>
      ))}
      {forecast && (
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-chart-2" aria-hidden="true" />
          <span>Forecast</span>
        </span>
      )}
      <span>Point at a month for details.</span>
    </div>
  )
}
