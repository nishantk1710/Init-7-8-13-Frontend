/**
 * Typed client for the OAR Verdict preview -- `/api/i13/verdict-preview/*`.
 * Every route answers 404 while the backend's `I13_VERDICT_PREVIEW_ENABLED` is
 * off (or nothing is loaded); the loaders here turn that into `null`.
 */

import { ApiError, apiFetch, apiFetchList, type ApiList } from "@/lib/api/client"
import {
  VERDICT_FILTERS,
  VERDICT_OUTCOMES,
  type VerdictEntry,
  type VerdictFilter,
  type VerdictOutcome,
  type VerdictSummary,
  type VerdictWord,
} from "@/features/initiative-13/utils/verdict-preview"

type RawRecord = Record<string, unknown>

function num(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null
}

function toEntry(raw: RawRecord): VerdictEntry {
  return {
    reservation: String(raw.reservation_number ?? ""),
    item: String(raw.reservation_item ?? ""),
    material: String(raw.material ?? ""),
    materialDescription: text(raw.material_description),
    plant: String(raw.plant ?? ""),
    raisedOn: text(raw.raised_on),
    windowMonths: num(raw.window_months),
    outcome: String(raw.outcome) as VerdictOutcome,
    verdict: String(raw.verdict) as VerdictWord,
    reserved: num(raw.reserved) ?? 0,
    unit: text(raw.unit),
    suggested: num(raw.suggested),
    issued: num(raw.issued) ?? 0,
    stockOnDay: num(raw.stock_on_day),
    openPoOnDay: num(raw.open_po_on_day),
    claimedSameDay: num(raw.claimed_same_day),
    available: num(raw.available),
    boughtNew: num(raw.bought_new),
    pattern: text(raw.pattern) ?? "",
    unitPrice: num(raw.unit_price),
    savingQty: num(raw.saving_qty) ?? 0,
    savingValue: num(raw.saving_value),
    savingReason: text(raw.saving_reason) ?? "",
    reason: text(raw.reason) ?? "",
  }
}

function counts<K extends string>(raw: unknown, keys: readonly K[]): Record<K, number> {
  const source = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  return Object.fromEntries(keys.map((k) => [k, num(source[k]) ?? 0])) as Record<K, number>
}

function offWhen404<T>(promise: Promise<T>): Promise<T | null> {
  return promise.catch((error) => {
    if (error instanceof ApiError && error.status === 404) return null
    throw error
  })
}

/** `GET /i13/verdict-preview/summary`; null while the preview is off or empty. */
export function getVerdictPreviewSummary(): Promise<VerdictSummary | null> {
  return offWhen404(
    apiFetch<RawRecord>("/i13/verdict-preview/summary").then((raw) => ({
      rows: num(raw.rows) ?? 0,
      disagree: num(raw.disagree) ?? 0,
      withSaving: num(raw.with_saving) ?? 0,
      savingValue: num(raw.saving_value) ?? 0,
      unpricedWithSaving: num(raw.unpriced_with_saving) ?? 0,
      byOutcome: counts(raw.by_outcome, VERDICT_OUTCOMES),
      filterCounts: counts(raw.filter_counts, VERDICT_FILTERS),
      from: text(raw.raised_from),
      to: text(raw.raised_to),
      loadedAt: text(raw.loaded_at),
      sources: Array.isArray(raw.sources) ? raw.sources.map(String) : [],
    }))
  )
}

/** `GET /i13/verdict-preview/rows`: one filter's rows, biggest saving first, with the total. */
export function getVerdictPreviewRows(params: {
  verdict: VerdictFilter
  plant?: string
  material?: string
  reservationNumber?: string
  limit: number
  offset: number
}): Promise<ApiList<VerdictEntry> | null> {
  const query = new URLSearchParams({ verdict: params.verdict, limit: String(params.limit), offset: String(params.offset) })
  if (params.plant) query.set("plant", params.plant)
  if (params.material) query.set("material", params.material)
  if (params.reservationNumber) query.set("reservation_number", params.reservationNumber)
  return offWhen404(
    apiFetchList<RawRecord>(`/i13/verdict-preview/rows?${query}`).then((list) => ({
      ...list,
      items: list.items.map(toEntry),
    }))
  )
}

/** `GET /i13/verdict-preview/lookup`: the rows for a ledger page's reservation items. */
export function getVerdictPreviewLookup(keys: string[]): Promise<VerdictEntry[] | null> {
  if (keys.length === 0) return Promise.resolve([])
  return offWhen404(
    apiFetch<RawRecord[]>(`/i13/verdict-preview/lookup?keys=${encodeURIComponent(keys.join(","))}`).then((rows) =>
      rows.map(toEntry)
    )
  )
}
