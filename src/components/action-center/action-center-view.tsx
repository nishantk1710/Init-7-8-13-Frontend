"use client"

import { useMemo, useState, type ReactNode } from "react"
import { CheckCircle2, Clock, RotateCcw, XCircle } from "lucide-react"

import { ConvertToOarRequestsSection } from "@/features/initiative-7/components/convert-to-oar-requests-section"
import { PortfolioKpiCard, type Tone } from "@/features/initiative-7/components/inventory-portfolio-kpis"
import { LiveApprovalsWorkspace } from "@/features/initiative-7/components/live-approvals-workspace"
import { RecommendationTypeToggle } from "@/features/initiative-7/components/recommendation-type-toggle"
import { useLiveApprovalQueue } from "@/features/initiative-7/hooks/use-live-approval-queue"
import { useReverseRequestList } from "@/features/initiative-7/hooks/use-reverse-request-list"
import { initiative7Manifest } from "@/features/initiative-7/manifest"
import {
  emptyCounts,
  recommendationTab,
  requestTab,
  STATUS_TABS,
  type StatusTab,
} from "@/features/initiative-7/utils/action-center-status"
import { formatCount } from "@/lib/utils"

type ActionView = "oar" | "stock_to_oar" | "stock_item"

/** The switch's views, in the Recommendations page's order and words. */
const VIEW_OPTIONS: readonly { value: ActionView; label: string }[] = [
  { value: "oar", label: "OAR to Stock item" },
  { value: "stock_to_oar", label: "Stock item to OAR" },
  { value: "stock_item", label: "Stock item" },
]

const CARDS: { key: StatusTab; title: string; tone: Tone; icon: ReactNode }[] = [
  { key: "pending", title: "Pending", tone: "warning", icon: <Clock className="size-3.5" /> },
  { key: "approved", title: "Approved", tone: "success", icon: <CheckCircle2 className="size-3.5" /> },
  { key: "returned", title: "Returned", tone: "action", icon: <RotateCcw className="size-3.5" /> },
  { key: "rejected", title: "Rejected", tone: "danger", icon: <XCircle className="size-3.5" /> },
]

/**
 * The Action Center lists Inventory Planning only. Top to bottom: the outcome cards (Pending, Approved, Returned,
 * Rejected; a card is also the filter, so picking one shows that outcome), the OAR to Stock item | Stock item to OAR |
 * Stock item switch, and the list for that view and outcome. Repairable Spares has no approval flow and OAR
 * Utilization is answered from its own Procurement Exceptions page, so neither is here.
 *
 * A client component: the page owns the data, so the cards, the switch and the list always agree.
 */
export function ActionCenterView() {
  const [view, setView] = useState<ActionView>("oar")
  const [statusTab, setStatusTab] = useState<StatusTab>("pending")

  const queue = useLiveApprovalQueue()
  // Every status, newest request of each material-plant: a request a planner raised with no formal recommendation
  // behind it is listed too.
  const requests = useReverseRequestList({ pageSize: 200 })

  const viewRecommendations = useMemo(
    () =>
      queue.recommendations.filter((rec) => (view === "oar" ? rec.isOar === true : view === "stock_item" ? rec.isOar !== true : false)),
    [queue.recommendations, view],
  )

  const counts = useMemo(() => {
    const result = emptyCounts()
    if (view === "stock_to_oar") {
      for (const item of requests.data?.items ?? []) result[requestTab(item.status)] += 1
    } else {
      for (const rec of viewRecommendations) result[recommendationTab(rec.status)] += 1
    }
    return result
  }, [view, viewRecommendations, requests.data])

  const loading = view === "stock_to_oar" ? requests.loading && !requests.data : queue.loading
  const error = view === "stock_to_oar" ? (requests.data ? null : requests.error) : queue.error
  const noun = view === "stock_to_oar" ? "Requests" : "Recommendations"

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-3 xs:grid-cols-2 lg:grid-cols-4">
        {CARDS.map((card) => {
          const selected = statusTab === card.key
          return (
            <button
              key={card.key}
              type="button"
              aria-pressed={selected}
              onClick={() => setStatusTab(card.key)}
              className="cursor-pointer rounded-xl text-left focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <PortfolioKpiCard
                title={card.title}
                icon={card.icon}
                tone={card.tone}
                loading={loading}
                value={error ? "Not available" : formatCount(counts[card.key])}
                suffix={error ? undefined : noun}
                styled
              />
            </button>
          )
        })}
      </div>

      <RecommendationTypeToggle value={view} options={VIEW_OPTIONS} onChange={(next) => setView(next as ActionView)} />

      <h2 className="text-base font-semibold text-foreground">
        {initiative7Manifest.name} — {STATUS_TABS.find((tab) => tab.key === statusTab)?.label}
      </h2>

      {view === "stock_to_oar" ? (
        <ConvertToOarRequestsSection
          items={requests.data?.items ?? []}
          statusTab={statusTab}
          loading={loading}
          error={error}
          refetch={requests.refetch}
        />
      ) : (
        <LiveApprovalsWorkspace
          recommendations={viewRecommendations}
          statusTab={statusTab}
          loading={queue.loading}
          error={queue.error}
          refetch={queue.refetch}
        />
      )}
    </div>
  )
}
