import { CRITICALITY_TIERS, type CriticalityTier } from "@/features/initiative-7/types/criticality"
import {
  MATERIAL_CLASSIFICATIONS,
  MATERIAL_MOVEMENTS,
  MATERIAL_SORTS,
  type MaterialClassification,
  type MaterialMovement,
  type MaterialOrder,
  type MaterialSort,
} from "@/lib/api/materials"

/**
 * The Materials page's filters. They live in the URL, like the audit trail's:
 * a filtered list is a link somebody can send, back and forward work, and the
 * page is a server component that reads them.
 */
export interface MaterialsFilters {
  search?: string
  plant?: string
  classification?: MaterialClassification
  /** The MRP type SAP holds at the plant, e.g. VB. */
  mrpType?: string
  criticality?: CriticalityTier
  /** Fast / slow / non moving. Set instead of `classification`: they share one dropdown. */
  movement?: MaterialMovement
  /** The column the list is ordered by, and which way; unset is material then plant. */
  sort?: MaterialSort
  order?: MaterialOrder
  /** 1-based. */
  page: number
}

export type RawParams = Record<string, string | string[] | undefined>

export const MATERIALS_PATH = "/materials"

/** One value, or nothing. A repeated parameter is a malformed link, not a list to guess from. */
function single(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return undefined
  const trimmed = value?.trim()
  return trimmed ? trimmed : undefined
}

/** An MRP type is a short SAP code (two characters in SAP); anything else is dropped. */
const MRP_TYPE = /^[A-Z0-9]{1,4}$/

export function parseMaterialsFilters(raw: RawParams): MaterialsFilters {
  const page = Number.parseInt(single(raw.page) ?? "", 10)
  const classification = MATERIAL_CLASSIFICATIONS.find((c) => c === single(raw.classification))
  const mrpType = single(raw.mrp_type)?.toUpperCase()
  const sort = MATERIAL_SORTS.find((c) => c === single(raw.sort))
  return {
    search: single(raw.search),
    plant: single(raw.plant),
    classification,
    mrpType: mrpType && MRP_TYPE.test(mrpType) ? mrpType : undefined,
    criticality: CRITICALITY_TIERS.find((t) => t === single(raw.criticality)),
    movement: MATERIAL_MOVEMENTS.find((m) => m === single(raw.movement)),
    sort,
    // An order means nothing without a sort; with one it is high to low unless asked otherwise.
    order: sort ? (single(raw.order) === "asc" ? "asc" : "desc") : undefined,
    page: Number.isFinite(page) && page >= 1 ? page : 1,
  }
}

/** The page's URL for these filters; page 1 is left out. */
export function materialsHref(filters: MaterialsFilters): string {
  const params = new URLSearchParams()
  if (filters.search) params.set("search", filters.search)
  if (filters.plant) params.set("plant", filters.plant)
  if (filters.classification) params.set("classification", filters.classification)
  if (filters.mrpType) params.set("mrp_type", filters.mrpType)
  if (filters.criticality) params.set("criticality", filters.criticality)
  if (filters.movement) params.set("movement", filters.movement)
  if (filters.sort) {
    params.set("sort", filters.sort)
    params.set("order", filters.order ?? "desc")
  }
  if (filters.page > 1) params.set("page", String(filters.page))
  const query = params.toString()
  return query ? `${MATERIALS_PATH}?${query}` : MATERIALS_PATH
}
