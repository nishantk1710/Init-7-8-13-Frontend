import { StatusBadge } from "@/components/shared/status-badge"
import Link from "next/link"
import { ArrowDown, ArrowUp } from "lucide-react"

import { materialsHref, type MaterialsFilters } from "@/components/materials/materials-params"
import { Bone } from "@/components/shared/page-skeleton"
import { StickyScrollTable } from "@/components/shared/sticky-scroll-table"
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { formatQuantity } from "@/lib/assistant/session-view"
import { TierBadge } from "@/features/initiative-7/components/criticality-browser"
import {
  CLASSIFICATION_LABEL,
  MOVEMENT_LABEL,
  type MaterialMovement,
  type MaterialSort,
  type MaterialStock,
} from "@/lib/api/materials"
import { cn } from "@/lib/utils"
import { sapPlantLabel } from "@/lib/shared-data/sap-plants"

/**
 * A quantity with its unit, or a dash when SAP holds none. Stock on hand shows
 * the unit; the reorder point and maximum stock are counts, so they show none.
 */
function Quantity({ value, unit = null }: { value: string | null; unit?: string | null }) {
  if (value === null) return <span className="text-muted-foreground">—</span>
  return (
    <>
      <span className="font-medium tabular-nums text-foreground">{formatQuantity(value, "0")}</span>
      {unit && <span className="ml-1 text-xs text-muted-foreground">{unit}</span>}
    </>
  )
}

/** Fast is healthy (green), slow is a warning (amber), non-moving is the one to act on (red). */
const MOVEMENT_TONE = { FAST: "success", SLOW: "warning", NON_MOVING: "danger" } as const satisfies Record<
  MaterialMovement,
  "success" | "warning" | "danger"
>

/** A price in rand, to the cent: unit prices run from a few cents up, so no rounding to whole rand. */
function formatPrice(value: string): string {
  const amount = Number(value)
  if (!Number.isFinite(amount)) return value
  return `R ${amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

/**
 * The two arrows beside a numeric column's name, as on the Recommendations page's Value change: down is high to low,
 * up is low to high. A link, not a button, so the server re-renders the list for the new order and the order is in
 * the URL. The active arrow is lit; clicking it again goes back to the plain order. Rows without a value always
 * come last.
 */
function SortArrows({ column, label, filters }: { column: MaterialSort; label: string; filters: MaterialsFilters }) {
  const active = filters.sort === column ? filters.order : undefined
  const arrow = (order: "asc" | "desc") => {
    const on = active === order
    const Icon = order === "desc" ? ArrowDown : ArrowUp
    const words = order === "desc" ? "high to low" : "low to high"
    return (
      <Link
        href={materialsHref({ ...filters, page: 1, ...(on ? { sort: undefined, order: undefined } : { sort: column, order }) })}
        scroll={false}
        title={on ? `Sorted ${label} ${words}. Click to clear the sort` : `Sort ${label} ${words}`}
        aria-label={`Sort ${label} ${words}`}
        aria-pressed={on}
        className={cn("rounded-md p-0.5 hover:bg-muted", on ? "bg-action/15 text-action" : "text-muted-foreground")}
      >
        <Icon className="size-3.5" aria-hidden="true" />
      </Link>
    )
  }
  return (
    <span className="inline-flex items-center gap-0.5">
      {arrow("desc")}
      {arrow("asc")}
    </span>
  )
}

/** A right-aligned numeric header: its name, then the sort arrows. */
function SortableHead({
  column,
  label,
  title,
  filters,
}: {
  column: MaterialSort
  label: string
  title: string
  filters: MaterialsFilters
}) {
  const active = filters.sort === column ? filters.order : undefined
  return (
    <TableHead
      className="text-right"
      title={title}
      aria-sort={active === "desc" ? "descending" : active === "asc" ? "ascending" : "none"}
    >
      <div className="inline-flex items-center justify-end gap-1">
        {label}
        <SortArrows column={column} label={label} filters={filters} />
      </div>
    </TableHead>
  )
}

/** OAR / Non-OAR, then the movement band: "OAR → Non moving". */
function Classification({ row, loading }: { row: MaterialStock; loading: boolean }) {
  const oar = row.classification === "OAR"
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      {oar ? (
        <StatusBadge>{CLASSIFICATION_LABEL.OAR}</StatusBadge>
      ) : (
        <StatusBadge className="bg-muted text-muted-foreground">{CLASSIFICATION_LABEL.NON_OAR}</StatusBadge>
      )}
      {!row.movement && loading && <Bone className="h-5 w-24 animate-pulse rounded-full" />}
      {row.movement && (
        <>
          <span aria-hidden className="text-muted-foreground">
            →
          </span>
          <StatusBadge tone={MOVEMENT_TONE[row.movement]}>{MOVEMENT_LABEL[row.movement]}</StatusBadge>
        </>
      )}
    </span>
  )
}

/**
 * One page of materials: material number, material description, plant, MRP type,
 * criticality, current ROP, max stock, unit price, classification (OAR → movement) and
 * stock on hand.
 */
export function MaterialsTable({
  rows,
  filters,
  extrasLoading = false,
}: {
  rows: MaterialStock[]
  filters: MaterialsFilters
  extrasLoading?: boolean
}) {
  return (
    // No `overflow-hidden` here: it would stop the scrollbar below from sticking to the window's bottom.
    <div className="rounded-xl border border-border bg-card">
      <StickyScrollTable minWidth={1400}>
        <TableHeader>
          <TableRow>
            <TableHead data-frozen-column>Material Number</TableHead>
            <TableHead>Material Description</TableHead>
            <TableHead>Plant</TableHead>
            <TableHead title="The MRP type SAP holds for the material at that plant.">MRP Type</TableHead>
            <TableHead title="The criticality SAP holds for the material at that plant (MARC-MAABC / TMABC). Blank in SAP reads as Normal.">
              Criticality
            </TableHead>
            <SortableHead
              column="reorder_point"
              label="Current ROP"
              title="The reorder point SAP holds for the material at that plant (MARC-MINBE)."
              filters={filters}
            />
            <SortableHead
              column="maximum_stock"
              label="Max Stock"
              title="The maximum stock level SAP holds for the material at that plant (MARC-MABST)."
              filters={filters}
            />
            <SortableHead
              column="unit_price"
              label="Unit Price"
              title="The plant's replacement price per unit in rand, as Initiative 7 values it (SAP MBEW price per price unit). Blank where there is none."
              filters={filters}
            />
            <TableHead
              title="OAR by the same rule as the OAR Utilization pages (the MRP type SAP holds for the material at that plant), everything else Non-OAR; then the movement band of Initiative 13 -- days since the last goods issue."
            >
              Classification
            </TableHead>
            <SortableHead
              column="stock_on_hand"
              label="Stock on hand"
              title="Unrestricted stock (MARD-LABST) added up across the plant's storage locations. 0 when there is none, including a material with no storage location at the plant yet."
              filters={filters}
            />
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={`${row.material}|${row.plant}`}>
              <TableCell data-frozen-column className="font-medium tabular-nums whitespace-nowrap text-foreground">
                {row.material}
              </TableCell>
              <TableCell>
                {row.materialDescription ? (
                  // The whole description at any zoom or window size: it wraps onto more lines instead of being cut
                  // off with "...". The table's cells are nowrap, so this one opts out.
                  <span className="block max-w-[360px] min-w-[200px] break-words whitespace-normal text-foreground">
                    {row.materialDescription}
                  </span>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </TableCell>
              <TableCell className="whitespace-nowrap text-muted-foreground">{sapPlantLabel(row.plant)}</TableCell>
              <TableCell>
                {row.mrpType ? (
                  <StatusBadge className="bg-muted text-foreground">{row.mrpType}</StatusBadge>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </TableCell>
              <TableCell>
                {row.criticality ? (
                  <TierBadge tier={row.criticality} />
                ) : extrasLoading ? (
                  <Bone className="h-5 w-16 animate-pulse rounded-full" />
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </TableCell>
              <TableCell className="text-right whitespace-nowrap">
                <Quantity value={row.reorderPoint} />
              </TableCell>
              <TableCell className="text-right whitespace-nowrap">
                <Quantity value={row.maximumStock} />
              </TableCell>
              <TableCell className="text-right whitespace-nowrap">
                {row.unitPrice !== null ? (
                  <span className="font-medium tabular-nums text-foreground">{formatPrice(row.unitPrice)}</span>
                ) : extrasLoading ? (
                  <Bone className="ml-auto h-4 w-16 animate-pulse" />
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </TableCell>
              <TableCell>
                <Classification row={row} loading={extrasLoading} />
              </TableCell>
              <TableCell className="text-right whitespace-nowrap">
                <Quantity value={row.stockOnHand} unit={row.unit} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </StickyScrollTable>
    </div>
  )
}
