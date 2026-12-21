import { StatusBadge } from "@/components/shared/status-badge"
import { Bone } from "@/components/shared/page-skeleton"
import { StickyScrollTable } from "@/components/shared/sticky-scroll-table"
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { formatQuantity } from "@/lib/assistant/session-view"
import { TierBadge } from "@/features/initiative-7/components/criticality-browser"
import { CLASSIFICATION_LABEL, MOVEMENT_LABEL, type MaterialMovement, type MaterialStock } from "@/lib/api/materials"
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
 * criticality, current ROP, max stock, classification (OAR → movement) and
 * stock on hand.
 */
export function MaterialsTable({ rows, extrasLoading = false }: { rows: MaterialStock[]; extrasLoading?: boolean }) {
  return (
    // No `overflow-hidden` here: it would stop the scrollbar below from sticking to the window's bottom.
    <div className="rounded-xl border border-border bg-card">
      <StickyScrollTable minWidth={1250}>
        <TableHeader>
          <TableRow>
            <TableHead data-frozen-column>Material Number</TableHead>
            <TableHead>Material Description</TableHead>
            <TableHead>Plant</TableHead>
            <TableHead title="The MRP type SAP holds for the material at that plant.">MRP Type</TableHead>
            <TableHead title="The criticality SAP holds for the material at that plant (MARC-MAABC / TMABC). Blank in SAP reads as Normal.">
              Criticality
            </TableHead>
            <TableHead className="text-right" title="The reorder point SAP holds for the material at that plant (MARC-MINBE).">
              Current ROP
            </TableHead>
            <TableHead
              className="text-right"
              title="The maximum stock level SAP holds for the material at that plant (MARC-MABST)."
            >
              Max Stock
            </TableHead>
            <TableHead
              title="OAR by the same rule as the OAR Utilization pages (the MRP type SAP holds for the material at that plant), everything else Non-OAR; then the movement band of Initiative 13 -- days since the last goods issue."
            >
              Classification
            </TableHead>
            <TableHead
              className="text-right"
              title="Unrestricted stock (MARD-LABST) added up across the plant's storage locations. 0 when there is none, including a material with no storage location at the plant yet."
            >
              Stock on hand
            </TableHead>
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
