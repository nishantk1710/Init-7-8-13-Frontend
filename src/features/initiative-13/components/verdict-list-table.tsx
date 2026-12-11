import type { ReactNode } from "react"

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { VerdictSummary } from "@/features/initiative-13/components/reservation-ledger-table"
import { amount, hasSaving, rand, type VerdictEntry } from "@/features/initiative-13/utils/verdict-preview"
import { formatApiDate } from "@/lib/api/format"
import { cn } from "@/lib/utils"

/**
 * The prod Verdict rows behind one Verdict filter: what was reserved, what was
 * on the shelf and on order that day, what therefore had to be bought new,
 * what the assistant would have bought, and the saving with its reason.
 * Shown instead of the ledger rows while a verdict is picked.
 */
export function VerdictListTable({ entries }: { entries: VerdictEntry[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border bg-card">
      <Table className="min-w-[1240px] table-fixed">
        <TableHeader>
          <TableRow>
            <Head className="w-[11%]">Material</Head>
            <Head className="w-[8%]">Reservation</Head>
            <Head className="w-[7%]">Created</Head>
            <Head className="w-[6%] text-right">Reserved</Head>
            <Head
              className="w-[7%] text-right"
              title="Unrestricted stock on the day it was created (MARD-LABST less the movements since), after what earlier reservations of the material raised that day took"
            >
              Stock (day)
            </Head>
            <Head className="w-[6%] text-right" title="Open, dependable PO quantity on the day it was created">
              Open PO (day)
            </Head>
            <Head
              className="w-[6%] text-right"
              title="What the reservation had to buy new: reserved less stock and open PO on the day. 0 = issued from stock, nothing bought"
            >
              Bought (new)
            </Head>
            <Head
              className="w-[6%] text-right"
              title="What the assistant would have had bought that day: its need for the window less stock and open PO"
            >
              AI
            </Head>
            <Head className="w-[6%] text-right" title="Issued against the reservation so far (MSEG 201/261 less reversals)">
              Issued
            </Head>
            <Head className="w-[27%]">Verdict and why</Head>
            <Head
              className="w-[10%] text-right"
              title="(Bought new − the larger of the assistant's quantity and what was used) × MBEW unit price. Red: could have been saved"
            >
              Saving
            </Head>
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
              <TableCell className="text-sm">{formatApiDate(e.raisedOn)}</TableCell>
              <Num value={e.reserved} unit={e.unit} />
              <TableCell className="text-right tabular-nums">
                {e.stockOnDay === null ? <span className="text-muted-foreground">—</span> : amount(e.stockOnDay)}
                {e.claimedSameDay ? (
                  <div className="text-[10px] leading-tight text-muted-foreground">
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
              <TableCell className="whitespace-normal">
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

function Head({ className, title, children }: { className?: string; title?: string; children: ReactNode }) {
  return (
    <TableHead className={cn("whitespace-normal leading-tight", className)} title={title}>
      {title ? (
        <span className="cursor-help underline decoration-muted-foreground/50 decoration-dotted underline-offset-4">
          {children}
        </span>
      ) : (
        children
      )}
    </TableHead>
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
