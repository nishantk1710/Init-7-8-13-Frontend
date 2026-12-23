"use client"

import { useEffect, useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Download, Loader2, Search } from "lucide-react"
import { toast } from "sonner"

import { materialsHref, type MaterialsFilters } from "@/components/materials/materials-params"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { CriticalityTier } from "@/features/initiative-7/types/criticality"
import { SHOWN_TIERS, TIER_LABEL } from "@/features/initiative-7/utils/criticality"
import {
  CLASSIFICATION_LABEL,
  fetchMaterialsWorkbook,
  MOVEMENT_LABEL,
  type MaterialClassification,
  type MaterialCounts,
  type MaterialMovement,
} from "@/lib/api/materials"
import { OAR_MRP_TYPES, PLANNED_MRP_TYPE } from "@/lib/material-scope"
import { sapPlantLabel } from "@/lib/shared-data/sap-plants"
import { cn, formatCount } from "@/lib/utils"

const ALL = "all"
const DEBOUNCE_MS = 400
/**
 * The MRP types always offered: the OAR ones (ND, PD) and the planned one (VB), from the shared scope config, then
 * the other types SAP's plant data holds (checked on non-prod, 23 Dec 2026: VM, V1, VH, NP). A type with no active
 * material at the chosen plants simply reads 0. Any type SAP adds later still shows up, from the backend's counts.
 */
const FIXED_MRP_TYPES: readonly string[] = [...OAR_MRP_TYPES, PLANNED_MRP_TYPE, "VM", "V1", "VH", "NP"]

/** The in-scope plants (the backend's app/shared/plant_scope.py). */
const PLANTS = ["1300", "1500"] as const

/** Focus in the page's action blue rather than the theme's indigo ring, on the search box and the dropdowns. */
const FOCUS_BLUE = "focus-visible:border-action focus-visible:ring-action/30"

/** The open menus in the same blue: their outline, and the highlighted and ticked item. */
const MENU_BLUE = "outline-action/40"
const ITEM_BLUE =
  "focus:bg-action/10 focus:text-action not-data-[variant=destructive]:focus:**:text-action data-selected:text-action"

/** The same action-blue outline the audit trail's Export and Clear filters use. */
const ACTION_BUTTON =
  "h-9 border-action bg-action/10 font-semibold text-action shadow-sm hover:bg-action/20 hover:text-action"

/** One choice of the first dropdown: all, OAR / Non-OAR, or a movement band. */
type KindChoice = {
  value: string
  label: string
  classification?: MaterialClassification
  movement?: MaterialMovement
  count?: number
}

/**
 * Search, then four dropdowns -- All (OAR, Non-OAR, Non / Slow / Fast moving),
 * plant, MRP type and criticality -- and the Excel download.
 *
 * Every control writes the URL and the server re-renders the list for it. The
 * navigation runs in a transition so the current rows stay on screen while the
 * next ones load, with a spinner so it does not look frozen. The search box
 * keeps its own text and writes the URL after a pause in typing.
 */
export function MaterialsFilterBar({
  filters,
  counts,
}: {
  filters: MaterialsFilters
  counts: MaterialCounts | null
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [search, setSearch] = useState(filters.search ?? "")
  const [exporting, setExporting] = useState(false)

  // Changing a filter returns to page 1 -- page 4 of a different list means nothing.
  const go = (next: Partial<MaterialsFilters>) =>
    startTransition(() => router.replace(materialsHref({ ...filters, ...next, page: 1 }), { scroll: false }))

  // Clear filters empties the box and navigates itself; without this the
  // debounce would fire afterwards with the old filters and put them back.
  const skipDebounce = useRef(false)

  useEffect(() => {
    if (skipDebounce.current) {
      skipDebounce.current = false
      return
    }
    const typed = search.trim()
    if (typed === (filters.search ?? "")) return
    const timer = window.setTimeout(() => go({ search: typed || undefined }), DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
    // `go` changes every render; the typed text is what this waits on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search])

  const filtered = Boolean(
    filters.search ||
      filters.plant ||
      filters.classification ||
      filters.mrpType ||
      filters.criticality ||
      filters.movement
  )

  // The MRP types the client asked for are always offered -- the OAR ones and the planned one, from the shared scope
  // config -- so the menu is never empty, even while the counts are on their way. Any other type SAP holds (the
  // counts name them) follows, and so does the chosen one if it has no rows under the other filters. A type's count
  // shows once the backend has sent it.
  const mrpTypeCounts = new Map((counts?.mrpTypes ?? []).map((t) => [t.mrpType, t.count]))
  const mrpTypeNames = [...new Set<string>([...FIXED_MRP_TYPES, ...mrpTypeCounts.keys(), ...(filters.mrpType ? [filters.mrpType] : [])])]
  const mrpTypeChoices = mrpTypeNames.map((mrpType) => ({
    mrpType,
    count: counts ? (mrpTypeCounts.get(mrpType) ?? 0) : undefined,
  }))

  async function handleExport() {
    setExporting(true)
    try {
      const { blob, filename } = await fetchMaterialsWorkbook(filters)
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement("a")
      anchor.href = url
      anchor.download = filename
      anchor.click()
      URL.revokeObjectURL(url)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The workbook could not be downloaded.")
    } finally {
      setExporting(false)
    }
  }

  // Classification and movement share one dropdown, so the page sets one or the other.
  const allKindChoices: KindChoice[] = [
    { value: ALL, label: "All", count: counts?.total },
    { value: "OAR", label: CLASSIFICATION_LABEL.OAR, classification: "OAR", count: counts?.oar },
    { value: "NON_OAR", label: CLASSIFICATION_LABEL.NON_OAR, classification: "NON_OAR", count: counts?.nonOar },
    { value: "NON_MOVING", label: MOVEMENT_LABEL.NON_MOVING, movement: "NON_MOVING", count: counts?.nonMoving },
    { value: "SLOW", label: MOVEMENT_LABEL.SLOW, movement: "SLOW", count: counts?.slow },
    { value: "FAST", label: MOVEMENT_LABEL.FAST, movement: "FAST", count: counts?.fast },
  ]
  // The movement bands load after the list; until they have, those choices would show 0 and filter to nothing.
  const kindChoices = allKindChoices.filter(
    (choice) => !choice.movement || counts?.movementReady !== false || filters.movement === choice.movement
  )
  const kindValue = filters.classification ?? filters.movement ?? ALL
  const kindLabel = kindChoices.find((c) => c.value === kindValue)?.label ?? "All"

  // Every tier is offered (a fixed SAP list), so the menu is never empty while the counts are on their way; a
  // tier's count shows once the backend has sent it, and a tier with no rows under the other filters reads 0.
  const tierCounts = new Map((counts?.criticalities ?? []).map((t) => [t.criticality, t.count]))
  const tierChoices = SHOWN_TIERS.map((criticality) => ({
    criticality,
    count: counts ? (tierCounts.get(criticality) ?? 0) : undefined,
  }))

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg border-2 border-action/40 bg-card p-3 shadow-lg">
      <div className="w-full sm:w-52">
        <Select
          value={kindValue}
          onValueChange={(v) => {
            const choice = kindChoices.find((c) => c.value === (v ?? ALL))
            go({ classification: choice?.classification, movement: choice?.movement })
          }}
        >
          <SelectTrigger className={cn("h-9 w-full", FOCUS_BLUE)} aria-label="OAR, Non-OAR and movement">
            <SelectValue placeholder="All">{() => kindLabel}</SelectValue>
          </SelectTrigger>
          <SelectContent className={MENU_BLUE}>
            {kindChoices.map((choice) => (
              <SelectItem key={choice.value} value={choice.value} className={ITEM_BLUE}>
                <span className="font-medium">{choice.label}</span>
                {choice.count !== undefined && (
                  <span className="ml-auto pl-3 text-xs tabular-nums text-muted-foreground">
                    {formatCount(choice.count)}
                  </span>
                )}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="w-full sm:w-56">
        <Select
          value={filters.plant ?? ALL}
          onValueChange={(v) => {
            const next = v ?? ALL
            go({ plant: next === ALL ? undefined : next })
          }}
        >
          <SelectTrigger className={cn("h-9 w-full", FOCUS_BLUE)} aria-label="Plant">
            <SelectValue placeholder="Plant">
              {(v: string) => (v === ALL ? "Plant" : sapPlantLabel(v))}
            </SelectValue>
          </SelectTrigger>
          <SelectContent className={MENU_BLUE}>
            <SelectItem value={ALL} className={ITEM_BLUE}>
              All plants
            </SelectItem>
            {PLANTS.map((plant) => (
              <SelectItem key={plant} value={plant} className={ITEM_BLUE}>
                {sapPlantLabel(plant)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="w-full sm:w-44">
        <Select
          value={filters.mrpType ?? ALL}
          onValueChange={(v) => {
            const next = v ?? ALL
            go({ mrpType: next === ALL ? undefined : next })
          }}
        >
          <SelectTrigger className={cn("h-9 w-full", FOCUS_BLUE)} aria-label="MRP type">
            <SelectValue placeholder="MRP type">
              {(v: string) => (v === ALL ? "MRP type" : `MRP type ${v}`)}
            </SelectValue>
          </SelectTrigger>
          <SelectContent className={MENU_BLUE}>
            <SelectItem value={ALL} className={ITEM_BLUE}>
              All MRP types
            </SelectItem>
            {mrpTypeChoices.map(({ mrpType, count }) => (
              <SelectItem key={mrpType} value={mrpType} className={ITEM_BLUE}>
                <span className="font-medium">{mrpType}</span>
                {count !== undefined && (
                  <span className="ml-auto pl-3 text-xs tabular-nums text-muted-foreground">{formatCount(count)}</span>
                )}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="w-full sm:w-48">
        <Select
          value={filters.criticality ?? ALL}
          onValueChange={(v) => {
            const next = v ?? ALL
            go({ criticality: next === ALL ? undefined : (next as CriticalityTier) })
          }}
        >
          <SelectTrigger className={cn("h-9 w-full", FOCUS_BLUE)} aria-label="Criticality">
            <SelectValue placeholder="Criticality">
              {(v: string) => (v === ALL ? "Criticality" : TIER_LABEL[v as CriticalityTier])}
            </SelectValue>
          </SelectTrigger>
          <SelectContent className={MENU_BLUE}>
            <SelectItem value={ALL} className={ITEM_BLUE}>
              All criticality
            </SelectItem>
            {tierChoices.map(({ criticality, count }) => (
              <SelectItem key={criticality} value={criticality} className={ITEM_BLUE}>
                <span className="font-medium">{TIER_LABEL[criticality]}</span>
                {count !== undefined && (
                  <span className="ml-auto pl-3 text-xs tabular-nums text-muted-foreground">{formatCount(count)}</span>
                )}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>


      <label className="relative w-full sm:w-72">
        <span className="sr-only">Search materials</span>
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Material number or description"
          className={cn("h-9 pl-8", FOCUS_BLUE)}
        />
      </label>

      {filtered && (
        <Button
          variant="outline"
          size="sm"
          className={ACTION_BUTTON}
          onClick={() => {
            if (search !== "") skipDebounce.current = true
            setSearch("")
            startTransition(() => router.replace(materialsHref({ page: 1 }), { scroll: false }))
          }}
        >
          Clear filters
        </Button>
      )}

      {isPending && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Loading" />}

      <div className="ml-auto flex items-center gap-2">
        <Button variant="outline" size="sm" className={ACTION_BUTTON} onClick={handleExport} disabled={exporting}>
          {exporting ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
          {exporting ? "Preparing Excel…" : "Download Excel"}
        </Button>
      </div>
    </div>
  )
}
