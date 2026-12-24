"use client"

import { createContext, useContext, useEffect, useState, useTransition, type ReactNode } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { Loader2, RotateCcw, Search, X } from "lucide-react"

import { ClearFiltersButton } from "@/components/shared/clear-filters-button"
import { FilterBar } from "@/components/shared/filter-bar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  QUICK_RANGE_LABEL,
  QUICK_RANGES,
  createdRangeQuery,
  quickRange,
  quickRangeOf,
  type QuickRange,
} from "@/features/initiative-13/utils/created-range"
import { DELIVERY_STATE_LABELS, PROCUREMENT_STATUS_LABELS } from "@/features/initiative-13/utils/delivery-status"
import { GRNI_AGE_BAND_LABELS, GRNI_AGE_FILTER_BANDS } from "@/features/initiative-13/utils/grni-ageing"
import { filterOptions, OAR_PLANTS } from "@/features/initiative-13/utils/filter-options"
import {
  ISSUED_FILTER_LABELS,
  ISSUED_FILTERS,
  ORIGIN_FILTERS,
  ORIGIN_FILTER_LABELS,
  RESERVATION_STAGE_OPTIONS,
  reservationStatusOption,
} from "@/features/initiative-13/utils/reservation-lifecycle"
import { mergeSearchParams } from "@/features/initiative-13/utils/search-params"
import {
  AGING_BAND_LABEL,
  AGING_BAND_ORDER,
  EXCEPTION_STATUS_LABEL,
  EXCEPTION_STATUS_ORDER,
  EXCEPTION_TYPE_LABEL,
  PLAN_STATUS_LABEL,
  PLAN_STATUS_ORDER,
  PLAN_VS_ISSUED_SOURCE_LABEL,
  PLAN_VS_ISSUED_STATUS_LABEL,
  PLAN_VS_ISSUED_STATUS_ORDER,
} from "@/features/initiative-13/utils/status-labels"
import { ACT_EXCEPTION_FILTER_TYPES, PLAN_VS_ISSUED_SOURCES, type PlanVsIssuedStatus } from "@/lib/api/i13"
import { cn } from "@/lib/utils"
import { sapPlantLabel } from "@/lib/shared-data/sap-plants"

const ALL = "all"
const DEBOUNCE_MS = 400

/**
 * The OAR screens' filter controls, writing to the URL instead of to state.
 *
 * The pages are server components now, so they read their filters from
 * `searchParams`. That makes these controls write-only: they push a new URL and
 * the server re-renders with the data for it. Nothing here holds the answer.
 *
 * ## The pending state is not decoration
 *
 * `router.replace` inside `useTransition` keeps the current rows on screen
 * while the next set is fetched, instead of blanking the table. Without the
 * transition every filter change would flash an empty screen; without the
 * spinner it would look frozen. Both halves are needed, which is why the
 * `isPending` flag is rendered rather than just tracked.
 *
 * ## Why the text inputs keep local state
 *
 * Typing is client work. A controlled input reading from `searchParams` would
 * re-render from the server on every keystroke and drop characters. So the text
 * fields hold their own value, debounce, and then write the URL — while the
 * selects, which change one whole value at a time, write immediately.
 */
export function I13UrlFilters({
  fields,
  agingBands,
  plants,
  exceptionTypes,
  exceptionStatuses,
  className,
  layout = "bar",
  pin,
  planStatuses = PLAN_VS_ISSUED_STATUS_ORDER,
  verdictOptions,
  createdLabel = "Created at",
}: {
  /** Which controls this screen wants. Not every screen filters by everything. */
  fields: readonly (
    | "plant"
    | "material"
    | "reservation"
    | "agingBand"
    | "acquiredVsPlanStatus"
    | "type"
    | "status"
    | "procurementStatus"
    | "deliveryStatus"
    | "reservationStatus"
    | "issued"
    | "origin"
    | "source"
    | "planStatus"
    | "overdue"
    | "planMaterial"
    | "document"
    | "reservationCreated"
    | "verdict"
    /** Created from / to (`createdFrom`, `createdTo`) with quick picks -- the Ledger tabs. */
    | "created"
    | "poCreated"
    /** Required from / to (`requiredFrom`, `requiredTo`) -- the Reservations tab's future lines. */
    | "required"
    /** GR-not-issued age band (`ageBand`): months since the last goods receipt. */
    | "ageBand"
    /** GR-not-issued: `yes` keeps lines past their due date. */
    | "outstanding"
  )[]
  /** Bands seen in the data. Added to the full list, never instead of it. */
  agingBands?: string[]
  /** Plants seen in the data. Added to the OAR plants, never instead of them:
   * the data is already filtered, so on its own it would list only the plant
   * currently selected. */
  plants?: string[]
  exceptionTypes?: string[]
  exceptionStatuses?: string[]
  className?: string
  /** `panel` is the labelled, bordered bar the Initiative 7 dashboards put above their content; `bar` is the compact row. */
  layout?: "bar" | "panel"
  /** Parameters every change also sets -- a bar inside a tab keeps that tab
   * open (`{ tab: "plan" }`) when the page re-renders. */
  pin?: Record<string, string>
  /** The Acquired vs required statuses this view can hold (Direct from SAP has no "Awaiting reservation"). */
  planStatuses?: readonly PlanVsIssuedStatus[]
  /** The Verdict preview's classes (ledger, reservations view); the control shows only when given. */
  verdictOptions?: { value: string; label: string }[]
  /** The created range's name, as its column is headed: "Created at", or "PR created at" on Procurement lines. */
  createdLabel?: string
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [isPending, startTransition] = useTransition()

  function push(patch: Record<string, string | undefined>) {
    // Any filter change starts the result over at page 1: page 40 of the old
    // filter means nothing in the new one.
    const query = mergeSearchParams(searchParams, { ...pin, ...patch, page: undefined })
    startTransition(() => {
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
    })
  }

  /** The URL parameters a field writes: its own name, except the date range's two. */
  const keysOf = (field: string) =>
    field === "created"
      ? ["createdFrom", "createdTo"]
      : field === "required"
        ? ["requiredFrom", "requiredTo"]
        : field === "poCreated"
          ? ["poCreatedFrom", "poCreatedTo"]
          : [field]
  const activeCount = fields.filter((field) => keysOf(field).some((key) => searchParams.get(key))).length

  /** Only the parameters this bar owns — `?view=grni` and the like stay. */
  function clearAll() {
    push(Object.fromEntries(fields.flatMap(keysOf).map((key) => [key, undefined])))
  }

  const selectedPlant = searchParams.get("plant")
  const panel = layout === "panel"
  const Shell = panel ? PanelBar : FilterBar
  const titles: Record<string, string> = {"plant":"Plant","material":"Material","reservation":"Reservation ID","agingBand":"Stock type","acquiredVsPlanStatus":"Plan status","type":"Exception type","status":"Status","procurementStatus":"Procurement status","deliveryStatus":"Procurement status","reservationStatus":"Stage","issued":"Issued","origin":"AI / Non-AI","source":"Source","planStatus":"Status","overdue":"Overdue","planMaterial":"Material","document":"PR / PO number","reservationCreated":"Reservation created","created":createdLabel,"required":"Required at","poCreated":"PO created at","ageBand":"Ageing of received, not issued stock","outstanding":"Outstanding to issue","verdict":"Verdict"}
  /** In the panel every control sits under its own name; in the bar it is left bare. */
  const wrap = (field: string, node: ReactNode) =>
    panel ? (
      <FilterField label={titles[field] ?? field} className={field === "material" || field === "reservation" ? "order-last" : undefined}>
        {node}
      </FilterField>
    ) : (
      node
    )

  return (
    <div className={cn(!panel && "flex items-center gap-2", className)}>
      <PanelContext.Provider value={panel}>
      <Shell className={panel ? undefined : "flex-1"}>
        {fields.includes("plant") && wrap("plant", <UrlSelect
            label="All plants"
            width="sm:w-52"
            value={selectedPlant ?? ""}
            options={filterOptions(OAR_PLANTS, plants, selectedPlant).map((p) => ({
              value: p,
              label: sapPlantLabel(p),
            }))}
            onChange={(value) => push({ plant: value })}
          />)}

        {fields.includes("material") && wrap("material", <DebouncedInput
            placeholder="Material"
            value={searchParams.get("material") ?? ""}
            onCommit={(value) => push({ material: value })}
            className="sm:w-44"
          />)}

        {fields.includes("reservation") && wrap("reservation", <DebouncedInput
            placeholder="Reservation ID"
            value={searchParams.get("reservation") ?? ""}
            onCommit={(value) => push({ reservation: value })}
            className="sm:w-44"
          />)}

        {fields.includes("document") && wrap("document", <DebouncedInput
            placeholder="Search PR / PO number"
            value={searchParams.get("document") ?? ""}
            onCommit={(value) => push({ document: value })}
            className="sm:w-52"
          />)}

        {fields.includes("agingBand") && wrap("agingBand", <UrlSelect
            label="All stock types"
            width="sm:w-40"
            value={searchParams.get("agingBand") ?? ""}
            options={filterOptions(AGING_BAND_ORDER, agingBands, searchParams.get("agingBand")).map(
              (band) => ({ value: band, label: labelFor(AGING_BAND_LABEL, band) })
            )}
            onChange={(value) => push({ agingBand: value })}
          />)}

        {fields.includes("acquiredVsPlanStatus") && wrap("acquiredVsPlanStatus", <UrlSelect
            label="All plan statuses"
            width="sm:w-44"
            value={searchParams.get("acquiredVsPlanStatus") ?? ""}
            options={filterOptions(
              PLAN_STATUS_ORDER,
              [],
              searchParams.get("acquiredVsPlanStatus")
            ).map((value) => ({ value, label: labelFor(PLAN_STATUS_LABEL, value) }))}
            onChange={(value) => push({ acquiredVsPlanStatus: value })}
          />)}

        {fields.includes("source") && wrap("source", <UrlSelect
            label="All sources"
            width="sm:w-44"
            value={searchParams.get("source") ?? ""}
            options={PLAN_VS_ISSUED_SOURCES.map((value) => ({ value, label: PLAN_VS_ISSUED_SOURCE_LABEL[value] }))}
            onChange={(value) => push({ source: value })}
          />)}

        {/* The Acquired vs required tab's own Material: narrows its two tables only, never the KPI cards. */}
        {fields.includes("planMaterial") && wrap("planMaterial", <DebouncedInput
            placeholder="Material"
            value={searchParams.get("planMaterial") ?? ""}
            onCommit={(value) => push({ planMaterial: value })}
            className="sm:w-44"
          />)}

        {fields.includes("planStatus") && wrap("planStatus", <UrlSelect
            label="All statuses"
            width="sm:w-48"
            value={searchParams.get("planStatus") ?? ""}
            options={planStatuses.map((value) => ({ value, label: PLAN_VS_ISSUED_STATUS_LABEL[value] }))}
            onChange={(value) => push({ planStatus: value })}
          />)}

        {fields.includes("overdue") && wrap("overdue", <UrlSelect
            label="All plans"
            width="sm:w-40"
            value={searchParams.get("overdue") ?? ""}
            options={[{ value: "1", label: "Overdue plans only" }]}
            onChange={(value) => push({ overdue: value })}
          />)}

        {fields.includes("type") && wrap("type", <UrlSelect
            label="All exception types"
            width="sm:w-48"
            value={searchParams.get("type") ?? ""}
            options={filterOptions(
              ACT_EXCEPTION_FILTER_TYPES,
              exceptionTypes,
              searchParams.get("type")
            ).map((t) => ({ value: t, label: labelFor(EXCEPTION_TYPE_LABEL, t) }))}
            onChange={(value) => push({ type: value })}
          />)}

        {/* No status = the open queue; Closed is one of the choices. */}
        {fields.includes("status") && wrap("status", <UrlSelect
            label="All open"
            width="sm:w-48"
            value={searchParams.get("status") ?? ""}
            options={filterOptions(
              EXCEPTION_STATUS_ORDER,
              exceptionStatuses,
              searchParams.get("status")
            ).map((st) => ({ value: st, label: labelFor(EXCEPTION_STATUS_LABEL, st) }))}
            onChange={(value) => push({ status: value })}
          />)}

        {fields.includes("procurementStatus") && wrap("procurementStatus", <UrlSelect
            label="All procurement statuses"
            width="sm:w-48"
            value={searchParams.get("procurementStatus") ?? ""}
            options={Object.entries(PROCUREMENT_STATUS_LABELS).map(([value, label]) => ({ value, label }))}
            onChange={(value) => push({ procurementStatus: value })}
          />)}

        {fields.includes("deliveryStatus") && wrap("deliveryStatus", <UrlSelect
            label="All procurement statuses"
            width="sm:w-48"
            value={searchParams.get("deliveryStatus") ?? ""}
            options={Object.entries(DELIVERY_STATE_LABELS).map(([value, label]) => ({ value, label }))}
            onChange={(value) => push({ deliveryStatus: value })}
          />)}

        {fields.includes("reservationCreated") && wrap("reservationCreated", <UrlSelect
            label="All lines"
            width="sm:w-56"
            value={searchParams.get("reservationCreated") ?? ""}
            options={[
              { value: "yes", label: "Reservation created" },
              { value: "no", label: "No reservation (stock refill)" },
            ]}
            onChange={(value) => push({ reservationCreated: value })}
          />)}

        {fields.includes("created") && wrap("created", <CreatedRangeFilter
            label={createdLabel}
            from={searchParams.get("createdFrom") ?? ""}
            to={searchParams.get("createdTo") ?? ""}
            onChange={(range) => push(range)}
          />)}

        {fields.includes("required") && wrap("required", <CreatedRangeFilter
            label="Required at"
            quickPicks={false}
            from={searchParams.get("requiredFrom") ?? ""}
            to={searchParams.get("requiredTo") ?? ""}
            onChange={(range) => push({ requiredFrom: range.createdFrom, requiredTo: range.createdTo })}
          />)}

        {fields.includes("poCreated") && wrap("poCreated", <CreatedRangeFilter
            label="PO created at"
            from={searchParams.get("poCreatedFrom") ?? ""}
            to={searchParams.get("poCreatedTo") ?? ""}
            onChange={(range) => push({ poCreatedFrom: range.createdFrom, poCreatedTo: range.createdTo })}
          />)}

        {fields.includes("ageBand") && wrap("ageBand", <UrlSelect
            label="All ageing"
            width="sm:w-44"
            value={searchParams.get("ageBand") ?? ""}
            // The review's three ageing categories (Dec 2026, observation 17); older lines still list under All.
            options={GRNI_AGE_FILTER_BANDS.map((value) => ({ value, label: GRNI_AGE_BAND_LABELS[value] }))}
            onChange={(value) => push({ ageBand: value })}
          />)}

        {fields.includes("outstanding") && wrap("outstanding", <UrlSelect
            label="All lines"
            width="sm:w-48"
            value={searchParams.get("outstanding") ?? ""}
            options={[{ value: "yes", label: "Outstanding" }]}
            onChange={(value) => push({ outstanding: value })}
          />)}

        {fields.includes("reservationStatus") && wrap("reservationStatus", <UrlSelect
            label="All stages"
            width="sm:w-52"
            value={searchParams.get("reservationStatus") ?? ""}
            options={filterOptions(RESERVATION_STAGE_OPTIONS, [], searchParams.get("reservationStatus")).map((value) => ({
              value,
              label: reservationStatusOption(value),
            }))}
            onChange={(value) => push({ reservationStatus: value })}
          />)}

        {/* The "everything" choice reads All, never "AI and Non-AI" (user, 10 Dec 2026). */}
        {fields.includes("origin") && wrap("origin", <UrlSelect
            label="All reservations"
            width="sm:w-52"
            value={searchParams.get("origin") ?? ""}
            options={ORIGIN_FILTERS.map((value) => ({ value, label: ORIGIN_FILTER_LABELS[value] }))}
            onChange={(value) => push({ origin: value })}
          />)}

        {fields.includes("verdict") && verdictOptions && wrap("verdict", <UrlSelect
            label="All verdicts"
            width="sm:w-80"
            value={searchParams.get("verdict") ?? ""}
            options={verdictOptions}
            onChange={(value) => push({ verdict: value })}
          />)}

        {fields.includes("issued") && wrap("issued", <UrlSelect
            label="All issue statuses"
            width="sm:w-40"
            value={searchParams.get("issued") ?? ""}
            options={ISSUED_FILTERS.map((value) => ({ value, label: ISSUED_FILTER_LABELS[value] }))}
            onChange={(value) => push({ issued: value })}
          />)}

        {panel ? (
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={activeCount === 0}
              onClick={clearAll}
              className="order-last shrink-0 grow-0 border-action bg-action/10 font-semibold text-action shadow-sm hover:bg-action/20 hover:text-action"
            >
              <RotateCcw className="size-3.5" />
              Clear filters
            </Button>
            {isPending && (
              <Loader2 className="order-last size-4 shrink-0 animate-spin self-center text-muted-foreground" aria-label="Loading filtered results" />
            )}
          </>
        ) : (
          <ClearFiltersButton activeCount={activeCount} onClear={clearAll} />
        )}
      </Shell>
      </PanelContext.Provider>

      {/* Sized and reserved whether or not it is spinning, so the filter row
          does not jump every time somebody changes a value. */}
      {!panel && (
      <span className="flex size-4 shrink-0 items-center justify-center">
        {isPending && (
          <Loader2
            className="size-4 animate-spin text-muted-foreground"
            aria-label="Loading filtered results"
          />
        )}
      </span>
      )}
    </div>
  )
}

/** Whether the controls are drawn for the panel (32px, "All", a search icon). */
const PanelContext = createContext(false)

/**
 * The Initiative 7 dashboards' filter bar: a bordered, shadowed row of fields, each under its name, the controls
 * 32px high. Written out here rather than imported -- modules do not import each other -- and `min-h-8!`
 * because `.oar-scope` gives every control a 44px floor, which would make this bar taller than the one it copies.
 */
function PanelBar({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-end gap-3 rounded-lg border-2 border-action/40 bg-card p-4 shadow-lg",
        "[&>div]:min-w-[132px] [&>div]:flex-1",
        "[&_[data-slot=filter-label]]:font-semibold [&_[data-slot=filter-label]]:text-foreground",
        "[&_[data-slot=select-trigger]]:min-h-8! [&_[data-slot=select-trigger]]:font-semibold",
        "[&_[data-slot=input]]:min-h-8! [&_[data-slot=input]]:font-semibold",
        "[&_[data-slot=button]]:min-h-8!",
        className
      )}
    >
      {children}
    </div>
  )
}

function FilterField({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <span data-slot="filter-label" className="text-[11px] font-medium tracking-[0.5px] text-muted-foreground uppercase">
        {label}
      </span>
      {children}
    </div>
  )
}

function labelFor(labels: Record<string, string>, value: string): string {
  return labels[value] ?? value
}

function UrlSelect({
  label,
  value,
  options,
  onChange,
  width,
}: {
  label: string
  value: string
  options: { value: string; label: string }[]
  onChange: (value: string) => void
  width: string
}) {
  const labels = Object.fromEntries(options.map((o) => [o.value, o.label]))
  const panel = useContext(PanelContext)
  const allLabel = panel ? "All" : label
  return (
    <div className={cn("relative w-full", !panel && width)}>
      <Select
        value={value || ALL}
        onValueChange={(v) => {
          const next = v ?? ALL
          onChange(next === ALL ? "" : next)
        }}
      >
        <SelectTrigger className={cn(panel ? "h-8" : "h-9", "w-full", value && "pr-12")}>
          <SelectValue placeholder={allLabel}>
            {(v: string) => (v === ALL ? allLabel : labels[v] ?? v)}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>{allLabel}</SelectItem>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {/* A sibling of the trigger, not inside it: a button nested in the
          trigger's button would open the list instead of clearing. */}
      {value && (
        <ClearOne label={labels[value] ?? value} onClear={() => onChange("")} className="right-7" />
      )}
    </div>
  )
}

function ClearOne({
  label,
  onClear,
  className,
}: {
  label: string
  onClear: () => void
  className?: string
}) {
  return (
    <button
      type="button"
      onClick={onClear}
      aria-label={`Clear filter: ${label}`}
      title="Clear this filter"
      className={cn(
        "absolute top-1/2 flex size-5 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50",
        className
      )}
    >
      <X className="size-3.5" />
    </button>
  )
}

const CUSTOM = "custom"

/**
 * Created from / to, with quick picks (10 Dec 2026). The date inputs write
 * the URL when a whole day is picked; a quick pick writes both ends at once.
 * A reversed pair is put right before it is written, so the backend never
 * sees a "from" after the "to".
 */
function CreatedRangeFilter({
  from,
  to,
  onChange,
  label = "Created at",
  quickPicks = true,
}: {
  from: string
  to: string
  onChange: (range: { createdFrom?: string; createdTo?: string }) => void
  /** What the range is of, as its column is headed: "Created at", "Required at", "PR created at"... */
  label?: string
  /** The past-facing quick picks (last 7 days, last year...); off for a range that looks ahead. */
  quickPicks?: boolean
}) {
  const panel = useContext(PanelContext)
  const pick = quickRangeOf({ createdFrom: from || undefined, createdTo: to || undefined })
  const write = (nextFrom: string, nextTo: string) => onChange(createdRangeQuery(nextFrom, nextTo))
  const height = panel ? "h-8 text-sm" : "h-9"
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", !panel && "w-full sm:w-auto")}>
      {!panel && <span className="text-sm text-muted-foreground">{label}</span>}
      <DayInput label={`${label} from`} value={from} max={to} onCommit={(day) => write(day, to)} className={height} />
      <span aria-hidden className="text-muted-foreground">–</span>
      <DayInput label={`${label} to`} value={to} min={from} onCommit={(day) => write(from, day)} className={height} />
      {quickPicks && <Select
        value={pick ?? (from || to ? CUSTOM : ALL)}
        onValueChange={(v) => {
          if (!v || v === CUSTOM) return
          onChange(v === ALL ? { createdFrom: undefined, createdTo: undefined } : quickRange(v as QuickRange))
        }}
      >
        <SelectTrigger aria-label={`${label}: quick pick`} className={cn(height, "w-[8.5rem]")}>
          <SelectValue>
            {(v: string) =>
              v === ALL ? "Any date" : v === CUSTOM ? "Custom" : QUICK_RANGE_LABEL[v as QuickRange] ?? v
            }
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>Any date</SelectItem>
          {QUICK_RANGES.map((value) => (
            <SelectItem key={value} value={value}>
              {QUICK_RANGE_LABEL[value]}
            </SelectItem>
          ))}
          {pick === undefined && (from || to) && <SelectItem value={CUSTOM}>Custom</SelectItem>}
        </SelectContent>
      </Select>}
      {(from || to) && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => onChange({ createdFrom: undefined, createdTo: undefined })}
          aria-label={`Clear the ${label.toLowerCase()} dates`}
          title={`Clear the ${label.toLowerCase()} dates`}
          className="h-8 px-2"
        >
          <X className="size-3.5" />
        </Button>
      )}
    </div>
  )
}

/**
 * One day of the range. Holds its own draft, as `DebouncedInput` does: a date
 * input reports "0002-12-01" while its year is still being typed, and a value
 * read back from the URL would undo the keystroke. Only a whole, plausible day
 * (or a cleared one) is written.
 */
function DayInput({
  label,
  value,
  min,
  max,
  onCommit,
  className,
}: {
  label: string
  value: string
  min?: string
  max?: string
  onCommit: (day: string) => void
  className?: string
}) {
  const [draft, setDraft] = useState(value)
  const [lastValue, setLastValue] = useState(value)
  if (value !== lastValue) {
    setLastValue(value)
    setDraft(value)
  }
  return (
    <Input
      type="date"
      aria-label={label}
      title={label}
      value={draft}
      min={min || undefined}
      max={max || undefined}
      onChange={(event) => {
        const day = event.target.value
        setDraft(day)
        if (day === "" || Number(day.slice(0, 4)) >= 1900) {
          if (day !== value) onCommit(day)
        }
      }}
      className={cn(className, "w-[9.5rem]")}
    />
  )
}

/**
 * A text filter that writes the URL once typing settles.
 *
 * Re-syncs from the prop when the URL changes underneath it — a back button, or
 * another control clearing everything — but never while the user is mid-word,
 * which is what the `document.activeElement` check is for.
 */
function DebouncedInput({
  value,
  onCommit,
  placeholder,
  className,
}: {
  value: string
  onCommit: (value: string) => void
  placeholder: string
  className?: string
}) {
  const panel = useContext(PanelContext)
  const [draft, setDraft] = useState(value)

  // Re-sync when the URL-side value changes underneath us — a back button, or
  // another control clearing everything.
  //
  // Adjusted during render rather than in an effect. This is React's own
  // pattern for "a prop changed and some state should reset with it": setting
  // state while rendering re-runs this component immediately, before anything
  // is painted and before any child renders, so there is no flash of the stale
  // draft and no cascading render. An effect would paint the old value first,
  // and lint rejects it for exactly that reason.
  const [lastValue, setLastValue] = useState(value)
  if (value !== lastValue) {
    setLastValue(value)
    setDraft(value)
  }

  useEffect(() => {
    if (draft === value) return
    const id = setTimeout(() => onCommit(draft.trim()), DEBOUNCE_MS)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft])

  return (
    <div className={cn("relative w-full", !panel && className)}>
      {panel && <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />}
      <Input
        // Code or words of the name (24 Dec 2026): the backend matches both.
        placeholder={placeholder === "Material" ? (panel ? "Search material code or name..." : "Material code or name") : placeholder}
        aria-label={placeholder}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        className={cn(panel ? "h-8 pl-7 text-sm" : "h-9", "w-full", draft && "pr-8")}
      />
      {draft && (
        <ClearOne
          label={draft}
          onClear={() => {
            setDraft("")
            onCommit("")
          }}
          className="right-2"
        />
      )}
    </div>
  )
}
