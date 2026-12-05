import { Suspense } from "react"

import { PageHeader } from "@/components/shared/page-header"
import { GenerateRecommendations } from "@/features/initiative-7/components/generate-recommendations"
import { LastRebuiltBadge } from "@/features/initiative-7/components/last-rebuilt-badge"
import { RecommendationsSkeletonBody } from "@/features/initiative-7/components/skeletons"
import { RecommendationsWorkspace } from "@/features/initiative-7/components/recommendations-workspace"

export function RecommendationsPage() {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-6">
      <div className="mx-auto flex max-w-7xl flex-col gap-4">
        <PageHeader
          title="Recommendations"
          description="ROP, safety-stock and max-stock recommendations across the spares catalog."
          actions={
            <div className="flex flex-wrap items-center justify-end gap-2">
              <LastRebuiltBadge />
              <GenerateRecommendations />
            </div>
          }
        />
        <Suspense fallback={<RecommendationsSkeletonBody />}>
          <RecommendationsWorkspace />
        </Suspense>
      </div>
    </div>
  )
}
