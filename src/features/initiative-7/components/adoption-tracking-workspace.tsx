// Adoption Tracking (FR-9): one row per material-plant handed (or to be handed) to SAP, with the backend's
// reconciliation result unreduced -- Adopted, Partially adopted, Not adopted, Pending (window still open) or Unknown.
//
// Adoption is decided by the backend from SAP's current values (the nightly copy of MARC) against the approved ones.
// Partial adoption is DIRECTIONAL: SAP moved a value the way the recommendation asked (up for an increase, down for a
// decrease) without reaching the approved value. There is no tolerance band, so no percentage is shown anywhere.
//
// Value change is the backend's unit price x (SAP before - value), the same rule and sign as the Recommendations
// page: a down arrow releases working capital, an up arrow ties more up. The column shows it for what SAP holds now.
// An expanded row sets the system recommendation (values and Value change) beside what SAP holds now, as two visibly
// separate cards, so the proposed impact is never mistaken for the impact actually made in SAP.

"use client"

import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react"
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Minus,
  RefreshCw,
  RotateCcw,
} from "lucide-react"

import { EmptyState } from "@/components/shared/empty-state"
import { MaterialIdentity } from "@/components/shared/material-identity"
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
import { AdoptionSkeletonBody } from "@/features/initiative-7/components/skeletons"
import { TablePagination } from "@/components/shared/table-pagination"
import { StickyScrollTable } from "@/components/shared/sticky-scroll-table"
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { useLiveAdoption } from "@/features/initiative-7/hooks/use-live-adoption"
import { RecommendationTypeToggle } from "@/features/initiative-7/components/recommendation-type-toggle"
import type { AdoptionViewType } from "@/features/initiative-7/services/i7-api"
import type {
  AdoptionFieldLine,
  AdoptionListRow,
  AdoptionPageStatus,
  AdoptionValueSet,
} from "@/features/initiative-7/services/i7-api"
import { fieldResult, valueChangeKind, type FieldResultTone } from "@/features/initiative-7/utils/adoption-values"
import { sapPlantName } from "@/lib/shared-data/sap-plants"
import { cn, formatIsoDateDMY, formatMoney, formatQuantity } from "@/lib/utils"

const ALL = "all"
const PAGE_SIZE = 25
const COLUMN_COUNT = 6

const STATUS_OPTIONS: AdoptionPageStatus[] = [
  "Adopted",
  "Partially adopted",
  "Not adopted",
  "Pending",
  "Unknown",
]

const STATUS_TONE: Record<AdoptionPageStatus, "default" | "success" | "warning" | "danger"> = {
  Adopted: "success",
  "Partially adopted": "warning",
  "Not adopted": "danger",
  Pending: "default",
  Unknown: "default",
}

const RESULT_TONE: Record<FieldResultTone, string> = {
  success: "text-success",
  warning: "text-warning",
  danger: "text-destructive",
  default: "text-muted-foreground",
}

function quantity(value: number | null): string {
  return value === null ? "—" : formatQuantity(value)
}

/** One Value change figure: an arrow for the direction and the absolute amount -- green when working capital is
 * released, amber when more is tied up (the Recommendations page's colours). */
export function ValueChangeFigure({ figure, currency }: { figure: number | null; currency: string | null }) {
  const view = valueChangeKind(figure)
  if (view.kind === "none") return <span className="text-muted-foreground">not available</span>
  const Icon = view.kind === "released" ? ArrowDown : view.kind === "tied-up" ? ArrowUp : Minus
  const tone =
    view.kind === "released" ? "text-success" : view.kind === "tied-up" ? "text-warning" : "text-muted-foreground"
  return (
    <span className={cn("inline-flex items-center gap-1 font-medium whitespace-nowrap tabular-nums", tone)}>
      <Icon className="size-3 shrink-0" aria-hidden />
      {formatMoney(view.amount, currency)}
      {view.kind !== "unchanged" && (
        <span className="sr-only">{view.kind === "released" ? "released" : "tied up"}</span>
      )}
    </span>
  )
}

/** The Value change column: what SAP holds now, ROP and Max separately. Before the hand-over SAP is not read. */
function SapValueChangeCell({ row }: { row: AdoptionListRow }) {
  const values = row.values
  if (!values?.sapNow) return <span className="text-xs text-muted-foreground">Not in SAP yet</span>
  return (
    <div className="flex flex-col gap-0.5 text-xs">
      <span className="flex items-center justify-between gap-2">
        <span className="text-muted-foreground">ROP</span>
        <ValueChangeFigure figure={values.sapNow.ropValueChange} currency={values.currency} />
      </span>
      <span className="flex items-center justify-between gap-2">
        <span className="text-muted-foreground">Max</span>
        <ValueChangeFigure figure={values.sapNow.maxStockValueChange} currency={values.currency} />
      </span>
    </div>
  )
}

/** One side of the comparison: which values these are, then ROP and Max with their Value change. */
function ValuesCard({
  title,
  subtitle,
  badge,
  tone,
  before,
  values,
  valueHeading,
  currency,
  results,
  note,
}: {
  title: string
  subtitle: string
  badge: string
  tone: "recommended" | "sap"
  before: AdoptionValueSet
  values: AdoptionValueSet | null
  valueHeading: string
  currency: string | null
  results?: Record<string, AdoptionFieldLine>
  note?: ReactNode
}) {
  const lines = [
    {
      key: "reorder_point",
      label: "Reorder point",
      before: before.rop,
      value: values?.rop ?? null,
      change: values?.ropValueChange ?? null,
    },
    {
      key: "maximum_stock",
      label: "Max stock",
      before: before.maxStock,
      value: values?.maxStock ?? null,
      change: values?.maxStockValueChange ?? null,
    },
  ]
  return (
    <section
      className={cn(
        "flex flex-col gap-2 rounded-lg border bg-card p-3",
        tone === "recommended" ? "border-border" : "border-action/50",
      )}
    >
      <header className="flex items-start justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-foreground">{title}</h4>
          <p className="text-xs text-muted-foreground">{subtitle}</p>
        </div>
        <StatusBadge tone={tone === "recommended" ? "default" : "success"}>{badge}</StatusBadge>
      </header>
      {values === null ? (
        note && <p className="text-sm text-muted-foreground">{note}</p>
      ) : (
        <>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="py-1 font-medium">Field</th>
                <th className="py-1 text-right font-medium">SAP before</th>
                <th className="py-1 text-right font-medium">{valueHeading}</th>
                <th className="py-1 text-right font-medium">Value change</th>
                {results && <th className="py-1 pl-3 font-medium">Result</th>}
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => {
                const field = results?.[line.key]
                const verdict = field ? fieldResult(field) : null
                return (
                  <tr key={line.key} className="border-t border-border/60">
                    <td className="py-1.5 text-foreground">{line.label}</td>
                    <td className="py-1.5 text-right text-muted-foreground tabular-nums">{quantity(line.before)}</td>
                    <td className="py-1.5 text-right font-semibold text-foreground tabular-nums">
                      {quantity(line.value)}
                    </td>
                    <td className="py-1.5 text-right">
                      <ValueChangeFigure figure={line.change} currency={currency} />
                    </td>
                    {results && (
                      <td
                        className={cn(
                          "py-1.5 pl-3 text-xs font-medium",
                          verdict ? RESULT_TONE[verdict.tone] : "text-muted-foreground",
                        )}
                      >
                        {verdict?.label ?? "—"}
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
          {note && <div className="text-xs text-muted-foreground">{note}</div>}
        </>
      )}
    </section>
  )
}

function Dated({ label, iso }: { label: string; iso: string | null }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-sm font-medium text-foreground">{iso ? formatIsoDateDMY(iso) : "Not yet"}</div>
    </div>
  )
}

/** The expanded row: the system recommendation and SAP's current values side by side, each with its Value change. */
export function AdoptionRowDetail({ row }: { row: AdoptionListRow }) {
  const values = row.values
  const results = Object.fromEntries(row.fields.map((field) => [field.key, field]))
  const mrp = results["mrp_type"]
  return (
    <div className="flex flex-col gap-3 bg-muted/20 p-4">
      {values ? (
        <div className="grid gap-3 lg:grid-cols-2">
          <ValuesCard
            title="System recommendation"
            subtitle="What the pipeline proposed, and its Value change if SAP took it."
            badge="Recommended"
            tone="recommended"
            before={values.before}
            values={values.systemRecommended}
            valueHeading="Recommended"
            currency={values.currency}
            note={
              values.adjusted ? (
                <>
                  An approver adjusted it before the hand-over to ROP {quantity(values.approved.rop)} · Max{" "}
                  {quantity(values.approved.maxStock)}. Adoption is checked against those approved values.
                </>
              ) : undefined
            }
          />
          <ValuesCard
            title="Adopted in SAP now"
            subtitle="What SAP holds now (nightly copy of MARC), and the Value change actually made."
            badge="SAP actual"
            tone="sap"
            before={values.before}
            values={values.sapNow}
            valueHeading="SAP now"
            currency={values.currency}
            results={results}
            note={
              values.sapNow === null
                ? "SAP is read once the final approval hands the recommendation over."
                : mrp
                  ? `MRP type: ${mrp.now ?? "not set"} in SAP (${mrp.expected ?? "—"} needed).`
                  : undefined
            }
          />
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">No values to compare for this check.</p>
      )}
      <div className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-card p-3 sm:grid-cols-4">
        <Dated label="Handed over to SAP" iso={row.approvedOn} />
        <Dated label="Window closes" iso={row.windowEndsOn} />
        <Dated label="Partial first detected" iso={row.firstPartialOn} />
        <Dated label="Full adoption detected" iso={row.adoptedOn} />
      </div>
      {row.detail && <p className="text-xs whitespace-pre-line text-muted-foreground">{row.detail}</p>}
    </div>
  )
}

/** The page's toggle, in the Recommendations page's order and words. The page opens on OAR to Stock item. */
export const ADOPTION_VIEW_OPTIONS: readonly { value: AdoptionViewType; label: string }[] = [
  { value: "oar", label: "OAR to Stock item" },
  { value: "stock_to_oar", label: "Stock item to OAR" },
  { value: "stock_item", label: "Stock item" },
]

export function AdoptionTrackingWorkspace() {
  const [view, setView] = useState<AdoptionViewType>("oar")
  const [page, setPage] = useState(1)
  const [statusFilter, setStatusFilter] = useState<string>(ALL)
  const [query, setQuery] = useState("")
  const [expandedId, setExpandedId] = useState<string | null>(null)

  // The search runs on the server over every page (24 Dec 2026), a moment after typing stops.
  const [search, setSearch] = useState("")
  useEffect(() => {
    const id = setTimeout(() => {
      setSearch(query.trim())
      setPage(1)
    }, 300)
    return () => clearTimeout(id)
  }, [query])

  const { items, total, loading, error, refetch } = useLiveAdoption({
    page,
    pageSize: PAGE_SIZE,
    type: view,
    search: search || undefined,
  })

  // Above the loading and error states too, so the switch never disappears while a view loads.
  const toggle = (
    <RecommendationTypeToggle
      value={view}
      options={ADOPTION_VIEW_OPTIONS}
      onChange={(next) => {
        setView(next as AdoptionViewType)
        setPage(1)
        setExpandedId(null)
      }}
    />
  )

  const visible = useMemo(
    () => (items ?? []).filter((row) => statusFilter === ALL || row.pageStatus === statusFilter),
    [items, statusFilter]
  )

  // Kept on screen while a search loads, so typing is never cut off (24 Dec 2026).
  const filterBar = (
    <>
      {/* The same bold bordered, shadowed track as the other pages' filters. */}
      <div className="flex flex-wrap items-center gap-2 rounded-lg border-2 border-action/40 bg-card p-3 shadow-lg">
        <div className="relative w-full sm:w-56">
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Material code or name..."
            className="h-8 text-sm"
          />
        </div>
        <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v ?? ALL)}>
          <SelectTrigger className="h-8 w-full sm:w-44">
            <SelectValue placeholder="All statuses">
              {(v: string) => (v === ALL ? "All statuses" : v)}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All statuses</SelectItem>
            {STATUS_OPTIONS.map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
  
        <Button
          variant="outline"
          size="sm"
          className="h-8 border-action bg-action/10 font-semibold text-action shadow-sm hover:bg-action/20 hover:text-action sm:ml-auto"
          disabled={statusFilter === ALL && query.trim() === ""}
          onClick={() => {
            setStatusFilter(ALL)
            setQuery("")
          }}
        >
          <RotateCcw className="size-3.5" />
          Clear filters
        </Button>
      </div>
    </>
  )

  if (loading) {
    return (
      <div className="flex flex-col gap-4">
        {toggle}
        {filterBar}
        <AdoptionSkeletonBody />
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex flex-col gap-4">
        {toggle}
        <EmptyState
          icon={<AlertTriangle className="size-4" />}
          title="Could not load adoption tracking from the backend"
          description={error.message}
          actions={
            <Button size="sm" variant="outline" onClick={refetch}>
              <RefreshCw className="size-3.5" />
              Retry
            </Button>
          }
        />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      {toggle}
      {filterBar}

      {/* Keyed on the status, so the table fades in when it changes -- not on each keystroke in the search. Dropped
          for reduced motion. */}
      <div
        key={statusFilter}
        className="rounded-xl border border-border bg-card animate-in fade-in slide-in-from-bottom-2 duration-300 [animation-fill-mode:backwards] motion-reduce:animate-none"
      >
        <StickyScrollTable widths={[4, 24, 9, 18, 15, 18]} minWidth={760} wrapCells>
          <TableHeader>
            <TableRow className="bg-muted/40 hover:bg-muted/40">
              <TableHead>
                <span className="sr-only">Expand</span>
              </TableHead>
              <TableHead>Material</TableHead>
              <TableHead>Plant</TableHead>
              <TableHead>Recommendation type</TableHead>
              <TableHead>Adoption status</TableHead>
              <TableHead>
                Value change
                <span className="block text-[11px] font-normal text-muted-foreground">in SAP now</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map((row) => {
              const isExpanded = expandedId === row.recommendationId
              return (
                <Fragment key={row.recommendationId}>
                  <TableRow
                    className="cursor-pointer"
                    onClick={() => setExpandedId(isExpanded ? null : row.recommendationId)}
                    aria-expanded={isExpanded}
                  >
                    <TableCell>
                      {isExpanded ? (
                        <ChevronDown className="size-4 text-muted-foreground" aria-hidden />
                      ) : (
                        <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                      )}
                    </TableCell>
                    <TableCell>
                      <MaterialIdentity
                        material={{
                          materialId: row.materialId,
                          materialCode: row.materialId,
                          description: row.description ?? row.materialId,
                        }}
                      />
                    </TableCell>
                    <TableCell className="text-muted-foreground">{sapPlantName(row.plantId)}</TableCell>
                    <TableCell>
                      <StatusBadge tone="default" className="h-auto min-h-5 max-w-full py-0.5 leading-tight whitespace-normal">
                        {row.recommendationType}
                      </StatusBadge>
                    </TableCell>
                    <TableCell>
                      <StatusBadge tone={STATUS_TONE[row.pageStatus]}>{row.pageStatus}</StatusBadge>
                    </TableCell>
                    <TableCell>
                      <SapValueChangeCell row={row} />
                    </TableCell>
                  </TableRow>
                  {isExpanded && (
                    <TableRow className="hover:bg-transparent">
                      <TableCell colSpan={COLUMN_COUNT} className="p-0">
                        <AdoptionRowDetail row={row} />
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              )
            })}
            {visible.length === 0 && (
              <TableRow>
                <TableCell colSpan={COLUMN_COUNT} className="py-8 text-center text-sm text-muted-foreground">
                  {total === 0
                    ? "No recommended values to track yet. A material appears here once a recommendation with values has been generated."
                    : "No adoption checks match this filter."}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </StickyScrollTable>
      </div>

      {/* `count` is the rows the backend sent for this page, not `visible`: the status and search boxes
          narrow what is drawn on the page, they do not move it. */}
      <TablePagination
        page={page}
        pageSize={PAGE_SIZE}
        total={total}
        count={items?.length ?? 0}
        noun="adoption checks"
        onPageChange={setPage}
      />
    </div>
  )
}
