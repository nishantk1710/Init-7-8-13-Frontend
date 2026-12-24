"use client"

import { useEffect, useState } from "react"
import Link from "next/link"

import { Chip, formatDate, reasonLabel } from "@/components/assistant/request/request-parts"
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { getSession } from "@/lib/api/assistant"
import { isI13Facts, type I13Facts } from "@/lib/api/assistant-facts"
import type { ApiRequest, ApiRequestLine } from "@/lib/api/assistant-requests"
import { requestSavings } from "@/lib/assistant/request/record"
import { sessionDecisionView } from "@/lib/assistant/session-decision"
import { cn } from "@/lib/utils"

/** Rands with cents, as the request screen quotes a cost and a saving. */
const rand = (amount: number) =>
  `R ${amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/**
 * The figures each OAR line's session showed on the day (stock, open PO), for
 * "how it is met". Read from each line's session record, in parallel; a line
 * whose session cannot be read shows its quantities without the split.
 */
function useLineFacts(lines: ApiRequestLine[]): Record<string, I13Facts | null> | null {
  const [facts, setFacts] = useState<Record<string, I13Facts | null> | null>(null)
  const ids = lines.filter((l) => l.flow === "i13" && l.decision === "proceed").map((l) => l.sessionId)
  const key = ids.join(",")
  useEffect(() => {
    let live = true
    Promise.all(
      key
        .split(",")
        .filter(Boolean)
        .map((id) =>
          getSession(id).then(
            (trace) => [id, isI13Facts(trace.assessment) ? trace.assessment : null] as const,
            () => [id, null] as const
          )
        )
    ).then((pairs) => {
      if (live) setFacts(Object.fromEntries(pairs))
    })
    return () => {
      live = false
    }
  }, [key])
  return facts
}

/**
 * A submitted request's lines as one compact table (user review, 24 Dec 2026,
 * "Request B"): per line what was needed, suggested and chosen, how the choice
 * is met ("(Stock a + Open PO b) + New PR c = total"), its new PR cost, the
 * saving, and whether SAP has linked it -- with the totals underneath.
 */
export function RequestLinesTable({ request }: { request: ApiRequest }) {
  const facts = useLineFacts(request.lines)
  const views = request.lines.map((line) => {
    const oar = line.flow === "i13" && line.decision === "proceed"
    return {
      line,
      oar,
      view: oar
        ? sessionDecisionView({ facts: facts?.[line.sessionId] ?? null, saving: line.saving, plannedQuantity: line.plannedQuantity })
        : null,
    }
  })
  const savings = requestSavings(request)
  const newPrTotal = views.reduce((sum, v) => sum + (v.view?.chosen?.newPrCost ?? 0), 0)
  const unpricedPr = views.some((v) => v.oar && v.view?.chosen && v.view.chosen.newPrCost === null)

  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <Table className="min-w-[1080px] text-sm">
        <TableHeader>
          <TableRow>
            <TableHead className="w-16">Line</TableHead>
            <TableHead>Material</TableHead>
            <TableHead className="text-right">Needed</TableHead>
            <TableHead className="text-right">Suggested</TableHead>
            <TableHead>Chosen</TableHead>
            <TableHead>How it is met</TableHead>
            <TableHead className="text-right">New PR cost</TableHead>
            <TableHead className="text-right">Saving</TableHead>
            <TableHead>SAP status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {views.map(({ line, oar, view }) => (
            <TableRow key={line.lineNo} className="align-top">
              <TableCell>
                <Link
                  href={`/assistant/sessions/${line.sessionId}`}
                  className="font-mono font-semibold text-action hover:underline"
                  title="Open this line's session"
                >
                  /{line.lineNo}
                </Link>
              </TableCell>
              <TableCell className="whitespace-normal">
                <span className="block font-semibold text-foreground">
                  {line.materialDescription ?? <span className="font-normal text-muted-foreground italic">No description</span>}
                </span>
                <span className="block font-mono text-xs text-muted-foreground">
                  {line.materialId} · {line.flow === "i13" ? "OAR" : "Repairable"}
                </span>
                {oar && (
                  <span className="block text-xs text-muted-foreground">
                    {formatDate(line.windowStart)} – {formatDate(line.windowEnd)}
                    {line.purpose ? ` · ${line.purpose}` : ""}
                  </span>
                )}
              </TableCell>
              <TableCell className="text-right tabular-nums">{view?.needed ?? "—"}</TableCell>
              <TableCell className="text-right tabular-nums">
                {oar ? (view?.suggested ?? <span className="text-xs text-muted-foreground">None</span>) : "—"}
              </TableCell>
              <TableCell className="whitespace-normal">
                <ChosenCell line={line} chosen={view?.chosen ?? null} />
              </TableCell>
              <TableCell className="whitespace-normal">
                {view?.chosen ? (
                  facts ? (
                    facts[line.sessionId] ? (
                      view.chosen.formula
                    ) : (
                      <span className="text-xs text-muted-foreground">Session figures not available</span>
                    )
                  ) : (
                    <span className="text-xs text-muted-foreground">Loading…</span>
                  )
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </TableCell>
              <TableCell className="text-right font-semibold tabular-nums">
                {view?.chosen && facts?.[line.sessionId]
                  ? view.chosen.newPrCost === null
                    ? <span className="text-xs font-normal text-muted-foreground">No price</span>
                    : rand(view.chosen.newPrCost)
                  : "—"}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {view?.saved && view.saved.units > 0 ? (
                  <span className="font-semibold text-success">
                    {view.saved.value === null ? `${view.saved.units} units` : rand(view.saved.value)}
                  </span>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </TableCell>
              <TableCell className="whitespace-normal">
                {line.linkedReservations.length === 0 ? (
                  <Chip tone="muted">Not linked yet</Chip>
                ) : (
                  <span className="flex flex-col items-start gap-1">
                    {line.linkedReservations.map((link) => (
                      <Chip
                        key={`${link.reservationNumber}-${link.reservationItem}`}
                        tone={link.note ? "warn" : "ready"}
                        title={`SGTXT "${link.sgtxt}"${link.note ? ` · ${link.note}` : ""}`}
                      >
                        SAP {link.reservationNumber}/{link.reservationItem}
                      </Chip>
                    ))}
                  </span>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow className="bg-muted/40 font-semibold">
            <TableCell colSpan={6}>
              Total · {request.lines.length} line{request.lines.length === 1 ? "" : "s"}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {facts && views.some((v) => v.view?.chosen?.newPrCost != null) ? rand(newPrTotal) : "—"}
              {unpricedPr && <span className="block text-xs font-normal text-muted-foreground">Unpriced lines left out</span>}
            </TableCell>
            <TableCell className={cn("text-right tabular-nums", savings.value > 0 && "text-success")}>
              {savings.units > 0 ? (savings.value > 0 ? rand(savings.value) : `${savings.units} units`) : "—"}
            </TableCell>
            <TableCell />
          </TableRow>
        </TableFooter>
      </Table>
    </div>
  )
}

/** The quantity chosen and which choice; a repairable line's decision; a reason when one was given. */
function ChosenCell({ line, chosen }: { line: ApiRequestLine; chosen: ReturnType<typeof sessionDecisionView>["chosen"] }) {
  let main: React.ReactNode
  if (line.flow !== "i13") {
    main = (
      <span className="font-semibold text-foreground">
        {line.decision === "use_existing" ? "Used the existing unit" : "New unit"}
      </span>
    )
  } else if (line.decision === "not_needed") {
    main = <span className="text-muted-foreground">Not needed</span>
  } else if (chosen) {
    main = (
      <span className="flex flex-col">
        <span className="font-semibold text-foreground">{chosen.quantity}</span>
        <span className="text-xs text-muted-foreground">{chosen.label}</span>
      </span>
    )
  } else {
    main = <span className="font-semibold text-foreground">{line.plannedQuantity ?? "—"}</span>
  }
  return (
    <span className="flex flex-col gap-1">
      {main}
      {line.justification && (
        <span className="text-xs text-muted-foreground" title={line.justification.freeText}>
          Reason: {reasonLabel(line.justification.reasonCategory)}
        </span>
      )}
    </span>
  )
}
