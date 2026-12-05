import { PageHeader } from "@/components/shared/page-header"
import { AdoptionStatusCards } from "@/features/initiative-7/components/adoption-status-cards"
import { AdoptionTrackingWorkspace } from "@/features/initiative-7/components/adoption-tracking-workspace"

export function InventoryAdoptionPage() {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-6">
      <div className="mx-auto flex max-w-7xl flex-col gap-4">
        <PageHeader
          title="Adoption Tracking"
          description="Whether the recommended values were actually changed in SAP"
        />
        <AdoptionStatusCards />
        <AdoptionTrackingWorkspace />
      </div>
    </div>
  )
}
