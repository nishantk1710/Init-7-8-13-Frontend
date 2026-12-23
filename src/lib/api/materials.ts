import { CRITICALITY_TIERS, type CriticalityTier } from "@/features/initiative-7/types/criticality"
import { apiFetch, apiFetchBlob, apiFetchList } from "@/lib/api/client"

/**
 * More -> Materials: every active material and plant with its stock on hand
 * (`GET /materials`). The backend owns the rule -- MARC rows at the in-scope
 * plants, without MARC-LVORM or MARA-LVORM, stock = MARD-LABST summed over
 * storage locations -- see the backend's `app/shared/materials_list.py`.
 */

export type MaterialClassification = "OAR" | "NON_OAR"

export const MATERIAL_CLASSIFICATIONS: readonly MaterialClassification[] = ["OAR", "NON_OAR"]

/** Initiative 13's aging band: days since the last goods issue. */
export type MaterialMovement = "FAST" | "SLOW" | "NON_MOVING"

export const MATERIAL_MOVEMENTS: readonly MaterialMovement[] = ["NON_MOVING", "SLOW", "FAST"]

export const MOVEMENT_LABEL: Record<MaterialMovement, string> = {
  FAST: "Fast moving",
  SLOW: "Slow moving",
  NON_MOVING: "Non-moving",
}

/** The numeric columns the list can be ordered by (the backend's `sort`). */
export type MaterialSort = "unit_price" | "reorder_point" | "maximum_stock" | "stock_on_hand"

export const MATERIAL_SORTS: readonly MaterialSort[] = ["unit_price", "reorder_point", "maximum_stock", "stock_on_hand"]

export type MaterialOrder = "asc" | "desc"

export const CLASSIFICATION_LABEL: Record<MaterialClassification, string> = {
  OAR: "OAR",
  NON_OAR: "Non-OAR",
}

export interface MaterialStock {
  material: string
  materialDescription: string | null
  plant: string
  classification: MaterialClassification
  /** As the backend sent it: a decimal string, never rounded through a float on the way. */
  stockOnHand: string
  unit: string | null
  /** The MRP type SAP holds at the plant; null when it has none. */
  mrpType: string | null
  /** MARC-MINBE, the current reorder point, as a decimal string; null when not maintained. */
  reorderPoint: string | null
  /** MARC-MABST, the maximum stock level, as a decimal string; null when not maintained. */
  maximumStock: string | null
  /** The criticality tier SAP holds on MARC (MAABC / TMABC); null when there is none. */
  criticality: CriticalityTier | null
  /** Fast / slow / non moving; null when the backend could not read the movement history. */
  movement: MaterialMovement | null
  /** Replacement price per unit in ZAR, as Initiative 7 stages it (decimal string); null when there is none. */
  unitPrice: string | null
}

export interface MaterialCounts {
  total: number
  oar: number
  nonOar: number
  /** False while the backend is still reading the goods-movement history: no movement bands (and no counts) yet. */
  movementReady: boolean
  /** Rows per movement band, for the Fast / Slow / Non moving choices. */
  fast: number
  slow: number
  nonMoving: number
  /** Rows per criticality tier, under every filter but the criticality. */
  criticalities: { criticality: CriticalityTier; count: number }[]
  /** Rows per MRP type, in MRP type order, under every filter but the MRP type. */
  mrpTypes: { mrpType: string; count: number }[]
  /** When the backend read MARC/MARD/MARA for the list it is serving (ISO). */
  loadedAt: string | null
}

export interface MaterialFilterParams {
  search?: string
  plant?: string
  classification?: MaterialClassification
  /** The MRP type SAP holds at the plant, e.g. VB. */
  mrpType?: string
  criticality?: CriticalityTier
  movement?: MaterialMovement
  /** Order by one numeric column; rows without a value come last. */
  sort?: MaterialSort
  order?: MaterialOrder
}

type RawRecord = Record<string, unknown>

export function materialsQuery(
  params: MaterialFilterParams & { limit?: number; offset?: number }
): string {
  const search = new URLSearchParams()
  if (params.search) search.set("search", params.search)
  if (params.plant) search.set("plant", params.plant)
  if (params.classification) search.set("classification", params.classification)
  if (params.mrpType) search.set("mrp_type", params.mrpType)
  if (params.criticality) search.set("criticality", params.criticality)
  if (params.movement) search.set("movement", params.movement)
  if (params.sort) {
    search.set("sort", params.sort)
    search.set("order", params.order ?? "desc")
  }
  if (params.limit !== undefined) search.set("limit", String(params.limit))
  if (params.offset !== undefined) search.set("offset", String(params.offset))
  const query = search.toString()
  return query ? `?${query}` : ""
}

export function toMaterialStock(raw: RawRecord): MaterialStock {
  return {
    material: String(raw.material ?? ""),
    materialDescription: typeof raw.material_description === "string" ? raw.material_description : null,
    plant: String(raw.plant ?? ""),
    classification: raw.classification === "OAR" ? "OAR" : "NON_OAR",
    stockOnHand: raw.stock_on_hand === null || raw.stock_on_hand === undefined ? "0" : String(raw.stock_on_hand),
    unit: typeof raw.unit === "string" && raw.unit ? raw.unit : null,
    mrpType: typeof raw.mrp_type === "string" && raw.mrp_type ? raw.mrp_type : null,
    reorderPoint: toQuantity(raw.reorder_point),
    maximumStock: toQuantity(raw.maximum_stock),
    criticality: CRITICALITY_TIERS.find((tier) => tier === raw.criticality) ?? null,
    movement: MATERIAL_MOVEMENTS.find((band) => band === raw.movement) ?? null,
    unitPrice: toQuantity(raw.unit_price),
  }
}

function toQuantity(value: unknown): string | null {
  return value === null || value === undefined || value === "" ? null : String(value)
}

function toCriticalities(value: unknown): MaterialCounts["criticalities"] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return []
  const counts = value as RawRecord
  // The Criticality page's tier order, not alphabetical.
  return CRITICALITY_TIERS.filter((tier) => tier in counts).map((tier) => ({
    criticality: tier,
    count: toCount(counts[tier]),
  }))
}

function toMrpTypes(value: unknown): MaterialCounts["mrpTypes"] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return []
  return Object.entries(value as RawRecord).map(([mrpType, count]) => ({ mrpType, count: toCount(count) }))
}

function toCount(value: unknown): number {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

/** One page of materials and the filtered total (`X-Total-Count`). */
export async function getMaterials(
  params: MaterialFilterParams & { limit: number; offset: number }
): Promise<{ items: MaterialStock[]; total: number | null }> {
  const { items, total } = await apiFetchList<RawRecord>(`/materials${materialsQuery(params)}`)
  return { items: items.map(toMaterialStock), total }
}

/** The totals behind All / OAR / Non-OAR and the MRP types; each follows every filter but its own. */
export async function getMaterialCounts(params: MaterialFilterParams): Promise<MaterialCounts> {
  const raw = await apiFetch<RawRecord>(`/materials/counts${materialsQuery(params)}`)
  return {
    total: toCount(raw.total),
    oar: toCount(raw.oar),
    nonOar: toCount(raw.non_oar),
    // A backend that does not send the field has the bands from the start.
    movementReady: raw.movement_ready !== false,
    fast: toCount(raw.fast),
    slow: toCount(raw.slow),
    nonMoving: toCount(raw.non_moving),
    criticalities: toCriticalities(raw.criticalities),
    mrpTypes: toMrpTypes(raw.mrp_types),
    loadedAt: typeof raw.loaded_at === "string" ? raw.loaded_at : null,
  }
}

/** The whole filtered list as an Excel workbook -- every page, not just the one on screen. */
export function fetchMaterialsWorkbook(params: MaterialFilterParams): Promise<{ blob: Blob; filename: string }> {
  return apiFetchBlob(`/materials/export.xlsx${materialsQuery(params)}`, "materials-stock.xlsx")
}
