"use client"

import { useEffect, useState } from "react"
import { Loader2, Sparkles, TriangleAlert } from "lucide-react"

import { DetailDrawer } from "@/components/shared/detail-drawer"
import { loadAiOnTheDayDetailAction } from "@/features/initiative-13/ai-on-the-day-actions"
import { DocNo } from "@/features/initiative-13/components/ui/doc-no"
import { StatusPill } from "@/features/initiative-13/components/ui/status-pill"
import {
  cellLine,
  formatFigure,
  formatQty,
  formatSignedQty,
  monthLabel,
  movementLabel,
  movesTotal,
  outcomeExplanation,
  outcomeTone,
  patternLabel,
  patternMethod,
  poStateLabel,
} from "@/features/initiative-13/utils/ai-on-the-day"
import { formatApiDate } from "@/lib/api/format"
import type { AiOnTheDay, AiOnTheDayDetail, ReservationLedgerRow } from "@/lib/api/i13-types"
import { cn, formatMoney } from "@/lib/utils"

/**
 * The "AI on the day" cell: what the assistant would have suggested on the day
 * this Non-AI reservation was raised, against what was reserved. Opens the
 * panel with every figure of that day.
 */
export function AiOnTheDayCell({ row }: { row: ReservationLedgerRow }) {
  const ai = row.aiOnTheDay
  const [open, setOpen] = useState(false)
  if (!ai) {
    return (
      <span
        className="text-[11px] text-muted-foreground"
        title="Made through the assistant, raised before go-live, or not sized yet."
      >
        —
      </span>
    )
  }
  const line = cellLine(ai)
  return (
    <div className="flex flex-col items-start gap-1">
      {line && <span className="text-xs whitespace-nowrap text-foreground tabular-nums">{line}</span>}
      <OutcomePill ai={ai} />
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1 text-[11px] text-action underline-offset-4 hover:underline"
      >
        <Sparkles className="size-3" aria-hidden />
        How?
      </button>
      {open && <AiOnTheDayPanel row={row} ai={ai} open={open} onOpenChange={setOpen} />}
    </div>
  )
}

function OutcomePill({ ai }: { ai: AiOnTheDay }) {
  const saving = ai.outcome === "AI lower" && ai.savingValue !== null && ai.savingValue > 0
  return (
    <StatusPill
      tone={outcomeTone(ai.outcome)}
      title={outcomeExplanation(ai.outcome)}
      className="h-auto py-0.5 leading-tight whitespace-normal"
    >
      {saving ? `Could save ${formatMoney(ai.savingValue as number, ai.currency)}` : ai.outcome}
    </StatusPill>
  )
}

function AiOnTheDayPanel({
  row,
  ai,
  open,
  onOpenChange,
}: {
  row: ReservationLedgerRow
  ai: AiOnTheDay
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [detail, setDetail] = useState<AiOnTheDayDetail | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Mounted only while open (see AiOnTheDayCell), so this loads once per opening.
  useEffect(() => {
    let live = true
    loadAiOnTheDayDetailAction(row.reservationNumber, row.reservationItem).then((result) => {
      if (!live) return
      if (result.ok) setDetail(result.detail)
      else setError(result.message)
    })
    return () => {
      live = false
    }
  }, [row.reservationNumber, row.reservationItem])

  const raised =
    ai.createdOnBasis === "BDTER"
      ? `no raised date in SAP, so sized on its requirement date ${formatApiDate(ai.createdOn)}`
      : `raised ${formatApiDate(ai.createdOn)} (RESB-CRDAT)`
  return (
    <DetailDrawer
      open={open}
      onOpenChange={onOpenChange}
      title="How this was worked out"
      description={`Reservation ${row.reservationNumber}/${row.reservationItem} · ${row.materialDescription ?? row.material} · ${raised}, figures as at the start of that day`}
    >
      {detail === null && error === null && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden /> Loading the working…
        </p>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
      {detail && <Working detail={detail} />}
    </DetailDrawer>
  )
}

function Working({ detail: d }: { detail: AiOnTheDayDetail }) {
  const unit = d.unit ? ` ${d.unit}` : ""
  const changed = movesTotal(d.movesAfter)
  const smooth = d.pattern === "SMOOTH" || d.pattern === "ERRATIC"
  const byIssueMonths = d.pattern === "INTERMITTENT" || d.pattern === "LUMPY"
  return (
    <div className="flex flex-col gap-5 text-sm">
      <Section title="Result">
        <Facts
          rows={[
            ["Reserved (RESB-BDMNG)", `${formatQty(d.reservedQuantity)}${unit}`],
            [
              d.advisory ? "Assistant's guide" : "Assistant would have suggested",
              d.suggested === null ? "Nothing (not enough history)" : `${formatQty(d.suggested)}${unit}`,
            ],
            ["Difference (reserved − suggested)", formatSignedQty(d.difference)],
            ["Outcome", d.outcome],
            [
              "Possible saving",
              d.savingQuantity === null
                ? "None counted"
                : d.savingValue === null
                  ? `${formatQty(d.savingQuantity)}${unit} · ${d.priceNote ?? "No price"}`
                  : `${formatMoney(d.savingValue, d.currency)} (${formatQty(d.savingQuantity)}${unit} at ${formatMoney(d.unitPrice ?? 0, d.currency)} each, I07 MBEW price)`,
            ],
          ]}
        />
        <p className="text-xs text-muted-foreground">{outcomeExplanation(d.outcome)}</p>
        <p className="rounded-md border border-border bg-muted/40 p-3 text-xs leading-relaxed text-foreground">{d.reason}</p>
      </Section>

      <Section
        title={`1 · Use in the 24 months to ${monthLabel(d.historyLastMonth)}`}
        note="Net goods issues per month (MSEG 201/261 less 202/262), the Usage Pattern tab's series. Months with no use count as 0."
      >
        <MonthBars series={d.series} />
        <Facts
          rows={[
            ["Pattern", patternLabel(d.pattern)],
            ["Months with use", `${d.issueMonths} of ${d.series.length}`],
            ["Average a month", formatFigure(d.average)],
            ...(d.adi !== null ? ([["ADI · CV²", `${formatFigure(d.adi)} · ${formatFigure(d.cv2)}`]] as [string, string][]) : []),
            ...(d.ceiling !== null ? ([["One year's use (the cap)", formatQty(d.ceiling)]] as [string, string][]) : []),
          ]}
        />
      </Section>

      <Section
        title="2 · The window"
        note={
          d.windowBasis === "BDTER"
            ? "From the day it was raised to its requirement date (RESB-BDTER), whole months rounded up, 1 to 12."
            : "No requirement date after the day it was raised, so one month."
        }
      >
        <Facts
          rows={[
            ["Window", d.windowMonths === null ? "—" : `${d.windowMonths} month${d.windowMonths === 1 ? "" : "s"}`],
            ["Required by", formatApiDate(d.requirementDate)],
          ]}
        />
      </Section>

      <Section title={`3 · ${patternLabel(d.pattern)}: how much to hold`} note={patternMethod(d.pattern)}>
        {smooth && (
          <Facts
            rows={[
              ["Monthly spread (SD)", formatFigure(d.spread)],
              ["Buffer (z × SD × √window)", `${formatFigure(d.z)} × ${formatFigure(d.spread)} × √${d.windowMonths ?? "—"} = ${formatFigure(d.buffer)}`],
              ["Plan", `${formatFigure(d.average)} × ${d.windowMonths ?? "—"} + ${formatFigure(d.buffer)} ≈ ${formatQty(d.plan)}`],
            ]}
          />
        )}
        {byIssueMonths && (
          <Facts
            rows={[
              ["Chance of use in a month", d.chance === null ? "—" : `${Math.round(d.chance * 100)}%`],
              [`Issue months to plan for (${Math.round(d.serviceLevel * 100)}% level)`, formatQty(d.planMonths)],
              [d.pattern === "LUMPY" ? "Median issue month" : "Average issue month", formatFigure(d.typicalSize)],
              ["Plan", `${formatQty(d.planMonths)} × ${formatFigure(d.typicalSize)} ≈ ${formatQty(d.plan)}`],
            ]}
          />
        )}
        {d.target !== null && (
          <Formula>
            To hold: <b>{formatQty(d.target)}</b>
            {d.capped ? ` (plan ${formatQty(d.plan)} held to one year's use)` : ""}
          </Formula>
        )}
      </Section>

      <Section
        title={`4 · Stock on hand at the start of ${formatApiDate(d.createdOn)}`}
        note="SAP keeps only today's stock, so the day is rebuilt backwards: today's stock, with every movement posted since taken back off."
      >
        <Facts rows={[["Today (MARD-LABST, all storage locations)", formatQty(d.stockToday)]]} />
        {d.movesAfter.length === 0 ? (
          <p className="text-xs text-muted-foreground">No movements since that day: stock was the same as today.</p>
        ) : (
          <MiniTable
            head={["Movement since the day", "Postings", "Changed stock by"]}
            rows={d.movesAfter.map((m) => [movementLabel(m.movementType), String(m.count), formatSignedQty(m.quantity)])}
          />
        )}
        <Formula>
          {formatQty(d.stockToday)} today − ({formatSignedQty(changed)} since) = <b>{formatQty(d.stockOnDay)}</b> on the day
        </Formula>
        {d.stockRebuiltNegative && (
          <Flag>Today&apos;s stock less the movements since came out below 0: a movement is missing from the extract. Stock is taken as 0.</Flag>
        )}
        {d.stockTypeMovesAfter && (
          <Flag>Stock moved between quality inspection / blocked and unrestricted after the day. SAP&apos;s movement lines carry no stock type, so this figure is approximate.</Flag>
        )}
      </Section>

      <Section
        title="5 · Open purchase orders on the day"
        note="PO lines that existed before the day (EKPO creation date, else the later of the order's date EKKO-AEDAT and its requisition's date EBAN-BADAT), ordered less received before the day (EKBE). A line closed since counts only what it went on to receive; contracts and RFQs never count."
      >
        {d.poLines.length === 0 ? (
          <p className="text-xs text-muted-foreground">No purchase order lines for this material at this plant.</p>
        ) : (
          <MiniTable
            head={["PO line", "Created", "Ordered", "Received before", "Counted", ""]}
            rows={d.poLines.map((p) => [
              <DocNo key="po" number={p.poNumber} item={p.poItem} />,
              formatApiDate(p.createdOn),
              formatQty(p.ordered),
              formatQty(p.receivedBefore),
              formatQty(p.counted),
              p.note || poStateLabel(p.state),
            ])}
          />
        )}
        <Formula>
          Open PO on the day = <b>{formatQty(d.openPoOnDay)}</b>
        </Formula>
      </Section>

      <Section title="6 · The suggestion">
        <Formula>
          {formatQty(d.target)} to hold − {formatFigure(d.held)} in stock or on order = <b>{formatQty(d.suggested)}</b>
        </Formula>
        <p className="text-xs text-muted-foreground">
          Sized {formatApiDate(d.computedAt)} · stock and open PO {d.captureKind === "Rebuilt" ? "rebuilt from today's figures" : "captured on the day"}
        </p>
      </Section>
    </div>
  )
}

/** The 24 months as small bars, newest on the right. */
function MonthBars({ series }: { series: { month: string; quantity: number }[] }) {
  const top = Math.max(1, ...series.map((m) => m.quantity))
  return (
    <div className="flex h-16 items-end gap-0.5" aria-label="Net goods issues per month">
      {series.map((m) => (
        <div
          key={m.month}
          title={`${monthLabel(m.month)}: ${formatQty(m.quantity)}`}
          className={cn("flex-1 rounded-sm", m.quantity > 0 ? "bg-action" : "bg-muted")}
          style={{ height: `${m.quantity > 0 ? Math.max(6, (m.quantity / top) * 100) : 4}%` }}
        />
      ))}
    </div>
  )
}

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
      {children}
    </section>
  )
}

function Facts({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 text-xs">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="text-right font-medium text-foreground tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

function MiniTable({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) {
  return (
    <div className="overflow-x-auto rounded-md border border-border">
      <table className="w-full text-xs">
        <thead className="bg-muted/50 text-muted-foreground">
          <tr>
            {head.map((h, i) => (
              <th key={i} className="px-2 py-1 text-left font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((cells, r) => (
            <tr key={r} className="border-t border-border">
              {cells.map((c, i) => (
                <td key={i} className="px-2 py-1 tabular-nums">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Formula({ children }: { children: React.ReactNode }) {
  return <p className="rounded-md bg-muted/40 px-3 py-2 text-xs text-foreground tabular-nums">{children}</p>
}

function Flag({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 text-xs text-caution">
      <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  )
}
