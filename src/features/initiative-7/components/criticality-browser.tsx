"use client"

import { useEffect, useState, type ReactNode } from "react"
import {
  AlertOctagon,
  AlertTriangle,
  Archive,
  CheckCircle2,
  Landmark,
  Moon,
  RefreshCw,
  RotateCcw,
  Shield,
  Zap,
} from "lucide-react"

import { EmptyState } from "@/components/shared/empty-state"
import { SkeletonTable } from "@/components/shared/page-skeleton"
import { StickyScrollTable } from "@/components/shared/sticky-scroll-table"
import { TablePagination } from "@/components/shared/table-pagination"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { StatusBadge } from "@/components/shared/status-badge"
import { CLASSIFICATION_LABEL } from "@/lib/api/materials"
import { cn, formatCount, formatQuantity } from "@/lib/utils"
import { PortfolioKpiCard, type Tone } from "@/features/initiative-7/components/inventory-portfolio-kpis"
import { useCriticalityMaterials } from "@/features/initiative-7/hooks/use-criticality-materials"
import { DEFAULT_PAGE_SIZE } from "@/features/initiative-7/services/criticality-api"
import {
  type CriticalityClassification,
  type CriticalityMaterial,
  type CriticalityMaterialsPage,
  type CriticalityTier,
} from "@/features/initiative-7/types/criticality"
import {
  PLANT_OPTIONS,
  SEARCH_DEBOUNCE_MS,
  SHOWN_TIERS,
  TIER_CLASSES,
  TIER_LABEL,
  UNRECOGNISED_CLASSES,
} from "@/features/initiative-7/utils/criticality"

const ALL = "all"

/** The table's columns: material number and description, plant, criticality, classification, stock on hand. */
const CRITICALITY_TABLE_COLUMNS = 6

/** The search box, the plant and criticality filters, the tier counts and the paged table. */
export function CriticalityBrowser() {
  const [input, setInput] = useState("")
  const [search, setSearch] = useState("")
  const [plant, setPlant] = useState<string>(ALL)
  const [tier, setTier] = useState<string>(ALL)
  const [classification, setClassification] = useState<CriticalityClassification | null>(null)
  const [page, setPage] = useState(1)

  // Wait for a pause in typing before asking the backend.
  useEffect(() => {
    const id = setTimeout(() => {
      setSearch((current) => {
        const next = input.trim()
        if (next !== current) setPage(1)
        return next
      })
    }, SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(id)
  }, [input])

  const { data, loading, error, refetch } = useCriticalityMaterials({
    search,
    plant: plant === ALL ? null : plant,
    criticality: tier === ALL ? null : (tier as CriticalityTier),
    classification,
    page,
    pageSize: DEFAULT_PAGE_SIZE,
  })

  const filtered = input !== "" || plant !== ALL || tier !== ALL || classification !== null
  const clear = () => {
    setInput("")
    setSearch("")
    setPlant(ALL)
    setTier(ALL)
    setClassification(null)
    setPage(1)
  }

  const counts = data?.classificationCounts ?? null
  const choices: { value: CriticalityClassification | null; label: string; count?: number }[] = [
    { value: null, label: "All", count: counts?.total },
    { value: "OAR", label: CLASSIFICATION_LABEL.OAR, count: counts?.oar },
    { value: "NON_OAR", label: CLASSIFICATION_LABEL.NON_OAR, count: counts?.nonOar },
  ]

  return (
    <div className="flex flex-col gap-4">
      {/* The same bold bordered, shadowed track as the other pages' filters. */}
      <div className="flex flex-wrap items-center gap-2 rounded-lg border-2 border-action/40 bg-card p-3 shadow-lg">
        <Input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Search material number or description..."
          aria-label="Search material number or description"
          className="h-8 w-full text-sm sm:w-72"
        />
        <Select
          value={plant}
          onValueChange={(v) => {
            setPlant(v ?? ALL)
            setPage(1)
          }}
        >
          <SelectTrigger className="h-8 w-full sm:w-48" aria-label="Plant">
            <SelectValue placeholder="All plants">
              {(v: string) => (v === ALL ? "All plants" : (PLANT_OPTIONS.find((p) => p.value === v)?.label ?? v))}
            </SelectValue>
          </SelectTrigger>
          <SelectContent className="blue-scope">
            <SelectItem value={ALL}>All plants</SelectItem>
            {PLANT_OPTIONS.map((p) => (
              <SelectItem key={p.value} value={p.value}>
                {p.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={tier}
          onValueChange={(v) => {
            setTier(v ?? ALL)
            setPage(1)
          }}
        >
          <SelectTrigger className="h-8 w-full sm:w-44" aria-label="Criticality">
            <SelectValue placeholder="All criticality">
              {(v: string) => (v === ALL ? "All criticality" : TIER_LABEL[v as CriticalityTier])}
            </SelectValue>
          </SelectTrigger>
          <SelectContent className="blue-scope">
            <SelectItem value={ALL}>All criticality</SelectItem>
            {SHOWN_TIERS.map((t) => (
              <SelectItem key={t} value={t}>
                {TIER_LABEL[t]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {/* OAR / Non-OAR by I07's rule; recommendations play no part. */}
        <Select
          value={classification ?? ALL}
          onValueChange={(v) => {
            const next = v ?? ALL
            setClassification(next === ALL ? null : (next as CriticalityClassification))
            setPage(1)
          }}
        >
          <SelectTrigger className="h-8 w-full sm:w-48" aria-label="OAR or Non-OAR">
            <SelectValue placeholder="All">
              {(v: string) => choices.find((c) => (c.value ?? ALL) === v)?.label ?? v}
            </SelectValue>
          </SelectTrigger>
          <SelectContent className="blue-scope">
            {choices.map((choice) => (
              <SelectItem key={choice.label} value={choice.value ?? ALL}>
                <span>{choice.label}</span>
                {choice.count !== undefined && (
                  <span className="ml-auto pl-3 text-xs tabular-nums text-muted-foreground">{formatCount(choice.count)}</span>
                )}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button variant="outline" size="sm" onClick={clear} disabled={!filtered}>
          <RotateCcw className="size-3.5" />
          Clear filters
        </Button>
      </div>

      <TierCards byTier={data?.byTier ?? null} />

      {error ? (
        <EmptyState
          icon={<AlertTriangle className="size-4" />}
          title="Could not load criticality from the backend"
          description={error.message}
          actions={
            <Button size="sm" variant="outline" onClick={refetch}>
              <RefreshCw className="size-3.5" />
              Retry
            </Button>
          }
        />
      ) : !data ? (
        <div role="status" aria-busy="true" aria-label="Loading criticality">
          <SkeletonTable rows={10} columns={CRITICALITY_TABLE_COLUMNS} />
        </div>
      ) : (
        <CriticalityResults data={data} loading={loading} onPageChange={setPage} filtered={filtered} onClear={clear} />
      )}
    </div>
  )
}

export function CriticalityResults({
  data,
  loading,
  onPageChange,
  filtered,
  onClear,
}: {
  data: CriticalityMaterialsPage
  loading: boolean
  onPageChange: (page: number) => void
  filtered: boolean
  onClear: () => void
}) {
  return (
    <>
      {data.items.length === 0 ? (
        <EmptyState
          title="No materials match these filters"
          description={filtered ? "Try a different search, plant or criticality." : undefined}
          actions={
            filtered ? (
              <Button size="sm" variant="outline" onClick={onClear}>
                Clear filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className={cn("rounded-xl border border-border [--frozen-bg:var(--page)]", loading && "opacity-60")}>
            <StickyScrollTable widths={[14, 28, 18, 14, 12, 14]} minWidth={1100} wrapCells>
              <TableHeader>
                <TableRow>
                  <TableHead data-frozen-column>Material Number</TableHead>
                  <TableHead>Material Description</TableHead>
                  <TableHead>Plant</TableHead>
                  <TableHead>Criticality</TableHead>
                  <TableHead>Classification</TableHead>
                  <TableHead className="text-right">Stock on hand</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.items.map((row) => (
                  <MaterialRow key={`${row.material}-${row.plant}`} row={row} />
                ))}
              </TableBody>
            </StickyScrollTable>
          </div>
          <TablePagination
            page={data.page}
            pageSize={data.pageSize}
            total={data.total}
            count={data.items.length}
            noun={data.total === 1 ? "material-plant" : "material-plants"}
            onPageChange={onPageChange}
            loading={loading}
          />
        </>
      )}
    </>
  )
}

function MaterialRow({ row }: { row: CriticalityMaterial }) {
  return (
    <TableRow>
      <TableCell data-frozen-column className="font-medium whitespace-nowrap text-foreground">
        {row.material}
      </TableCell>
      <TableCell>
        {/* The whole description, wrapped onto more lines rather than cut off with "...". */}
        {row.description ? (
          <span className="block break-words whitespace-normal text-foreground">{row.description}</span>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </TableCell>
      <TableCell>
        {row.plantName} ({row.plant})
      </TableCell>
      <TableCell>
        <div className="flex flex-col items-start gap-0.5">
          <TierBadge tier={row.criticality} />
          {row.blankInSap && (
            <span className="text-[11px] text-muted-foreground">Blank in SAP — treated as Normal</span>
          )}
        </div>
      </TableCell>
      <TableCell>
        {row.classification === "OAR" ? (
          <StatusBadge>{CLASSIFICATION_LABEL.OAR}</StatusBadge>
        ) : row.classification === "NON_OAR" ? (
          <StatusBadge className="bg-muted text-muted-foreground">{CLASSIFICATION_LABEL.NON_OAR}</StatusBadge>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </TableCell>
      <TableCell className="text-right tabular-nums">
        {row.stock === null ? (
          <span className="text-muted-foreground">—</span>
        ) : (
          <>
            <span className="font-medium text-foreground">{formatQuantity(row.stock)}</span>
            {row.unit && <span className="ml-1 text-xs text-muted-foreground">{row.unit}</span>}
          </>
        )}
      </TableCell>
    </TableRow>
  )
}

export function TierBadge({ tier }: { tier: CriticalityTier | null }) {
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center rounded-full px-2 text-[11px] font-medium whitespace-nowrap uppercase tracking-[0.5px]",
        tier ? TIER_CLASSES[tier] : UNRECOGNISED_CLASSES
      )}
    >
      {tier ? TIER_LABEL[tier] : "Unrecognised"}
    </span>
  )
}

/** One card per tier in SHOWN_TIERS (all seven tiers). */
const TIER_CARDS: { tier: (typeof SHOWN_TIERS)[number]; tone: Tone; icon: ReactNode }[] = [
  { tier: "CRITICAL", tone: "danger", icon: <AlertOctagon className="size-3.5" /> },
  { tier: "IMPACT", tone: "warning", icon: <Zap className="size-3.5" /> },
  { tier: "INSURANCE", tone: "action", icon: <Shield className="size-3.5" /> },
  { tier: "NORMAL", tone: "success", icon: <CheckCircle2 className="size-3.5" /> },
  { tier: "DORMANT", tone: "info", icon: <Moon className="size-3.5" /> },
  { tier: "CAPITAL", tone: "neutral", icon: <Landmark className="size-3.5" /> },
  { tier: "OBSOLETE", tone: "neutral", icon: <Archive className="size-3.5" /> },
]

/** One card per tier, in the Overview's KPI card style. A tier with no materials shows 0, never a missing card. */
function TierCards({ byTier }: { byTier: CriticalityMaterialsPage["byTier"] | null }) {
  const counts = new Map(byTier?.map(({ criticality, count }) => [criticality, count]))
  return (
    <div className="grid grid-cols-1 gap-3 xs:grid-cols-2 md:grid-cols-4 xl:grid-cols-7" aria-label="Materials per criticality">
      {TIER_CARDS.map(({ tier, tone, icon }) => (
        <PortfolioKpiCard
          key={tier}
          title={TIER_LABEL[tier]}
          icon={icon}
          tone={tone}
          loading={byTier === null}
          value={formatCount(counts.get(tier) ?? 0)}
          suffix="Materials"
          styled
        />
      ))}
    </div>
  )
}
