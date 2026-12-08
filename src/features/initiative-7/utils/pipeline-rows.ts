// The Pipeline table's rows: the OAR and Stock item recommendations and the Convert to OAR requests in one list.
//
// Both walk the same approval chain, and the Pipeline's question is the same for each -- where is it waiting, and on
// whom -- so they share one table. Each row says its type in the Recommendations page's words. Pure, so it is tested
// without rendering.

import type { RiskLevel } from "@/components/shared/risk-badge"
import type { MaterialReference } from "@/lib/domain/contracts"
import type { Recommendation } from "@/features/initiative-7/types/inventory"
import type { ApiReverseRequestListItem } from "@/features/initiative-7/types/reverse-conversion"
import { requestProgress } from "@/features/initiative-7/utils/reverse-request-state"
import { convertToOarDecisionHref } from "@/features/initiative-7/utils/recommendation-url-state"

/** The three types, in the Recommendations page's order and words. */
export const PIPELINE_TYPES = ["OAR to Stock item", "Stock item to OAR", "Stock item"] as const

export type PipelineType = (typeof PIPELINE_TYPES)[number]

export interface PipelineRow {
  /** Unique across both kinds: a recommendation and a request can share a material. */
  key: string
  type: PipelineType
  /** Where the row opens: the recommendation's detail, or the Convert to OAR decision page. */
  href: string
  material: MaterialReference
  /** The backend's lifecycle status (PENDING_APPROVAL, SENT_BACK, ...), the same names for both kinds. */
  rawStatus: string
  /** A request carries no model output, so no risk. */
  risk: RiskLevel | null
  pendingRole: string | null
  /** Approval steps done, of the chain's length (0 when the chain is not known). */
  done: number
  of: number
  /** The last status change: what Waiting and Health are measured from. */
  updatedAt: string
  /** The Submitted column. */
  submittedAt: string
}

/**
 * A recommendation's type, by the rule Adoption Tracking uses: one on an OAR material proposes its conversion to
 * Min-Max (OAR to Stock item); every other one changes a stock item's parameters.
 */
export function recommendationType(rec: Pick<Recommendation, "isOar">): PipelineType {
  return rec.isOar ? "OAR to Stock item" : "Stock item"
}

export function fromRecommendation(rec: Recommendation, rawStatus: string): PipelineRow {
  const of = rec.routeLength ?? 0
  return {
    key: `rec-${rec.id}`,
    type: recommendationType(rec),
    href: `/inventory-planning/recommendations/${rec.id}`,
    material: rec.material,
    rawStatus,
    risk: rec.risk,
    pendingRole: rec.pendingRole ?? null,
    done: rec.chainIndex !== undefined ? Math.min(rec.chainIndex, of) : 0,
    of,
    updatedAt: rec.updatedAt ?? rec.generatedAt,
    submittedAt: rec.updatedAt ?? rec.generatedAt,
  }
}

export function fromRequest(request: ApiReverseRequestListItem): PipelineRow {
  const { done, of } = requestProgress(request)
  return {
    key: `request-${request.id}`,
    type: "Stock item to OAR",
    href: convertToOarDecisionHref(request.material, request.plant),
    material: {
      materialId: request.material,
      materialCode: request.material,
      description: request.description ?? request.material,
    },
    rawStatus: request.status,
    risk: null,
    pendingRole: request.pending_role,
    done,
    of,
    updatedAt: request.updated_at,
    submittedAt: request.submitted_at,
  }
}

/** Longest waiting first -- the oldest last status change -- so what is stuck rises to the top whatever its type. */
export function byLongestWaiting(a: PipelineRow, b: PipelineRow): number {
  return Date.parse(a.updatedAt) - Date.parse(b.updatedAt) || a.key.localeCompare(b.key)
}

/** Whether a row matches the search box: material number or description, case-insensitive. */
export function matchesSearch(row: PipelineRow, search: string): boolean {
  const term = search.trim().toLowerCase()
  if (!term) return true
  return `${row.material.materialId} ${row.material.description}`.toLowerCase().includes(term)
}
