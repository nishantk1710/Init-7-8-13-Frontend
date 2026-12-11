import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table"
import { VerdictSummary } from "@/features/initiative-13/components/reservation-ledger-table"
import { ColumnHead } from "@/features/initiative-13/components/ui/column-head"
import { amount, hasSaving, rand, type VerdictEntry } from "@/features/initiative-13/utils/verdict-preview"
import { formatApiDate } from "@/lib/api/format"

/**
 * The prod Verdict rows behind one Verdict filter: what was reserved, what was
 * on the shelf and on order that day, what therefore had to be bought new,
 * what the assistant would have bought, and the saving with its reason.
 * Shown instead of the ledger rows while a verdict is picked.
 */
export function VerdictListTable({ entries }: { entries: VerdictEntry[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border bg-card">
      <Table className="min-w-[990px] table-fixed">
        <TableHeader>
          <TableRow>
            <ColumnHead source="material" className="whitespace-normal leading-tight w-[12%]">Material</ColumnHead>
            <ColumnHead source="reservation" className="whitespace-normal leading-tight w-[9%]">Reservation</ColumnHead>
            <ColumnHead source="created" className="whitespace-normal leading-tight w-[8%]">Created</ColumnHead>
            <ColumnHead source="reservedQty" className="whitespace-normal leading-tight w-[6%] text-right">Reserved</ColumnHead>
            <ColumnHead source="stockOnDay"
              className="whitespace-normal leading-tight w-[6%] text-right"
              note="Unrestricted stock on the day it was created (MARD-LABST less the movements since), after what earlier reservations of the material raised that day took">Stock that day</ColumnHead>
            <ColumnHead source="openPoOnDay" className="whitespace-normal leading-tight w-[6%] text-right" note="Open, dependable PO quantity on the day it was created">Open PO that day</ColumnHead>
            <ColumnHead source="boughtNew"
              className="whitespace-normal leading-tight w-[6%] text-right"
              note="What the reservation had to buy new: reserved less stock and open PO on the day. 0 = issued from stock, nothing bought">Bought new</ColumnHead>
            <ColumnHead source="aiQuantity"
              className="whitespace-normal leading-tight w-[6%] text-right"
              note="What the assistant would have had bought that day: its need for the window less stock and open PO">AI</ColumnHead>
            <ColumnHead source="issuedOnReservation" className="whitespace-normal leading-tight w-[5%] text-right" note="Issued against the reservation so far (MSEG 201/261 less reversals)">Issued</ColumnHead>
            <ColumnHead source="verdict" className="whitespace-normal leading-tight w-[26%]">Verdict and why</ColumnHead>
            <ColumnHead source="saving"
              className="whitespace-normal leading-tight w-[10%] text-right pr-3"
              note="(Bought new − the larger of the assistant's quantity and what was used) × MBEW unit price. Red: could have been saved">Saving</ColumnHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {entries.map((e) => (
            <TableRow key={`${e.reservation}/${e.item}`} className="align-top">
              <TableCell className="whitespace-normal">
                <div className="text-xs font-medium leading-snug">{e.materialDescription ?? e.material}</div>
                <div className="text-[11px] text-muted-foreground">
                  {e.materialDescription ? `${e.material} · ` : ""}Plant {e.plant}
                </div>
              </TableCell>
              <TableCell>
                <span className="rounded border px-1.5 py-0.5 font-mono text-xs">
                  {e.reservation}/{e.item}
                </span>
              </TableCell>
              <TableCell className="whitespace-nowrap text-xs">{formatApiDate(e.raisedOn)}</TableCell>
              <Num value={e.reserved} unit={e.unit} />
              <TableCell className="text-right tabular-nums">
                {e.stockOnDay === null ? <span className="text-muted-foreground">—</span> : amount(e.stockOnDay)}
                {e.claimedSameDay ? (
                  <div className="whitespace-normal text-[10px] leading-tight text-muted-foreground">
                    after {amount(e.claimedSameDay)} reserved earlier that day
                  </div>
                ) : null}
              </TableCell>
              <Num value={e.openPoOnDay} />
              <TableCell className="text-right tabular-nums font-medium">
                {e.boughtNew === null ? <span className="text-muted-foreground">—</span> : amount(e.boughtNew)}
                {e.boughtNew === 0 && <div className="text-[10px] font-normal text-success">covered</div>}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {e.suggested === null ? <span className="text-muted-foreground">—</span> : amount(e.suggested)}
                {e.pattern && <div className="text-[10px] text-muted-foreground">{e.pattern.toLowerCase()}</div>}
              </TableCell>
              <Num value={e.issued} />
              <TableCell className="whitespace-normal break-words">
                <VerdictSummary entry={e} full />
              </TableCell>
              <TableCell className="text-right">
                {hasSaving(e) ? (
                  <span className="font-semibold text-destructive">
                    {e.savingValue !== null ? rand(e.savingValue) : `${amount(e.savingQty)}, no price`}
                  </span>
                ) : (
                  <span className="text-xs font-medium text-success">No saving</span>
                )}
                {e.unitPrice ? <div className="text-[10px] text-muted-foreground">at {rand(e.unitPrice)}</div> : null}
              </TableCell>
            </TableRow>
          ))}
          {entries.length === 0 && (
            <TableRow>
              <TableCell colSpan={11} className="py-10 text-center text-sm text-muted-foreground">
                No judged reservations match this verdict and these filters.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  )
}

function Num({ value, unit }: { value: number | null; unit?: string | null }) {
  return (
    <TableCell className="text-right tabular-nums">
      {value === null ? (
        <span className="text-muted-foreground">—</span>
      ) : (
        <>
          {amount(value)}
          {unit ? <span className="ml-0.5 text-[10px] text-muted-foreground">{unit}</span> : null}
        </>
      )}
    </TableCell>
  )
}
