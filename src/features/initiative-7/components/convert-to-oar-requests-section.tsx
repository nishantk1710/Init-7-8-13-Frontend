// The Action Center's "Stock item to OAR" list: the Convert to OAR requests in the selected outcome tab.
//
// A planner can ask for a material to be converted to OAR (ROP and Max stock set to zero) whether or not the
// pipeline produced a formal recommendation for it. That request walks the same approval chain as a
// recommendation, so it is listed where approvers look, laid out like the OAR to Stock item and Stock item lists:
// the same header (count, criticality filter, sort), the same table, and the approval workflow beside it.

"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { AlertTriangle, RefreshCw } from "lucide-react"
import { ApprovalChainEditToggle } from "@/features/initiative-7/components/approval-chain-edit-toggle"

import { EmptyState } from "@/components/shared/empty-state"
import { MaterialIdentity } from "@/components/shared/material-identity"
import { StatusBadge } from "@/components/shared/status-badge"
import { StickyScrollTable } from "@/components/shared/sticky-scroll-table"
import { Button, buttonVariants } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { mapCriticality, mapStatus } from "@/features/initiative-7/services/i7-api"
import { CRITICALITIES } from "@/features/initiative-7/types/inventory"
import type { ApiDecimalValue, ApiReverseRequestListItem } from "@/features/initiative-7/types/reverse-conversion"
import { requestTab, type StatusTab } from "@/features/initiative-7/utils/action-center-status"
import { convertToOarDecisionHref } from "@/features/initiative-7/utils/recommendation-url-state"
import { toNumber } from "@/lib/api/format"
import { cn, formatMoney } from "@/lib/utils"

const ALL = "all"

const SORT_OPTIONS = [
  { value: "generated", label: "Most recent" },
  { value: "impact", label: "Impact" },
] as const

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

/** The approval chain of the selected request, as the recommendations' side panel shows it. */
function RequestWorkflowSidebar({ item }: { item: ApiReverseRequestListItem | null }) {
  if (!item) {
    return (
      <div className="rounded-xl border border-border bg-card p-4">
        <div className="text-sm font-medium text-foreground">Approval workflow</div>
        <p className="mt-2 text-xs text-muted-foreground">Select a row to see where it sits in the approval chain.</p>
      </div>
    )
  }
  const finished = item.status === "SAP_EXECUTION_PENDING"
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
      <div>
        <div className="text-sm font-medium text-foreground">Approval workflow</div>
        <div className="mt-0.5 text-xs text-muted-foreground">
          {item.material} — {item.description ?? item.material}
        </div>
      </div>
      <ApprovalChainEditToggle route={item.route}>
      {(route) => (
      <ol className="flex flex-col gap-3">
        {route.map((role, index) => {
          const isDone = finished || index < item.chain_index
          const isCurrent = !finished && item.status !== "REJECTED" && role === item.pending_role
          return (
            <li key={role} className="flex items-start gap-2.5">
              <span
                className={cn(
                  "flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-medium",
                  isDone
                    ? "bg-success/15 text-success"
                    : isCurrent
                      ? "bg-warning/15 text-warning"
                      : "bg-muted text-muted-foreground",
                )}
              >
                {index + 1}
              </span>
              <div className="min-w-0">
                <div className="text-[13px] font-medium text-foreground">{role}</div>
                <div
                  className={cn(
                    "text-[11px]",
                    isCurrent ? "text-warning" : isDone ? "text-success" : "text-muted-foreground",
                  )}
                >
                  {isDone ? "Approved" : isCurrent ? "Pending" : "Not yet reached"}
                </div>
              </div>
            </li>
          )
        })}
      </ol>
      )}
      </ApprovalChainEditToggle>
      <Link
        href={convertToOarDecisionHref(item.material, item.plant)}
        className={buttonVariants({ variant: "outline", size: "sm" })}
      >
        Review this item
      </Link>
    </div>
  )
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
  const [criticality, setCriticality] = useState<string>(ALL)
  const [sortBy, setSortBy] = useState<string>("generated")
  const [selectedId, setSelectedId] = useState<number | null>(null)

  const rows = useMemo(() => {
    const scoped = requestsInTab(items, statusTab).filter(
      (item) => criticality === ALL || mapCriticality(item.criticality ?? null) === criticality,
    )
    if (sortBy === "impact") {
      return [...scoped].sort((a, b) => Math.abs(toNumber(b.rop_value) ?? 0) - Math.abs(toNumber(a.rop_value) ?? 0))
    }
    return scoped
  }, [items, statusTab, criticality, sortBy])

  const selected = rows.find((item) => item.id === selectedId) ?? rows[0] ?? null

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

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-2">
        <p className="text-xs text-muted-foreground">
          {rows.length} request{rows.length === 1 ? "" : "s"} — live from the backend approval chain.
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <Select value={criticality} onValueChange={(v) => setCriticality(v ?? ALL)}>
            <SelectTrigger className="h-8 w-full sm:w-40">
              <SelectValue placeholder="All criticalities">
                {(v: string) => (v === ALL ? "All criticalities" : v)}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All criticalities</SelectItem>
              {CRITICALITIES.map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span>Sort by</span>
            <Select value={sortBy} onValueChange={(v) => setSortBy(v ?? "generated")}>
              <SelectTrigger className="h-8 w-32">
                <SelectValue placeholder="Most recent">
                  {(v: string) => SORT_OPTIONS.find((o) => o.value === v)?.label ?? v}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {SORT_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_260px]">
        <div className="min-w-0">
          {rows.length === 0 ? (
            <EmptyState title="Nothing in this queue right now" />
          ) : (
            <div className="rounded-xl border border-border">
              <StickyScrollTable widths={[36, 20, 18, 15, 11]} minWidth={760} wrapCells>
                <TableHeader>
                  <TableRow>
                    <TableHead>Material</TableHead>
                    <TableHead>Change summary</TableHead>
                    <TableHead className="text-right">Impact</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((item) => {
                    const impact = toNumber(item.rop_value)
                    const isSelected = selected?.id === item.id
                    return (
                      <TableRow
                        key={item.id}
                        onClick={() => setSelectedId(item.id)}
                        className={cn("cursor-pointer", isSelected && "bg-success/10 hover:bg-success/15")}
                      >
                        <TableCell>
                          <MaterialIdentity
                            material={{
                              materialId: item.material,
                              materialCode: item.material,
                              description: item.description ?? item.material,
                            }}
                            className="max-w-[210px]"
                          />
                          <div className="mt-1 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                            <StatusBadge tone="default">{mapCriticality(item.criticality ?? null)}</StatusBadge>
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
          <p className="mt-2 text-[11px] text-muted-foreground">
            Live backend data. Review opens the request, where it is approved, sent back, held or rejected.
          </p>
        </div>

        <RequestWorkflowSidebar item={selected} />
      </div>
    </div>
  )
}
