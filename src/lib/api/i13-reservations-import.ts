/**
 * `GET /api/i13/reservations-import/summary` -- the Reservations tab's cards over
 * the imported copy of prod's ledger. 404 while the backend's
 * `I13_RESERVATIONS_IMPORT_ENABLED` is off or nothing is loaded: `null` here,
 * and the tab is the live ledger.
 */

import { ApiError, apiFetch } from "@/lib/api/client"
import {
  VERDICT_FILTERS,
  type ImportSummary,
  type VerdictFilter,
} from "@/features/initiative-13/utils/reservation-assessment"

type RawRecord = Record<string, unknown>

function num(value: unknown): number {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null
}

function buildQuery(params: Record<string, string | boolean | undefined>): string {
  const q = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") q.set(key, String(value))
  }
  const s = q.toString()
  return s ? `?${s}` : ""
}

export async function getReservationsImportSummary(params: {
  source?: string
  plant?: string
  material?: string
  sessionId?: string
  reservationNumber?: string
  lifecycleStatus?: string
  ai?: boolean
  createdFrom?: string
  createdTo?: string
  verdict?: string
}): Promise<ImportSummary | null> {
  const query = buildQuery({
    source: params.source ?? "prod",
    plant: params.plant,
    material: params.material,
    session_id: params.sessionId,
    reservation_number: params.reservationNumber,
    lifecycle_status: params.lifecycleStatus,
    ai: params.ai,
    created_from: params.createdFrom,
    created_to: params.createdTo,
    verdict: params.verdict,
  })
  try {
    const raw = await apiFetch<RawRecord>(`/i13/reservations-import/summary${query}`)
    const counts = (raw.filter_counts ?? {}) as Record<string, unknown>
    return {
      source: String(raw.source ?? "prod"),
      exportedAt: text(raw.exported_at),
      sapAsOf: text(raw.sap_as_of),
      loadedAt: text(raw.loaded_at),
      sizedFrom: text(raw.sized_from),
      sizedTo: text(raw.sized_to),
      rows: num(raw.rows),
      nonAiItems: num(raw.non_ai_items),
      nonAiWithSaving: num(raw.non_ai_with_saving),
      nonAiSavingValue: num(raw.non_ai_saving_value),
      nonAiUnpriced: num(raw.non_ai_unpriced),
      aiItems: num(raw.ai_items),
      aiWithSaving: num(raw.ai_with_saving),
      aiSavingValue: num(raw.ai_saving_value),
      aiUnpriced: num(raw.ai_unpriced),
      filterCounts: Object.fromEntries(VERDICT_FILTERS.map((k) => [k, num(counts[k])])) as Record<VerdictFilter, number>,
    }
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null
    throw error
  }
}
