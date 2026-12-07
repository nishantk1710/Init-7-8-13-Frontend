// Material criticality, read from SAP MARC (MAABC code + TMABC text) -- wire shapes from
// GET /api/criticality/materials (app/api/criticality/router.py).

export const CRITICALITY_TIERS = [
  "CRITICAL",
  "IMPACT",
  "INSURANCE",
  "NORMAL",
  "DORMANT",
  "CAPITAL",
  "OBSOLETE",
] as const

export type CriticalityTier = (typeof CRITICALITY_TIERS)[number]

export type ApiCriticalityMaterial = {
  material: string
  description: string | null
  plant: string
  plant_name: string
  /** `null` when SAP carries a code the system does not recognise. */
  criticality: CriticalityTier | null
  /** MAABC, the one-letter SAP code. */
  code: string | null
  /** Both MAABC and TMABC were blank; the backend reports NORMAL. */
  blank_in_sap: boolean
  /** Stock on hand exactly as the Materials page shows it, as a decimal string. */
  stock?: string | null
  /** The material's base unit (MARA), e.g. "EA", "KG". */
  unit?: string | null
  /** OAR / Non-OAR by I07's OAR rule (the MRP type SAP holds at the plant); `null` if it cannot decide. */
  classification?: CriticalityClassification | null
}

export type CriticalityClassification = "OAR" | "NON_OAR"

export type ApiCriticalityMaterialsResponse = {
  items: ApiCriticalityMaterial[]
  total: number
  page: number
  page_size: number
  /** Respects the plant and search filters, not the criticality filter. */
  by_tier: { criticality: CriticalityTier | null; count: number }[]
  /** The All / OAR / Non-OAR counts: every filter but the classification. */
  classification_counts?: { total: number; oar: number; non_oar: number }
}

export type CriticalityMaterial = {
  material: string
  description: string | null
  plant: string
  plantName: string
  criticality: CriticalityTier | null
  code: string | null
  blankInSap: boolean
  /** Stock on hand as the Materials page shows it; `null` only if the backend sent none. */
  stock: string | null
  unit: string | null
  classification: CriticalityClassification | null
}

export type CriticalityMaterialsPage = {
  items: CriticalityMaterial[]
  total: number
  page: number
  pageSize: number
  byTier: { criticality: CriticalityTier | null; count: number }[]
  classificationCounts: { total: number; oar: number; nonOar: number } | null
}

export type CriticalityMaterialsQuery = {
  search?: string
  plant?: string | null
  criticality?: CriticalityTier | null
  classification?: CriticalityClassification | null
  page?: number
  pageSize?: number
}
