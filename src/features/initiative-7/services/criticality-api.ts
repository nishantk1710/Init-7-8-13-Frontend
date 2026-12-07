// Material criticality from SAP MARC -- the only place the Criticality page talks to the backend.
//
// Mounted at API_BASE_URL + "/criticality" (app/api/criticality/router.py), outside /v1/i7 on
// purpose: the same criticality feeds I07, I08 and I13.

import { apiFetch } from "@/lib/api/client"
import type {
  ApiCriticalityMaterial,
  ApiCriticalityMaterialsResponse,
  CriticalityMaterial,
  CriticalityMaterialsPage,
  CriticalityMaterialsQuery,
} from "@/features/initiative-7/types/criticality"

const BASE = "/criticality"

export const DEFAULT_PAGE_SIZE = 50

/** The query string for /criticality/materials. Blank filters are left out, so "All" sends nothing. */
export function buildMaterialsQuery(query: CriticalityMaterialsQuery = {}): string {
  const params = new URLSearchParams()
  const search = query.search?.trim()
  if (search) params.set("search", search)
  if (query.plant) params.set("plant", query.plant)
  if (query.criticality) params.set("criticality", query.criticality)
  if (query.classification) params.set("classification", query.classification)
  params.set("page", String(query.page ?? 1))
  params.set("page_size", String(query.pageSize ?? DEFAULT_PAGE_SIZE))
  return params.toString()
}

export function mapMaterial(item: ApiCriticalityMaterial): CriticalityMaterial {
  return {
    material: item.material,
    description: item.description,
    plant: item.plant,
    plantName: item.plant_name,
    criticality: item.criticality,
    code: item.code,
    blankInSap: item.blank_in_sap,
    stock: item.stock ?? null,
    unit: item.unit ?? null,
    classification: item.classification ?? null,
  }
}

export function mapMaterialsPage(response: ApiCriticalityMaterialsResponse): CriticalityMaterialsPage {
  return {
    items: response.items.map(mapMaterial),
    total: response.total,
    page: response.page,
    pageSize: response.page_size,
    byTier: response.by_tier,
    classificationCounts: response.classification_counts
      ? {
          total: response.classification_counts.total,
          oar: response.classification_counts.oar,
          nonOar: response.classification_counts.non_oar,
        }
      : null,
  }
}

export async function fetchCriticalityMaterials(
  query: CriticalityMaterialsQuery = {}
): Promise<CriticalityMaterialsPage> {
  const response = await apiFetch<ApiCriticalityMaterialsResponse>(`${BASE}/materials?${buildMaterialsQuery(query)}`)
  return mapMaterialsPage(response)
}
