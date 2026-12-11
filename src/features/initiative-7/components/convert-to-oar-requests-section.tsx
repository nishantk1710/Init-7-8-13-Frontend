// The Action Center's "Stock item to OAR" table: the Convert to OAR requests in the selected outcome tab.
//
// A planner can ask for a material to be converted to OAR (ROP and Max stock set to zero) whether or not the
// pipeline produced a formal recommendation for it. That request walks the same approval chain as a
// recommendation, so it is listed where approvers look. It has no ROP / Max change columns, so it gets a table
// of its own rather than rows in the recommendations table.

"use client"

import Link from "next/link"
import { AlertTriangle, RefreshCw } from "lucide-react"

import { EmptyState } from "@/components/shared/empty-state"
import { StatusBadge } from "@/components/shared/status-badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { StickyScrollTable } from "@/components/shared/sticky-scroll-table"
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { ApiDecimalValue, ApiReverseRequestListItem } from "@/features/initiative-7/types/reverse-conversion"
import { requestTab, type StatusTab } from "@/features/initiative-7/utils/action-center-status"
import { mapStatus } from "@/features/initiative-7/services/i7-api"
import { convertToOarDecisionHref } from "@/features/initiative-7/utils/recommendation-url-state"
import { toNumber } from "@/lib/api/format"
import { cn, formatMoney } from "@/lib/utils"

/** The requests in one outcome tab, newest update first. */
export function requestsInTab(items: ApiReverseRequestListItem[], tab: StatusTab): ApiReverseRequestListItem[] {
  return items
    .filter((item) => requestTab(item.status) === tab)
    .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
}

/** What approving the request would do: the reorder point and the maximum stock both go to zero. */
function ChangeSummary({ rop, max }: { rop?: ApiDecimalValue; max?: ApiDecimalValue }) {
  const figure = (value: ApiDecimalValue | undefined) => {
    const n = toNumber(value)
    return n === undefined ? "—" : n.toLocaleString("en-US", { maximumFractionDigits: 3 })
  }
  return (
    <div className="flex flex-col gap-0.5 text-[11px] tabular-nums text-muted-foreground">
      <span>
        ROP {figure(rop)} → <span className="font-medium text-foreground">0</span>
      </span>
      <span>
        Max {figure(max)} → <span className="font-medium text-foreground">0</span>
      </span>
    </div>
  )
}

/** "Waiting on Inventory Controller" / "Returned to the planner" / "On hold". */
function waitingOn(item: ApiReverseRequestListItem): string {
  if (item.status === "SENT_BACK") return "Returned to the planner"
  if (item.status === "HELD") return item.pending_role ? `On hold at ${item.pending_role}` : "On hold"
  return item.pending_role ? `Waiting on ${item.pending_role}` : "Waiting for approval"
}

export function ConvertToOarRequestsSection({
  items,
  statusTab,
  loading,
  error,
  refetch,
}: {
  items: ApiReverseRequestListItem[]
  statusTab: StatusTab
  loading: boolean
  error: Error | null
  refetch: () => void
}) {
  if (loading) return <Skeleton className="h-32 w-full" />

  if (error) {
    return (
      <EmptyState
        icon={<AlertTriangle className="size-4" />}
        title="Could not load the Convert to OAR requests from the backend"
        description={error.message}
        actions={
          <Button size="sm" variant="outline" onClick={refetch}>
            <RefreshCw className="size-3.5" />
            Retry
          </Button>
        }
      />
    )
  }

  const rows = requestsInTab(items, statusTab)

  return (
    <section className="flex flex-col gap-3">
      <p className="border-b border-border pb-2 text-xs text-muted-foreground">
        {rows.length} request{rows.length === 1 ? "" : "s"} — live from the backend approval chain.
      </p>

      {rows.length === 0 ? (
        <EmptyState title="Nothing in this queue right now" />
      ) : (
        <div className="rounded-xl border border-border">
          <StickyScrollTable widths={[32, 17, 15, 12, 13, 11]} minWidth={760} wrapCells>
            <TableHeader>
              <TableRow>
                <TableHead>Material</TableHead>
                <TableHead>Change summary</TableHead>
                <TableHead className="text-right">Impact</TableHead>
                <TableHead>Risk</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((item) => {
                const impact = toNumber(item.rop_value)
                return (
                  <TableRow key={item.id}>
                    <TableCell>
                      <div
                        className="max-w-[210px] truncate text-sm font-medium text-foreground"
                        title={item.description ?? item.material}
                      >
                        {item.description ?? item.material}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {item.material} · plant {item.plant}
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                        {item.criticality && <StatusBadge tone="default">{item.criticality}</StatusBadge>}
                        <span>{waitingOn(item)}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <ChangeSummary rop={item.current_rop} max={item.current_max_stock} />
                    </TableCell>
                    <TableCell
                      className={cn(
                        "text-right font-medium whitespace-nowrap tabular-nums",
                        impact === undefined ? "text-muted-foreground" : "text-success",
                      )}
                    >
                      {/* Setting the reorder point to zero releases the capital it held: a minus, as on the
                          recommendations. Not available when the price is missing or not counted in rand. */}
                      {impact === undefined ? (
                        "Not available"
                      ) : (
                        <>
                          −{formatMoney(Math.abs(impact), "ZAR")}
                          <div className="text-[11px] font-normal text-muted-foreground">released on conversion</div>
                        </>
                      )}
                    </TableCell>
                    <TableCell>
                      {/* A request carries no model output, so no risk (the Pipeline shows the same dash). */}
                      <span className="text-muted-foreground">—</span>
                    </TableCell>
                    <TableCell>
                      {/* The same words and look as a recommendation's status: In Approval, Returned, Approved, Rejected. */}
                      <StatusBadge tone="default">{mapStatus(item.status)}</StatusBadge>
                    </TableCell>
                    <TableCell>
                      <Link
                        href={convertToOarDecisionHref(item.material, item.plant)}
                        className={cn(buttonVariants({ size: "xs" }), "bg-success text-white hover:bg-success/90")}
                      >
                        Review
                      </Link>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </StickyScrollTable>
        </div>
      )}
      <p className="text-[11px] text-muted-foreground">
        Review opens the request, where it is approved, sent back, held or rejected. Nothing is written to SAP.
      </p>
    </section>
  )
}
