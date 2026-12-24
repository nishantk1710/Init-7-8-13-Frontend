"use client"

import { Fragment, useCallback, useEffect, useMemo, useState } from "react"
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Minus, TriangleAlert } from "lucide-react"

import { ConsumptionCell } from "@/features/initiative-7/components/consumption-cell"
import { RiskBadge } from "@/components/shared/risk-badge"
import { StatusBadge } from "@/components/shared/status-badge"
import { StickyScrollTable } from "@/components/shared/sticky-scroll-table"
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { sapPlantName } from "@/lib/shared-data/sap-plants"
import { cn, formatCount, formatMoney } from "@/lib/utils"
import {
  OarConversionLabel,
  RecommendationReviewPanel,
} from "@/features/initiative-7/components/recommendation-review-panel"
import { LiveDecisionActions } from "@/features/initiative-7/components/live-decision-panel"
import { useLiveRecommendation } from "@/features/initiative-7/hooks/use-live-recommendations"
import type { Recommendation } from "@/features/initiative-7/types/inventory"
import { hasRealCircuit } from "@/features/initiative-7/utils/circuit"
import { recommendedForDisplay } from "@/features/initiative-7/utils/safety-stock-display"
import { sortByValueChangeDirection, valueChangeView, type ValueChangeSort } from "@/features/initiative-7/utils/value-change"

const COLUMN_COUNT = 13 // every column, with the optional Circuit, Confidence and Min-Max conversion ones counted

const CONFIDENCE_TONE = {
  Low: "warning",
  Medium: "default",
  High: "success",
} as const

const STATUS_TONE: Record<Recommendation["status"], "default" | "success" | "warning" | "danger"> = {
  "Pending Review": "warning",
  "In Approval": "warning",
  Approved: "success",
  Rejected: "danger",
  Returned: "warning",
  Implemented: "success",
}

const STATUS_LABEL: Partial<Record<Recommendation["status"], string>> = {
  "Pending Review": "Needs review",
}

/** The material's criticality tier and demand pattern, in plain words -- not
 * the ABC-XYZ shorthand this used to show. For live rows the tier is the
 * material's own (NORMAL / INSURANCE / IMPACT / CRITICAL / OBSOLETE), the same
 * words the Criticality filter offers; `rec.criticality` is only a derived
 * Low-to-Critical display scale and reads like a risk grade, which this column
 * is not. Scenario rows have no tier, so they keep the ordinal. */
function segmentLabel(rec: Recommendation): string {
  const criticality =
    rec.criticalityTier === undefined ? rec.criticality : (rec.criticalityTier ?? "Not recorded")
  return `${criticality} - ${rec.demandPattern}`
}

/** True only for a live-backend recommendation the backend has not actually
 * computed yet (see rationale.ts's "nothing computed" short-circuit on the
 * backend) -- surfaced here as the one `factors` entry mapDetailToRecommendation
 * adds for that case. Scenario/generated recommendations never carry this
 * label, so this only changes behaviour for live-mode rows. Without this
 * check, a 0/0 delta from two un-computed stock parameters reads as "no
 * change" -- which claims equality between two numbers that were never
 * calculated at all. */
function isNotYetComputed(rec: Recommendation): boolean {
  return rec.factors.some((factor) => factor.label === "Blocked")
}

/** `rec` is the row's own object. In live mode this is the list/summary
 * mapping (mapSummaryToRecommendation) -- its current/recommended stock
 * params AND unit_price/workingCapitalImpact are real values straight from
 * the list endpoint (Part 29/34), so no detail fetch is needed just to show
 * this cell. `liveDetail`, when present (row has been expanded), is used
 * instead since it is the more complete record, but both now carry a real
 * monetary delta. */
function ValueChangeCell({ rec, liveDetail }: { rec: Recommendation; liveDetail?: Recommendation }) {
  const source = liveDetail ?? rec
  const view = valueChangeView(source)
  if (view.kind === "not-computed") {
    return <span className="text-muted-foreground">not yet computed</span>
  }
  if (view.kind === "not-available") {
    return <span className="text-muted-foreground">not available</span>
  }

  // Released: reorder point down, green down arrow. Tied up: reorder point up, amber up arrow.
  // Unchanged: a real 0, neutral. The arrow carries the direction, so the amount has no sign.
  const DeltaIcon = view.kind === "released" ? ArrowDown : view.kind === "tied-up" ? ArrowUp : Minus
  const tone =
    view.kind === "released" ? "text-success" : view.kind === "tied-up" ? "text-warning" : "text-muted-foreground"

  return (
    <div className={cn("flex items-center justify-end gap-1 font-medium whitespace-nowrap tabular-nums", tone)}>
      <DeltaIcon className="size-3 shrink-0" />
      {formatMoney(view.amount, source.workingCapitalCurrency ?? source.currency)}
      {view.ropPercent !== null && (
        <span className="font-normal text-muted-foreground">
          ({view.ropPercent > 0 ? "+" : ""}
          {view.ropPercent}%)
        </span>
      )}
    </div>
  )
}

function RopChangeCell({ rec, liveDetail }: { rec: Recommendation; liveDetail?: Recommendation }) {
  const source = liveDetail ?? rec
  if (isNotYetComputed(source)) {
    return <span className="text-muted-foreground">not yet computed</span>
  }

  const delta = source.recommended.rop - source.current.rop
  if (delta === 0) return <span className="text-muted-foreground">no change</span>

  const DeltaIcon = delta < 0 ? ArrowDown : ArrowUp
  const tone = delta < 0 ? "text-success" : "text-warning"

  return (
    <div className={cn("flex items-center justify-end gap-1 font-medium whitespace-nowrap tabular-nums", tone)}>
      <DeltaIcon className="size-3 shrink-0" />
      {formatCount(Math.abs(delta))} {Math.abs(delta) === 1 ? "unit" : "units"}
    </div>
  )
}


/** In live mode, the row's own `rec` comes from the list/summary endpoint,
 * which carries no stock parameters/lead time/service level (see
 * mapSummaryToRecommendation's zeroed fields) -- only the detail endpoint
 * has them. Fetches that detail via the existing useLiveRecommendation(id)
 * hook and reports it up to the row (via onDetail) so the collapsed row's
 * own Value/ROP change cells can use the same fetch, rather than each
 * re-fetching independently. */
function LiveExpandedRecommendationPanel({
  rec,
  onDetail,
}: {
  rec: Recommendation
  onDetail: (detail: Recommendation) => void
}) {
  const { data: detail, loading, error, refetch } = useLiveRecommendation(rec.id)

  useEffect(() => {
    if (detail) onDetail(detail)
  }, [detail, onDetail])

  if (loading) {
    return <p className="text-sm text-muted-foreground">Loading full recommendation detail…</p>
  }
  if (error || !detail) {
    return (
      <p className="text-sm text-muted-foreground">
        Could not load full detail for this recommendation. Showing summary data only.
      </p>
    )
  }
  return (
    <RecommendationReviewPanel
      rec={detail}
      onSimilarMaterialsChanged={refetch}
      action={
        <LiveDecisionActions
          recommendationId={detail.id}
          onChanged={refetch}
          convertToMinMax={Boolean(detail.oarConversion)}
          canRequestAgain={detail.oarConversion?.conversionEligibility === "NOT_ELIGIBLE"}
          rejectionReason={detail.rejectionReason}
          currentValues={recommendedForDisplay(detail)}
        />
      }
    />
  )
}

/** The row's own `rec` comes from the list/summary endpoint, which carries no
 * stock parameters/lead time/service level (see mapSummaryToRecommendation's
 * zeroed fields) -- only the detail endpoint has them. Expanding a row
 * fetches that detail via useLiveRecommendation(id) and renders it in place
 * of the summary object. */
function ExpandedRecommendationPanel({
  rec,
  onDetail,
}: {
  rec: Recommendation
  onDetail: (detail: Recommendation) => void
}) {
  return <LiveExpandedRecommendationPanel rec={rec} onDetail={onDetail} />
}

/** Recommendation table with an expandable row per material, mirroring the
 * change-review layout: scan the impact in the row, open it for the full
 * rationale and the submit action. */
export function RecommendationReviewTable({
  recommendations,
  valueSort,
  onValueSortChange,
  valueOrderFromBackend = false,
  showMinMaxConversion = false,
  showConfidence = false,
}: {
  recommendations: Recommendation[]
  /** The Value change arrow that is on. The page owns it and sends it to the backend, which filters and orders
   * every page by it -- this table only shows the rows it is given. */
  valueSort: ValueChangeSort
  onValueSortChange: (next: ValueChangeSort) => void
  /** The backend already ordered these rows by Value change (released first), so they are shown as sent. When
   * false, and no arrow is on, the rows of the page are grouped released first in the browser. */
  valueOrderFromBackend?: boolean
  /** Adds the Confidence column. Meant for a list of OAR recommendations: no other recommendation carries one. */
  showConfidence?: boolean
  /** Adds the Min-Max conversion column. Meant for a list of OAR recommendations: no other
   * recommendation has a conversion decision. */
  showMinMaxConversion?: boolean
}) {
  const [expandedId, setExpandedId] = useState<string | null>(null)
  // Populated only for a row that has been expanded at least once (see
  // LiveExpandedRecommendationPanel's onDetail) -- the row's Value/ROP
  // change cells read from here instead of re-fetching independently.
  const [liveDetails, setLiveDetails] = useState<Record<string, Recommendation>>({})
  const recordDetail = useCallback((detail: Recommendation) => {
    setLiveDetails((prev) => (prev[detail.id] === detail ? prev : { ...prev, [detail.id]: detail }))
  }, [])

  // MARC carries no circuit for most of the extract, so every row reads
  // "Unassigned". A column of one repeated word is noise; it comes back by
  // itself the moment any row has a real circuit.
  const showCircuit = hasRealCircuit(recommendations)
  const columnCount = COLUMN_COUNT - (showCircuit ? 0 : 1) - (showConfidence ? 0 : 1) - (showMinMaxConversion ? 0 : 1)

  // The Value change header has two arrows: down shows only released rows, up shows only increased (tied-up)
  // rows, each largest first; neither active shows all. The backend does the filtering and the ordering across every
  // page (the page sends the arrow with the request), so the rows arrive ready. Only a list the backend did not order
  // by Value change still has its page grouped released-first here.
  const rows = useMemo(
    () =>
      valueSort !== null || valueOrderFromBackend ? recommendations : sortByValueChangeDirection(recommendations),
    [recommendations, valueSort, valueOrderFromBackend],
  )
  // Clicking the active arrow again turns the filter off.
  const toggleValueSort = (next: Exclude<ValueChangeSort, null>) => onValueSortChange(valueSort === next ? null : next)

  // With an arrow on and nothing matching, the table stays (with its arrows) so the filter can be turned off.
  if (recommendations.length === 0 && valueSort === null) {
    return (
      <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
        No recommendations match these filters.
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-xl border border-border [--frozen-bg:var(--page)]">
        <StickyScrollTable
          widths={[
            3,
            11,
            17,
            9,
            22,
            15,
            ...(showCircuit ? [7] : []),
            8,
            14,
            10,
            10,
            ...(showConfidence ? [8] : []),
            ...(showMinMaxConversion ? [10] : []),
          ]}
          minWidth={columnCount * 125}
          wrapCells
        >
          <TableHeader>
            <TableRow>
              <TableHead className="w-8" />
              <TableHead data-frozen-column>Material Number</TableHead>
              <TableHead>Material Description</TableHead>
              <TableHead>Plant</TableHead>
              <TableHead>Criticality - Demand pattern</TableHead>
              <TableHead title="Net units issued in the latest 12 months, how many issues that was, and in how many of the 12 months it was used">
                Consumption (12 Month)
              </TableHead>
              {showCircuit && <TableHead>Circuit</TableHead>}
              <TableHead>Stockout risk</TableHead>
              <TableHead
                className="text-right"
                aria-sort={valueSort === "released-first" ? "descending" : valueSort === "tied-up-first" ? "ascending" : "none"}
              >
                <div className="inline-flex items-center justify-end gap-1">
                  Value change
                  <button
                    type="button"
                    onClick={() => toggleValueSort("released-first")}
                    title={
                      valueSort === "released-first"
                        ? "Showing only released value change. Click to show all"
                        : "Show only released value change"
                    }
                    aria-label="Show only released value change"
                    aria-pressed={valueSort === "released-first"}
                    className={cn(
                      "rounded-md p-0.5 hover:bg-muted",
                      valueSort === "released-first" ? "bg-success/15 text-success" : "text-muted-foreground",
                    )}
                  >
                    <ArrowDown className="size-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleValueSort("tied-up-first")}
                    title={
                      valueSort === "tied-up-first"
                        ? "Showing only increased value change. Click to show all"
                        : "Show only increased value change"
                    }
                    aria-label="Show only increased value change"
                    aria-pressed={valueSort === "tied-up-first"}
                    className={cn(
                      "rounded-md p-0.5 hover:bg-muted",
                      valueSort === "tied-up-first" ? "bg-warning/15 text-warning" : "text-muted-foreground",
                    )}
                  >
                    <ArrowUp className="size-3.5" aria-hidden="true" />
                  </button>
                </div>
              </TableHead>
              <TableHead className="text-right">ROP change</TableHead>
              <TableHead>Status</TableHead>
              {showConfidence && <TableHead>Confidence</TableHead>}
              {showMinMaxConversion && <TableHead>Min-Max conversion</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={columnCount} className="py-6 text-center text-muted-foreground">
                  No {valueSort === "released-first" ? "released" : "tied-up"} value change matches these filters.
                </TableCell>
              </TableRow>
            )}
            {rows.map((rec) => {
              const isExpanded = expandedId === rec.id
              const atRisk = rec.risk === "critical" || rec.risk === "high"
              return (
                <Fragment key={rec.id}>
                  <TableRow
                    className="cursor-pointer"
                    onClick={() => setExpandedId(isExpanded ? null : rec.id)}
                    aria-expanded={isExpanded}
                  >
                    <TableCell>
                      {isExpanded ? (
                        <ChevronDown className="size-4 text-muted-foreground" />
                      ) : (
                        <ChevronRight className="size-4 text-muted-foreground" />
                      )}
                    </TableCell>
                    <TableCell data-frozen-column className="font-medium whitespace-nowrap text-foreground">
                      {rec.material.materialCode}
                    </TableCell>
                    <TableCell>
                      {/* The whole description, wrapped onto more lines rather than cut off with "...". The risk flag
                          sits in this cell, ahead of the text, so it never spills over the number beside it. */}
                      <div className="flex items-start gap-1.5">
                        {atRisk && (
                          <TriangleAlert
                            className="mt-0.5 size-3.5 shrink-0 text-warning"
                            aria-label="Flagged for stockout risk"
                          />
                        )}
                        {rec.material.description && rec.material.description !== rec.material.materialCode ? (
                          <span className="min-w-0 break-words whitespace-normal text-foreground">
                            {rec.material.description}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {sapPlantName(rec.plantId)}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-nowrap items-center gap-1">
                        <StatusBadge tone="default" className="whitespace-nowrap">
                          {segmentLabel(rec)}
                        </StatusBadge>
                        {rec.demandType === "Declining" && <StatusBadge tone="warning">Declining</StatusBadge>}
                      </div>
                    </TableCell>
                    <TableCell>
                      <ConsumptionCell window={rec.consumption12m} />
                    </TableCell>
                    {showCircuit && <TableCell className="text-muted-foreground">{rec.circuit}</TableCell>}
                    <TableCell>
                      <RiskBadge level={rec.risk} />
                    </TableCell>
                    <TableCell className="text-right">
                      <ValueChangeCell rec={rec} liveDetail={liveDetails[rec.id]} />
                    </TableCell>
                    <TableCell className="text-right">
                      <RopChangeCell rec={rec} liveDetail={liveDetails[rec.id]} />
                    </TableCell>
                    <TableCell>
                      <StatusBadge tone={STATUS_TONE[rec.status]}>
                        {STATUS_LABEL[rec.status] ?? rec.status}
                      </StatusBadge>
                    </TableCell>
                    {showConfidence && (
                      <TableCell>
                        {rec.confidence ? (
                          <StatusBadge tone={CONFIDENCE_TONE[rec.confidence]}>{rec.confidence}</StatusBadge>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    )}
                    {showMinMaxConversion && (
                      <TableCell>
                        {rec.conversionEligibility ? (
                          <OarConversionLabel eligibility={rec.conversionEligibility} />
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    )}
                  </TableRow>
                  {isExpanded && (
                    <TableRow className="hover:bg-transparent">
                      <TableCell />
                      <TableCell colSpan={columnCount - 1} className="bg-muted/30 py-4 whitespace-normal">
                        {/* The row truncates a long description to fit its column; the open row shows all of it. */}
                        <div className="mb-3 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <span className="text-sm font-medium break-words text-foreground">
                            {rec.material.description}
                          </span>
                          {rec.material.materialCode !== rec.material.description && (
                            <span className="text-xs text-muted-foreground">{rec.material.materialCode}</span>
                          )}
                        </div>
                        <ExpandedRecommendationPanel rec={rec} onDetail={recordDetail} />
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              )
            })}
          </TableBody>
        </StickyScrollTable>
      </div>
      <p className="text-xs text-muted-foreground">
        Showing {rows.length} recommendation{rows.length === 1 ? "" : "s"} · open a row for the
        forecast, rationale and submit action.
        {valueSort !== null &&
          ` Only ${valueSort === "released-first" ? "released" : "tied-up"} value change is shown, across all pages.`}
      </p>
    </div>
  )
}
