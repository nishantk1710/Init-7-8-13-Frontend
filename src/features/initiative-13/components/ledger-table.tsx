"use client"

import { Fragment, useState, type ReactNode } from "react"
import Link from "next/link"
import { TriangleAlert } from "lucide-react"

import { DeliveredOnCell } from "@/features/initiative-13/components/delivered-on-cell"
import {
  deliveryStatusFromProcurement,
  PROCUREMENT_STATUS_LABELS,
  procurementReasonText,
} from "@/features/initiative-13/utils/delivery-status"
import { EmptyState } from "@/components/shared/empty-state"
import { DataTable, RowToggle, FITTED_TABLE } from "@/features/initiative-13/components/ui/data-table"
import { DocNo } from "@/features/initiative-13/components/ui/doc-no"
import { Qty } from "@/features/initiative-13/components/ui/qty"
import { StatusPill } from "@/features/initiative-13/components/ui/status-pill"
import { Stepper } from "@/features/initiative-13/components/ui/stepper-dots"
import {
  DIRECT_PO_EXPLANATION,
  RAISED_BY_RESERVATION_EXPLANATION,
  STOCK_REFILL_EXPLANATION,
} from "@/features/initiative-13/utils/issue-match"
import { isDirectPo, journeySteps, journeyStop, type DisplayTone } from "@/features/initiative-13/utils/oar-display"
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { ColumnHead } from "@/features/initiative-13/components/ui/column-head"
import type { ProcurementStatus, UtilisationLedgerEntry } from "@/lib/api/i13"
import { sapPlantLabel } from "@/lib/shared-data/sap-plants"
import { cn, formatQuantity } from "@/lib/utils"
import { formatApiDate } from "@/lib/api/format"
import { EMPTY_LABEL } from "@/features/initiative-13/utils/empty-labels"
import { sapRequester } from "@/features/initiative-13/utils/sap-requester"

const PROCUREMENT_TONE: Record<ProcurementStatus, DisplayTone> = {
  OPEN: "primary",
  PARTIALLY_RECEIVED: "caution",
  RECEIVED: "healthy",
  CLOSED: "neutral",
  NOT_AN_ORDER: "neutral",
}

/** The Reservations tab, searched for the reservation that raised this line. */
function reservationHref(entry: UtilisationLedgerEntry): string {
  const params = new URLSearchParams({ view: "reservations", reservation: entry.reservationNumber ?? "" })
  return `/oar-utilization/ledger?${params.toString()}`
}

/** The quantity drawn on top of the Received cell; nothing when there is none to show. */
function QuantityLead({ value, unit }: { value: number | null; unit: string | null | undefined }) {
  if (!value) return null
  return <Qty value={value} unit={unit} className="font-semibold text-foreground" />
}

/**
 * Received against ordered -- "0 of 6", "4 of 10" -- when the backend sent the
 * PO line's quantity (EKPO-MENGE). What is still to come on an open line adds
 * up to the assistant's Open PO. A line ordering nothing (a contract) or with
 * no quantity sent falls back to the received quantity alone.
 */
function ReceivedLead({
  received,
  ordered,
  unit,
}: {
  received: number | null
  ordered: number | null
  unit: string | null | undefined
}) {
  if (!ordered) return <QuantityLead value={received} unit={unit} />
  // One unit at the end: "4 of 10 EA" -- both counts are in it.
  return (
    <span className="whitespace-nowrap tabular-nums" title="Received of ordered (EKPO-MENGE)">
      <span className="font-semibold text-foreground">{formatQuantity(received ?? 0)}</span>
      <span className="text-muted-foreground">
        {" "}
        of <Qty value={ordered} unit={unit} />
      </span>
    </span>
  )
}

/**
 * A line is one PO item (or one PR item not yet on a PO), so its documents
 * identify it. Not `ledgerId`: the backend builds that from the PR item alone,
 * and a PR item ordered on several PO lines gives them all the same id.
 */
function rowKey(entry: UtilisationLedgerEntry): string {
  return [entry.poNumber, entry.poItem, entry.prNumber, entry.prItem].map((v) => v ?? "").join("|")
}

function deliveryOf(entry: UtilisationLedgerEntry) {
  return deliveryStatusFromProcurement({
    hasPo: Boolean(entry.poNumber),
    procurementStatus: entry.procurementStatus,
    firstGrDate: entry.firstGrDate,
    latestGrDate: entry.latestGrDate,
    expectedDeliveryDate: entry.expectedDeliveryDate,
  })
}

/** The steps up to goods receipt at full size, and where the line stops if it has not been received. */
function DocumentChainDetail({ entry }: { entry: UtilisationLedgerEntry }) {
  const steps = journeySteps(entry)
  const stop = journeyStop(steps)
  return (
    <div className="flex flex-col gap-4">
      <Stepper steps={steps} />
      <p className="text-sm text-muted-foreground">
        {entry.reservationNumber ? (
          <>
            {RAISED_BY_RESERVATION_EXPLANATION}{" "}
            <Link href={reservationHref(entry)} className="font-medium text-action underline-offset-2 hover:underline">
              Open reservation {entry.reservationNumber}
              {entry.reservationItem ? `/${entry.reservationItem}` : ""}
            </Link>
          </>
        ) : isDirectPo(entry) ? (
          `${DIRECT_PO_EXPLANATION} ${STOCK_REFILL_EXPLANATION}`
        ) : (
          STOCK_REFILL_EXPLANATION
        )}
      </p>
      {stop && (
        <p className="flex items-start gap-2 rounded-lg bg-warning/15 px-3 py-2 text-sm text-warning">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>
            {stop.after ? (
              <>
                Stops at <span className="font-semibold">{stop.after.label}</span>
              </>
            ) : (
              <>Nothing linked yet</>
            )}{" "}
            — next is <span className="font-semibold">{stop.next.label}</span>: {stop.next.detail.toLowerCase()}.
          </span>
        </p>
      )}
    </div>
  )
}

/**
 * The utilisation ledger table.
 *
 * Each line runs PR -> PO -> goods receipt: what SAP records against a PO
 * line. Goods issues are recorded against reservations, so they are on the
 * Reservations tab, not here.
 *
 * Renders one page of lines it is handed. Every filter -- plant, material and
 * the two statuses (procurement, delivery) -- is a URL
 * parameter the backend applies over the whole ledger, and the page owns the
 * pager. The status filters used to run here, over the first 1,000 lines the
 * page had loaded, so a filtered view silently missed every match past them.
 */
export function UtilizationLedgerTable({
  entries,
}: {
  entries: UtilisationLedgerEntry[]
}) {
  const [expandedId, setExpandedId] = useState<string | null>(null)
  if (entries.length === 0) {
    return (
      <EmptyState
        title="No utilization records found."
        description="No lines match these filters. Try clearing some of them."
      />
    )
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Details, Material, PO / PR, PR created at, PR created by, PO created
          at, Received, Procurement. The two PR columns joined on 8 Dec 2026;
          PO created at on 24 Dec 2026, with its own filter. */}
      <DataTable className={FITTED_TABLE} widths={[6, 20, 15, 10, 11, 10, 15, 13]} minWidth={960}>
        <TableHeader>
          <TableRow>
            <TableHead className="w-12">
              <span className="sr-only">Details</span>
            </TableHead>
            <ColumnHead source="material">Material</ColumnHead>
            <ColumnHead source="poPr">PO / PR</ColumnHead>
            <ColumnHead source="prCreatedOn">PR created at</ColumnHead>
            <ColumnHead source="prCreatedBy">PR created by</ColumnHead>
            <ColumnHead source="poCreatedOn">PO created at</ColumnHead>
            <ColumnHead source="received" note="Quantity received, with the goods-receipt date (EKBE-BUDAT) underneath">Received</ColumnHead>
            <ColumnHead source="procurement">Procurement</ColumnHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {entries.map((entry) => {
            const key = rowKey(entry)
            const isExpanded = expandedId === key
            return (
              <Fragment key={key}>
                <TableRow
                  className="cursor-pointer"
                  onClick={() => setExpandedId(isExpanded ? null : key)}
                >
                  <TableCell className="px-1">
                    <RowToggle
                      expanded={isExpanded}
                      onToggle={() => setExpandedId(isExpanded ? null : key)}
                      label={`ledger line ${entry.material}${entry.poNumber ? ` PO ${entry.poNumber}` : entry.prNumber ? ` PR ${entry.prNumber}` : ""}`}
                    />
                  </TableCell>
                  <TableCell className="text-foreground">
                    <div className="flex max-w-[200px] flex-col gap-0.5">
                      {entry.materialDescription ? (
                        <>
                          <span className="truncate font-medium" title={entry.materialDescription}>
                            {entry.materialDescription}
                          </span>
                          <span className="text-[11px] text-muted-foreground">{entry.material}</span>
                        </>
                      ) : (
                        <span className="font-medium">{entry.material}</span>
                      )}
                      <span className="text-[11px] whitespace-nowrap text-muted-foreground">
                        {sapPlantLabel(entry.plant)}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell>
                    {/* Each number led by its type (user, 9 Dec 2026): the
                        column holds both, so a bare number was ambiguous. */}
                    <div className="flex flex-col items-start gap-1">
                      {entry.poNumber ? (
                        <DocLabel kind="PO">
                          <DocNo number={entry.poNumber} item={entry.poItem} />
                        </DocLabel>
                      ) : (
                        <span className="text-xs text-muted-foreground">No PO yet</span>
                      )}
                      {entry.prNumber && (
                        <DocLabel kind="PR">
                          <DocNo number={entry.prNumber} item={entry.prItem} />
                        </DocLabel>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    <PrFact
                      hasPr={Boolean(entry.prNumber)}
                      directPo={isDirectPo(entry)}
                      value={entry.prCreatedOn ? formatApiDate(entry.prCreatedOn) : null}
                      title="When the purchase requisition was raised (EBAN-BADAT)"
                    />
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    {/* The name from SAP's user master with the ERNAM code
                        beneath, as Created by on the Reservations tab (8 Dec
                        2026); the code alone where SAP names no such user. */}
                    <PrCreatorCell entry={entry} />
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    {entry.poCreatedOn ? (
                      <span className="text-sm text-foreground" title="When the purchase order was created (EKKO-AEDAT)">
                        {formatApiDate(entry.poCreatedOn)}
                      </span>
                    ) : (
                      <span className="text-[11px] text-muted-foreground">{entry.poNumber ? "Not recorded" : "No PO yet"}</span>
                    )}
                  </TableCell>
                  {/* The quantity sits on top only when something arrived:
                      underneath, the date cell already says "No PO yet" or
                      "Not delivered" -- a label where the backend recorded
                      nothing, never a bare zero. Once the ordered quantity is
                      known, "0 of 6" says how much is still to come. */}
                  <DeliveredOnCell
                    status={deliveryOf(entry)}
                    receivedQuantity={entry.receivedQuantity}
                    unit={entry.unit}
                    lead={<ReceivedLead received={entry.receivedQuantity} ordered={entry.orderedQuantity} unit={entry.unit} />}
                    statusShownBeside
                  />
                  <TableCell>
                    <div className="flex flex-col items-start gap-1">
                      <StatusPill tone={PROCUREMENT_TONE[entry.procurementStatus]} className="h-auto py-0.5 leading-tight whitespace-normal">
                        {PROCUREMENT_STATUS_LABELS[entry.procurementStatus]}
                      </StatusPill>
                      {/* The exact SAP fact behind Not an order / Closed in SAP (24 Dec 2026). */}
                      {procurementReasonText(entry) && (
                        <span className="text-xs leading-snug text-muted-foreground">{procurementReasonText(entry)}</span>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
                <TableRow className="hover:bg-transparent">
                  <TableCell className="p-0" />
                  <TableCell colSpan={7} className="p-0">
                    <div
                      className={cn(
                        "grid transition-[grid-template-rows] duration-300 ease-out",
                        isExpanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
                      )}
                    >
                      <div className="min-h-0 overflow-hidden">
                        <div className="bg-muted/40 px-4 py-5">
                          {/* Rendered from the row we already have.
                              This used to call GET /i13/ledger/{id} on
                              every expansion -- which returns the SAME
                              model this list response already contained,
                              and rebuilds the entire unfiltered ledger
                              server-side to linear-scan for one row. A
                              request per click, for data in hand. */}
                          {isExpanded && <DocumentChainDetail entry={entry} />}
                        </div>
                      </div>
                    </div>
                  </TableCell>
                </TableRow>
              </Fragment>
            )
          })}
        </TableBody>
      </DataTable>
    </div>
  )
}

/** A document number led by its type, PO or PR, in the same weight for both. */
function DocLabel({ kind, children }: { kind: "PO" | "PR"; children: ReactNode }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="w-6 text-[11px] font-semibold text-muted-foreground">{kind}</span>
      {children}
    </span>
  )
}

/**
 * A PR fact on a procurement line (8 Dec 2026): the value, or why there is
 * none -- "No PR" on a line no requisition is behind, "Not recorded" where
 * the PR has no value for it.
 */
function PrCreatorCell({ entry }: { entry: UtilisationLedgerEntry }) {
  const user = entry.prNumber ? sapRequester({ createdBy: entry.prCreatedBy, createdByName: entry.prCreatedByName }) : null
  if (!user) {
    return <PrFact hasPr={Boolean(entry.prNumber)} directPo={isDirectPo(entry)} value={null} title="" />
  }
  return (
    <span
      className="flex flex-col gap-0.5"
      title="The SAP user who keyed the requisition in (EBAN-ERNAM), named from SAP's user master. Not necessarily who wanted the part."
    >
      <span className="text-[13px] [overflow-wrap:anywhere]">{user.name}</span>
      {user.sapId ? <span className="font-mono text-[11px] text-muted-foreground">{user.sapId}</span> : null}
    </span>
  )
}

function PrFact({
  hasPr,
  directPo = false,
  value,
  title,
  mono = false,
}: {
  hasPr: boolean
  /** Ordered by a PO alone: "Direct PO" rather than "No PR" (8 Dec 2026). */
  directPo?: boolean
  value: string | null
  title: string
  mono?: boolean
}) {
  if (!hasPr && directPo) {
    return (
      <span className="text-xs text-muted-foreground" title={DIRECT_PO_EXPLANATION}>
        Direct PO
      </span>
    )
  }
  if (!hasPr) {
    return (
      <span className="text-xs text-muted-foreground" title={EMPTY_LABEL.noPr.title}>
        {EMPTY_LABEL.noPr.label}
      </span>
    )
  }
  if (!value) {
    return (
      <span className="text-xs text-muted-foreground" title={EMPTY_LABEL.notRecorded.title}>
        {EMPTY_LABEL.notRecorded.label}
      </span>
    )
  }
  return (
    <span className={cn("text-[13px] [overflow-wrap:anywhere]", mono && "font-mono text-[12px]")} title={title}>
      {value}
    </span>
  )
}
