// Part 22 — I07 complete frontend live data integration.
//
// Live counterpart to pipeline-workspace.tsx. The stage strip below still
// buckets by the real backend lifecycle status (not by approval role) since
// that is what the portfolio-wide summary endpoint aggregates. The table's
// "Waiting on"/"Progress" columns, however, now use chain_index/route --
// which the list endpoint (RecommendationSummary) added specifically so a
// pipeline table could show pending-role and step-N-of-M for every row in
// one list fetch, without the per-recommendation GET .../workflow-state call
// live-approvals-workspace.tsx uses for a single detail view.

"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { AlertTriangle, RefreshCw, Search } from "lucide-react"

import { EmptyState } from "@/components/shared/empty-state"
import { MaterialIdentity } from "@/components/shared/material-identity"
import { RiskBadge } from "@/components/shared/risk-badge"
import { StatusBadge } from "@/components/shared/status-badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { PipelineSkeletonBody, PipelineTableSkeleton } from "@/features/initiative-7/components/skeletons"
import { StickyScrollTable } from "@/components/shared/sticky-scroll-table"
import { TablePagination } from "@/components/shared/table-pagination"
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { DEFAULT_PAGE_SIZE, pageCountOf } from "@/lib/pagination"
import { cn, formatCount } from "@/lib/utils"
import { useDebouncedValue } from "@/features/initiative-7/hooks/use-debounced-value"
import { useLiveRecommendationSummary } from "@/features/initiative-7/hooks/use-live-recommendation-summary"
import { useLiveRecommendations } from "@/features/initiative-7/hooks/use-live-recommendations"
import { useReverseRequestList } from "@/features/initiative-7/hooks/use-reverse-request-list"
import { mapStatus } from "@/features/initiative-7/services/i7-api"
import type { RecommendationStatus } from "@/features/initiative-7/types/inventory"
import { pagedTableView } from "@/features/initiative-7/utils/paged-table-state"
import {
  PIPELINE_TYPES,
  byLongestWaiting,
  fromRecommendation,
  fromRequest,
  matchesSearch,
  type PipelineType,
} from "@/features/initiative-7/utils/pipeline-rows"
import { HEALTH_TONE, liveHealth, liveWaitingDays } from "@/features/initiative-7/utils/pipeline-waiting"

const ALL = "all"
/** How many rows of each status a tab that spans several statuses loads. */
const LIVE_PIPELINE_PAGE_SIZE = 200
/** Rows per page of the table -- the same 25 as every I13 table. */
const PAGE_SIZE = DEFAULT_PAGE_SIZE

type StatusTab = "in-flight" | "completed" | "not-submitted"

/** Every real backend RecommendationStatus this reduction recognises,
 * grouped for the stage strip -- mirrors mapStatus's own reduction in
 * i7-api.ts so the labels here are consistent with the badges elsewhere. */
const STAGES: RecommendationStatus[] = [
  "Pending Review",
  "In Approval",
  "Returned",
  "Approved",
  "Rejected",
  "Implemented",
]

const STATUS_TONE: Record<RecommendationStatus, "default" | "success" | "warning" | "danger"> = {
  "Pending Review": "default",
  "In Approval": "warning",
  Approved: "success",
  Rejected: "danger",
  Returned: "warning",
  Implemented: "success",
  // Never fetched here (a criticality downgrade is in no pipeline), but the record covers every display status.
  Closed: "default",
}

/** The tab bucket a display status belongs to -- mirrors the scenario
 * version's tabFor() reduction, applied to the mapped status rather than a
 * full Recommendation (this file no longer keeps an unfiltered Recommendation[]
 * around to derive a tab from -- see LivePipelineWorkspace's own comment). */
function tabForStatus(status: RecommendationStatus): StatusTab {
  if (status === "Pending Review") return "not-submitted"
  if (status === "Approved" || status === "Implemented" || status === "Rejected") return "completed"
  return "in-flight"
}

/** Every raw backend LifecycleStatus this page recognises, each fetched
 * unconditionally on every render (a fixed, compile-time-known list -- never
 * a dynamic per-tab array) so the table is always built from rows actually
 * matching a real status, not one arbitrary unfiltered page. A 200-row page
 * ordered by generated_at ascending, out of ~113k rows almost all Pending
 * Review, essentially never contains the handful of real In Approval/
 * Approved/Rejected rows -- which is exactly why the stage strip could show
 * "In flight: 1" while the table below showed nothing. Twelve small,
 * cheap, parallel-by-the-browser requests, each scoped to one status, is a
 * defensible cost for a table the size this data actually has (a few dozen
 * rows total outside Pending Review on the current extract).
 *
 * NOT_EVALUABLE is deliberately excluded: it means the backend has not yet
 * computed any current/recommended stock parameters for that material-plant
 * (see app/schemas/i7/recommendations.py), so it carries no real
 * recommendation to show on a pipeline of decisions in flight -- not a status
 * this table hides a count for, a status it never queries or displays at
 * all, on the table, the stage strip or the tab counts below. */
const ALL_RAW_STATUSES = [
  "READY_FOR_REVIEW",
  "PENDING_APPROVAL",
  "HELD",
  "ADJUSTED",
  "SENT_BACK",
  "APPROVED",
  "SAP_EXECUTION_PENDING",
  "REJECTED",
  "SAP_EXECUTED",
  "ADOPTED",
  "PARTIALLY_ADOPTED",
  "NOT_ADOPTED",
] as const

export function LivePipelineWorkspace() {
  // Part 37 -- portfolio-wide counts, not one fetched page's: with ~113k
  // accumulated rows almost all Pending Review, a 200-row page (like every
  // other portfolio-count bug found this session -- Pending Approval KPI,
  // Stockout Risk Distribution, Recommendation status) reads as "everything
  // is Not submitted, nothing else exists" even when real In-flight/
  // Completed rows exist elsewhere in the full set.
  const { summary } = useLiveRecommendationSummary()
  const [tab, setTab] = useState<StatusTab>("in-flight")
  const [stage, setStage] = useState<string>(ALL)
  const [type, setType] = useState<PipelineType | typeof ALL>(ALL)
  const [query, setQuery] = useState("")
  // The backend is asked once the person pauses typing, not once per keystroke.
  const searchTerm = useDebouncedValue(query.trim())

  // Page number, back to 1 whenever the view changes. Derived during render -- not in an effect -- the way the
  // recommendations workspace does it.
  const viewKey = `${tab}|${stage}|${type}|${searchTerm}`
  const [pageState, setPageState] = useState({ key: viewKey, page: 1 })
  const requestedPage = pageState.key === viewKey ? pageState.page : 1
  const setPage = (next: number) => setPageState({ key: viewKey, page: next })

  const activeStatuses =
    stage !== ALL
      ? [stage as (typeof ALL_RAW_STATUSES)[number]]
      : ALL_RAW_STATUSES.filter((raw) => tabForStatus(mapStatus(raw)) === tab)

  // Two shapes of view, paged two ways:
  //  - Ready for Review alone (the Not submitted tab, or that stage picked): the backend pages, searches and narrows
  //    it by type in SQL -- that is where the ~113k rows are, and 200 of them is not a table. No Convert to OAR
  //    request is ever in it: a request enters the chain the moment it is raised.
  //  - Any other view: the backend takes one status per request, so it cannot page a union, and the Convert to OAR
  //    requests come from their own endpoint. Each status is loaded up to LIVE_PIPELINE_PAGE_SIZE, the requests
  //    with them, and the merged rows are filtered and paged here.
  const singleStatus = activeStatuses.length === 1 && activeStatuses[0] === "READY_FOR_REVIEW" ? activeStatuses[0] : null
  // Ready for Review lists only the recommendations that propose a change in SAP (the `actionable` rule), the same set its count above
  // it uses: one whose values SAP already holds, or an OAR material not eligible for Min-Max, has nothing for a reviewer to send on.
  const paramsFor = (raw: (typeof ALL_RAW_STATUSES)[number]) => {
    const actionable = raw === "READY_FOR_REVIEW" ? { actionable: true } : {}
    const isOar = type === "OAR to Stock item" ? { isOar: true } : type === "Stock item" ? { isOar: false } : {}
    return raw === singleStatus
      ? { status: raw, page: requestedPage, pageSize: PAGE_SIZE, search: searchTerm || undefined, ...actionable, ...isOar }
      : { status: raw, pageSize: LIVE_PIPELINE_PAGE_SIZE, ...actionable }
  }

  // One hook call per fixed status -- see ALL_RAW_STATUSES's own comment on
  // why this is a fixed, not dynamic, hook count.
  const byStatus = {
    READY_FOR_REVIEW: useLiveRecommendations(paramsFor("READY_FOR_REVIEW")),
    PENDING_APPROVAL: useLiveRecommendations(paramsFor("PENDING_APPROVAL")),
    HELD: useLiveRecommendations(paramsFor("HELD")),
    ADJUSTED: useLiveRecommendations(paramsFor("ADJUSTED")),
    SENT_BACK: useLiveRecommendations(paramsFor("SENT_BACK")),
    APPROVED: useLiveRecommendations(paramsFor("APPROVED")),
    SAP_EXECUTION_PENDING: useLiveRecommendations(paramsFor("SAP_EXECUTION_PENDING")),
    REJECTED: useLiveRecommendations(paramsFor("REJECTED")),
    SAP_EXECUTED: useLiveRecommendations(paramsFor("SAP_EXECUTED")),
    ADOPTED: useLiveRecommendations(paramsFor("ADOPTED")),
    PARTIALLY_ADOPTED: useLiveRecommendations(paramsFor("PARTIALLY_ADOPTED")),
    NOT_ADOPTED: useLiveRecommendations(paramsFor("NOT_ADOPTED")),
  }

  // Every Convert to OAR request (the newest per material-plant), with its count per status. A handful, so one read;
  // a failure here leaves the recommendations as they are and is said above the table.
  const requests = useReverseRequestList({ pageSize: LIVE_PIPELINE_PAGE_SIZE })
  const requestCounts = requests.data?.counts ?? []

  const active = activeStatuses.map((raw) => byStatus[raw])
  const loading = active.some((f) => f.loading) || (!singleStatus && requests.loading)
  const error = active.find((f) => f.error)?.error ?? null
  const refetch = () => {
    active.forEach((f) => f.refetch())
    requests.refetch()
  }
  const data = active.every((f) => f.data)
    ? active.flatMap((f, index) => (f.data ?? []).map((rec) => fromRecommendation(rec, activeStatuses[index])))
    : null
  const requestRows = singleStatus
    ? []
    : (requests.data?.items ?? [])
        .filter((request) => (activeStatuses as readonly string[]).includes(request.status))
        .map(fromRequest)

  // Ready for Review counts the recommendations that propose a change in SAP; the total computed -- those whose values SAP already holds
  // included -- stays in `summary.readyForReviewCount`, and the gap between the two is said under the stage strip. A backend that does
  // not send the actionable count keeps the total.
  const countOf = (row: { status: string; count: number }) =>
    row.status === "READY_FOR_REVIEW" ? (summary?.readyForReviewActionableCount ?? row.count) : row.count
  const noChangeCount = summary && summary.readyForReviewActionableCount !== null ? Math.max(summary.readyForReviewCount - summary.readyForReviewActionableCount, 0) : 0

  // The recommendations' counts and the Convert to OAR requests' together: the table below lists both.
  const countRows = useMemo(() => {
    const found: { status: string; count: number }[] = []
    for (const row of summary?.byStatus ?? []) {
      if (row.status === "NOT_EVALUABLE") continue
      found.push({ status: row.status, count: countOf(row) })
    }
    return [...found, ...requestCounts]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summary, requestCounts])
  const requestTotal = requestCounts.reduce((sum, entry) => sum + entry.count, 0)

  const stageCounts = useMemo(() => {
    const counts = new Map<string, number>(STAGES.map((s) => [s, 0]))
    for (const entry of countRows) {
      const status = mapStatus(entry.status)
      if (counts.has(status)) counts.set(status, (counts.get(status) ?? 0) + entry.count)
    }
    return counts
  }, [countRows])

  const tabCounts = useMemo(() => {
    const counts = { "in-flight": 0, completed: 0, "not-submitted": 0 }
    for (const entry of countRows) counts[tabForStatus(mapStatus(entry.status))] += entry.count
    return counts
  }, [countRows])

  // Ready for Review alone: the backend already searched, narrowed by type and paged -- except that it holds no
  // Convert to OAR request, so that type leaves it empty. Any other view: type and search narrow the merged rows
  // here, longest waiting first.
  const matching = singleStatus
    ? type === "Stock item to OAR"
      ? []
      : (data ?? [])
    : [...(data ?? []), ...requestRows]
        .filter((row) => type === ALL || row.type === type)
        .filter((row) => matchesSearch(row, searchTerm))
        .sort(byLongestWaiting)

  const page = singleStatus ? requestedPage : Math.min(requestedPage, pageCountOf(matching.length, PAGE_SIZE))
  // A hook keeps its previous rows while the next page loads, so the table dims them instead of vanishing. The
  // first time a status switches to paging it still holds its 200 rows for a moment; only a page's worth of them
  // is shown under the "Loading page" line.
  const rows = singleStatus ? matching.slice(0, PAGE_SIZE) : matching.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
  const total = singleStatus ? (type === "Stock item to OAR" ? 0 : active[0].total) : matching.length

  // Merged views: a status with more rows than LIVE_PIPELINE_PAGE_SIZE is only partly loaded, and the pager below
  // can only reach what is loaded. Say so, rather than let "of N" read as the whole population.
  const loadedCount = (data?.length ?? 0) + requestRows.length
  const populationCount =
    active.reduce((sum, f) => sum + f.total, 0) +
    requestCounts.filter((row) => (activeStatuses as readonly string[]).includes(row.status)).reduce((sum, row) => sum + row.count, 0)
  const partlyLoaded = !singleStatus && !searchTerm && type === ALL && populationCount > loadedCount

  // Only the very first load replaces the page. After that a page change dims the rows underneath instead, so the
  // tabs and the search box stay where they are.
  if (loading && data === null) {
    return (
      <PipelineSkeletonBody />
    )
  }

  if (error) {
    return (
      <EmptyState
        icon={<AlertTriangle className="size-4" />}
        title="Could not load the pipeline from the backend"
        description={error.message}
        actions={
          <Button size="sm" variant="outline" onClick={refetch}>
            <RefreshCw className="size-3.5" />
            Retry
          </Button>
        }
      />
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { key: "not-submitted", label: "Not submitted" },
            { key: "in-flight", label: "In flight" },
            { key: "completed", label: "Completed" },
          ] as { key: StatusTab; label: string }[]
        ).map((option) => (
          <button
            key={option.key}
            type="button"
            onClick={() => setTab(option.key)}
            className={cn(
              "flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm transition-colors",
              tab === option.key
                ? "border-warning/40 bg-warning/10 font-medium text-foreground"
                : "border-border bg-card text-muted-foreground hover:bg-muted/50"
            )}
          >
            {option.label}
            <span className="font-semibold tabular-nums text-foreground">{formatCount(tabCounts[option.key])}</span>
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-border bg-card p-4">
        <div className="text-sm font-medium text-foreground">By lifecycle status</div>
        <div className="mt-3 flex flex-wrap items-stretch gap-1.5">
          {STAGES.map((stageName) => {
            const count = stageCounts.get(stageName) ?? 0
            const isEmpty = count === 0
            const rawForStage = ALL_RAW_STATUSES.filter((raw) => mapStatus(raw) === stageName)
            const isActive = rawForStage.includes(stage as (typeof ALL_RAW_STATUSES)[number])
            return (
              <button
                key={stageName}
                type="button"
                onClick={() => setStage(isActive ? ALL : rawForStage[0])}
                className={cn(
                  "min-w-[128px] flex-1 rounded-lg border p-3 text-left transition-colors",
                  isActive
                    ? "border-primary/40 bg-primary/5"
                    : "border-border bg-background hover:bg-muted/40"
                )}
              >
                <div className={cn("truncate text-2xl font-semibold tabular-nums", isEmpty ? "text-muted-foreground" : "text-primary")}>
                  {formatCount(count)}
                </div>
                <div className="mt-0.5 truncate text-[11px] text-muted-foreground">{stageName}</div>
              </button>
            )
          })}
        </div>
        {noChangeCount > 0 && (
          <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
            Pending Review counts the recommendations that propose a change in SAP. {formatCount(noChangeCount)} more were computed but are not
            listed: SAP already holds the recommended values, or the OAR material is not eligible for the Min-Max conversion.
          </p>
        )}
        {requestTotal > 0 && (
          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
            Includes {formatCount(requestTotal)} Convert to OAR request{requestTotal === 1 ? "" : "s"} (Stock item to OAR), which a planner raises
            and which walk the same approval chain.
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-56">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Track a material..."
            className="h-8 pl-7 text-sm"
          />
        </div>
        <Select value={stage} onValueChange={(v) => setStage(v ?? ALL)}>
          <SelectTrigger className="h-8 w-full sm:w-44">
            <SelectValue placeholder="All stages">
              {(v: string) => (v === ALL ? "All stages" : mapStatus(v))}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All stages</SelectItem>
            {ALL_RAW_STATUSES.map((raw) => (
              <SelectItem key={raw} value={raw}>
                {mapStatus(raw)} ({raw})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={type} onValueChange={(v) => setType((v as PipelineType | null) ?? ALL)}>
          <SelectTrigger className="h-8 w-full sm:w-44" aria-label="Type">
            <SelectValue placeholder="All types">{(v: string) => (v === ALL ? "All types" : v)}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All types</SelectItem>
            {PIPELINE_TYPES.map((option) => (
              <SelectItem key={option} value={option}>
                {option}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {requests.error && !singleStatus && (
        <p role="alert" className="flex flex-wrap items-center gap-2 text-[12px] text-destructive">
          Could not load the Convert to OAR requests, so they are missing from this view: {requests.error.message}
          <Button size="sm" variant="outline" className="h-6 px-2 text-[11px]" onClick={requests.refetch}>
            <RefreshCw className="size-3" />
            Retry
          </Button>
        </p>
      )}

      {pagedTableView(loading, rows) === "skeleton" ? (
        <PipelineTableSkeleton />
      ) : rows.length === 0 ? (
        <EmptyState title="Nothing matches this view" />
      ) : (
        <div
          className={cn("rounded-xl border border-border transition-opacity", loading && "opacity-50")}
          aria-busy={loading}
        >
          <StickyScrollTable widths={[23, 12, 8, 15, 14, 8, 9, 11]} minWidth={1000} wrapCells>
            <TableHeader>
              <TableRow>
                <TableHead>Material</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Risk</TableHead>
                <TableHead>Waiting on</TableHead>
                <TableHead>Progress</TableHead>
                <TableHead>Waiting</TableHead>
                <TableHead>Health</TableHead>
                <TableHead>Submitted</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => {
                const status = mapStatus(row.rawStatus)
                const isInFlight = tabForStatus(status) === "in-flight"
                const days = isInFlight ? liveWaitingDays(row.updatedAt) : null
                const health = liveHealth(days)
                return (
                  <TableRow key={row.key}>
                    <TableCell>
                      <Link href={row.href} className="hover:underline">
                        <MaterialIdentity material={row.material} />
                      </Link>
                    </TableCell>
                    <TableCell className="text-[13px] text-muted-foreground">{row.type}</TableCell>
                    <TableCell>
                      {row.risk ? <RiskBadge level={row.risk} /> : <span className="text-muted-foreground">—</span>}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {row.pendingRole ?? (isInFlight ? "—" : <StatusBadge tone={STATUS_TONE[status]}>{status}</StatusBadge>)}
                    </TableCell>
                    <TableCell>
                      {row.of > 0 ? (
                        <div className="flex items-center gap-2">
                          <div className="flex gap-0.5">
                            {Array.from({ length: row.of }).map((_, index) => (
                              <span
                                key={index}
                                className={cn(
                                  "h-1.5 w-5 rounded-full",
                                  index < row.done
                                    ? "bg-success"
                                    : index === row.done && row.pendingRole
                                      ? "bg-warning"
                                      : "bg-muted"
                                )}
                              />
                            ))}
                          </div>
                          <span className="text-[11px] tabular-nums text-muted-foreground">
                            {row.done}/{row.of}
                          </span>
                        </div>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-[13px] tabular-nums text-muted-foreground">
                      {days !== null ? `${days} day${days === 1 ? "" : "s"}` : "—"}
                    </TableCell>
                    <TableCell>
                      {health ? (
                        <StatusBadge tone={HEALTH_TONE[health]}>{health}</StatusBadge>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-[13px] text-muted-foreground">
                      {new Date(row.submittedAt).toLocaleDateString()}
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </StickyScrollTable>
        </div>
      )}

      {rows.length > 0 && (
        <TablePagination
          page={page}
          pageSize={PAGE_SIZE}
          total={total}
          count={rows.length}
          noun="items"
          loading={loading}
          onPageChange={setPage}
        />
      )}

      {partlyLoaded && (
        <p className="text-[11px] text-muted-foreground">
          This view holds {formatCount(populationCount)} items; the first{" "}
          {formatCount(LIVE_PIPELINE_PAGE_SIZE)} of each status are loaded here.
        </p>
      )}
    </div>
  )
}
